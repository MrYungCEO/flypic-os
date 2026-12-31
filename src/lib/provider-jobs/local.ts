/**
 * `local` provider jobs — FlyPic Desktop pull-workers (docs/LOCAL_PROVIDER.md).
 *
 * Same durable Job rows, statuses and finalize as Higgsfield / Replicate
 * (./service.ts); the only difference is direction: the desktop worker PULLS
 * the job and PUSHES progress + the result, instead of the cloud polling a
 * provider API.
 *
 *   queue     submitLocalJob      → Job(provider 'local', status provider_pending), 202 { jobId }
 *   claim     claimLocalJob       → CAS provider_pending → provider_polling; startedAt = lease,
 *                                   requestId = leaseId handed to the worker
 *   progress  localJobProgress    → state.local.progress / stage (lease-checked)
 *   upload    localJobUploadUrl   → presigned PUT to our storage (deterministic key per job)
 *   complete  completeLocalJob    → finalizeProviderJobSuccess (job + Generation in one tx), or fail
 *   cron      tickLocalJob        → unclaimed-with-no-worker / lost-worker / max-age handling
 *
 * Local generation is free: no credits are reserved or charged and no
 * provider key is resolved.
 */

import { randomBytes } from 'node:crypto';
import { presignPut as defaultPresignPut, keyFromUrl as defaultKeyFromUrl } from '@/lib/storage';
import {
    PJ_STATUS,
    SUBMIT_STALE_MS,
    LOCAL_UNCLAIMED_MAX_MS,
    LOCAL_WORKER_LOST_MS,
    LOCAL_MAX_CLAIMS,
    timingFor,
    type ProviderJobKind,
} from './config';
import {
    defaultProviderJobDeps,
    finalizeProviderJobSuccess,
    isProviderJobParams,
    readState,
    submitProviderJob,
    LeaseLostError,
    type ProviderJobDeps,
    type ProviderJobOutput,
    type ProviderJobParams,
    type ProviderJobState,
    type LocalJobState,
    type TickOutcome,
} from './service';
import { isWorkerOnline, ownedWorker, touchWorker, workerAdvertises, type WorkerRow } from '@/lib/local-provider/workers';
import { LOCAL_PROVIDER } from '@/lib/local-provider/catalog';
import { localEntitlement, localProRequired } from '@/lib/local-provider/entitlement';

export interface LocalJobDeps extends ProviderJobDeps {
    presignPut: (pathname: string, opts: { contentType: string; contentLength?: number; expiresIn?: number }) => Promise<{ uploadUrl: string; method: 'PUT'; headers: Record<string, string>; url: string }>;
    keyFromUrl: (url: string) => string | null;
    sleep: (ms: number) => Promise<void>;
}

export function localJobDeps(partial?: Partial<LocalJobDeps>): LocalJobDeps {
    return {
        ...defaultProviderJobDeps(),
        presignPut: (p, o) => defaultPresignPut(p, o),
        keyFromUrl: (u) => defaultKeyFromUrl(u),
        sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
        ...(partial ?? {}),
    };
}

type Result = { status: number; body: Record<string, unknown> };

const iso = (ms: number) => new Date(ms).toISOString();
const ms = (d: Date | string | null | undefined) => (d ? new Date(d).getTime() : 0);

export const LOCAL_QUEUED_REQUEST_ID = 'queued';
/** Longest a worker's GET /jobs may hold the connection. */
export const LONG_POLL_MAX_MS = 25_000;
const LONG_POLL_STEP_MS = 1_500;
/** Largest output a worker may upload (presigned with an exact length). */
export const LOCAL_MAX_OUTPUT_BYTES = 1024 * 1024 * 1024;

const OUTPUT_EXT: Record<string, string> = {
    'video/mp4': 'mp4',
    'video/webm': 'webm',
    'video/quicktime': 'mov',
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/webp': 'webp',
    'image/gif': 'gif',
};

/** Storage key for a job's output. Deterministic, so a retried upload overwrites. */
export function localOutputKey(userId: string, jobId: string, ext: string): string {
    return `local/${userId}-${jobId}.${ext}`;
}

// ── Queue ──────────────────────────────────────────────────────────────────

export class LocalWorkerRequiredError extends Error {
    readonly modelId: string;
    constructor(modelId: string, message: string) {
        super(message);
        this.name = 'LocalWorkerRequiredError';
        this.modelId = modelId;
    }
}

export interface LocalJobAccepted {
    jobId: string;
    provider: 'local';
    requestId: string;
    typicalSec: number;
    maxAgeSec: number;
}

/**
 * Queue a job for the user's FlyPic Desktop. Callers check that a worker is
 * online first (findLocalModel); the job then waits in provider_pending until
 * a worker advertising `modelId` claims it.
 */
export async function submitLocalJob(
    args: {
        userId: string;
        modelId: string;
        kind: ProviderJobKind;
        input: Record<string, unknown>;
        label?: string;
        output: Omit<ProviderJobOutput, 'keySource' | 'creditsUsed' | 'storagePrefix'> & Partial<Pick<ProviderJobOutput, 'storagePrefix'>>;
    },
    depsIn?: Partial<ProviderJobDeps>
): Promise<LocalJobAccepted> {
    const r = await submitProviderJob(
        {
            userId: args.userId,
            provider: LOCAL_PROVIDER,
            modelId: args.modelId,
            kind: args.kind,
            keySource: 'local',
            params: {
                submitModelId: args.modelId,
                input: args.input,
                label: args.label,
                output: { ...args.output, keySource: 'local', creditsUsed: 0, storagePrefix: args.output.storagePrefix ?? 'local' },
            },
        },
        // Nothing to POST: queueing IS the submit. The worker's lease id replaces this on claim.
        async () => ({ requestId: LOCAL_QUEUED_REQUEST_ID, raw: { queued: true } }),
        depsIn
    );
    return { ...r, provider: 'local' };
}

// ── Worker side ────────────────────────────────────────────────────────────

/** What a worker receives for a claimed job. */
export function workerJobPayload(job: any, leaseId: string) {
    const params = job.params as ProviderJobParams;
    const state = readState(job.providerResponseRaw, timingFor(job.provider, job.modelId, job.type));
    return {
        jobId: job.id,
        leaseId,
        modelId: job.modelId,
        kind: job.type,
        label: params.label ?? null,
        input: params.input,
        output: { contentType: params.output.contentType, ext: params.output.ext },
        createdAt: new Date(job.createdAt).toISOString(),
        maxAgeSec: Math.round(state.maxAgeMs / 1000),
    };
}

async function loadWorker(userId: string | null | undefined, workerId: unknown, deps: LocalJobDeps): Promise<Result | WorkerRow> {
    if (!userId) return { status: 401, body: { error: 'Unauthorized' } };
    const w = await ownedWorker(userId, workerId, { prisma: deps.prisma, now: deps.now });
    if (!w) return { status: 404, body: { error: 'Unknown worker — register again.', code: 'worker_unknown' } };
    return w;
}
const isResult = (v: Result | WorkerRow): v is Result => typeof (v as Result).status === 'number' && 'body' in v;

async function tryClaim(w: WorkerRow, deps: LocalJobDeps): Promise<Record<string, unknown> | null> {
    const candidates: any[] = await deps.prisma.job.findMany({
        where: { userId: w.userId, provider: LOCAL_PROVIDER, status: PJ_STATUS.pending },
        orderBy: { createdAt: 'asc' },
        take: 20,
    });
    for (const job of candidates) {
        if (!isProviderJobParams(job.params) || !workerAdvertises(w, job.modelId)) continue;
        const state = readState(job.providerResponseRaw, timingFor(job.provider, job.modelId, job.type));
        const now = deps.now();
        const leaseId = `lease_${randomBytes(12).toString('hex')}`;
        const local: LocalJobState = {
            workerId: w.id,
            claimedAt: iso(now),
            claims: (state.local?.claims ?? 0) + 1,
            progress: 0,
            stage: 'claimed',
            message: null,
            lastProgressAt: iso(now),
        };
        const claimed = await deps.prisma.job.updateMany({
            where: { id: job.id, status: PJ_STATUS.pending },
            data: {
                status: PJ_STATUS.leased,
                startedAt: new Date(now),
                // For local jobs `attempts` counts claims (the provider "submit" is the hand-off to a worker).
                attempts: local.claims,
                providerResponseRaw: { ...state, requestId: leaseId, lastStatus: 'claimed', lastError: null, nextPollAt: undefined, local } satisfies ProviderJobState as any,
            },
        });
        if (!claimed.count) continue; // another worker got it
        deps.log(`[local-provider] job=${job.id} claimed by worker=${w.id} lease=${leaseId}`);
        return workerJobPayload(job, leaseId);
    }
    return null;
}

/**
 * GET /api/providers/local/jobs?workerId=…&waitMs=… — long-poll. Returns the
 * oldest queued job for a model this worker advertises, or `{ job: null }`
 * after waiting up to waitMs. Every poll counts as a heartbeat.
 */
export async function claimLocalJob(
    userId: string | null | undefined,
    workerId: unknown,
    opts: { waitMs?: number; signal?: AbortSignal; deps?: Partial<LocalJobDeps> } = {}
): Promise<Result> {
    const deps = localJobDeps(opts.deps);
    const loaded = await loadWorker(userId, workerId, deps);
    if (isResult(loaded)) return loaded;
    const w = loaded;
    const ent = await localEntitlement(w.userId, deps.prisma);
    if (!ent.entitled) return localProRequired(ent.plan);
    await touchWorker(w, { prisma: deps.prisma, now: deps.now });
    if (w.status !== 'online') {
        return { status: 200, body: { job: null, reason: `worker is ${w.status}`, retryAfterMs: 15_000 } };
    }
    const waitMs = Math.max(0, Math.min(LONG_POLL_MAX_MS, Number.isFinite(opts.waitMs) ? Number(opts.waitMs) : LONG_POLL_MAX_MS));
    const deadline = deps.now() + waitMs;
    for (;;) {
        const job = await tryClaim(w, deps);
        if (job) return { status: 200, body: { job } };
        if (deps.now() >= deadline || opts.signal?.aborted) break;
        await deps.sleep(Math.min(LONG_POLL_STEP_MS, Math.max(0, deadline - deps.now())));
    }
    return { status: 200, body: { job: null, retryAfterMs: 0 } };
}

const leaseLost = (why: string): Result => ({ status: 409, body: { error: `This job is no longer yours to run (${why}). Stop working on it.`, code: 'lease_lost', cancel: true } });

/** Load + verify the job is leased by this worker under this lease id. */
async function leasedJob(userId: string, jobId: string, workerId: unknown, leaseId: unknown, deps: LocalJobDeps): Promise<Result | { job: any; state: ProviderJobState }> {
    const job = await deps.prisma.job.findUnique({ where: { id: jobId } });
    if (!job || job.userId !== userId || job.provider !== LOCAL_PROVIDER || !isProviderJobParams(job.params)) {
        return { status: 404, body: { error: 'Not found' } };
    }
    const state = readState(job.providerResponseRaw, timingFor(job.provider, job.modelId, job.type));
    if (job.status !== PJ_STATUS.leased) return leaseLost(job.status === PJ_STATUS.failed ? `it ${job.errorCode === 'cancelled' ? 'was cancelled' : 'failed'}` : `status ${job.status}`);
    if (state.local?.workerId !== workerId || state.requestId !== leaseId) return leaseLost('it was handed to another run');
    return { job, state };
}

function leaseWriter(deps: LocalJobDeps, job: any) {
    const lease = { id: job.id, status: PJ_STATUS.leased, startedAt: job.startedAt };
    return async (data: Record<string, unknown>, client: any = deps.prisma) => {
        const r = await client.job.updateMany({ where: lease, data });
        if (!r.count) throw new LeaseLostError();
    };
}

/** POST /api/providers/local/jobs/:id/progress { workerId, leaseId, progress, stage?, message? } */
export async function localJobProgress(userId: string | null | undefined, jobId: string, rawBody: unknown, depsIn?: Partial<LocalJobDeps>): Promise<Result> {
    const deps = localJobDeps(depsIn);
    const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as Record<string, unknown>;
    const loaded = await loadWorker(userId, body.workerId, deps);
    if (isResult(loaded)) return loaded;
    const lj = await leasedJob(loaded.userId, jobId, body.workerId, body.leaseId, deps);
    if ('status' in lj) return lj;
    let p = Number(body.progress);
    if (!Number.isFinite(p)) p = lj.state.local?.progress ?? 0;
    if (p > 1) p = p / 100; // accept 0–100 too
    p = Math.max(0, Math.min(1, p));
    const now = deps.now();
    const stage = typeof body.stage === 'string' ? body.stage.slice(0, 60) : lj.state.local?.stage ?? 'running';
    const local: LocalJobState = {
        ...(lj.state.local as LocalJobState),
        progress: p,
        stage,
        message: typeof body.message === 'string' ? body.message.slice(0, 300) : null,
        lastProgressAt: iso(now),
    };
    try {
        await leaseWriter(deps, lj.job)({ providerResponseRaw: { ...lj.state, lastStatus: stage, local } as any });
    } catch (err) {
        if (err instanceof LeaseLostError) return leaseLost('it was re-assigned');
        throw err;
    }
    await touchWorker(loaded, { prisma: deps.prisma, now: deps.now });
    return { status: 200, body: { ok: true, cancel: false } };
}

/** POST /api/providers/local/jobs/:id/upload-url { workerId, leaseId, contentType, size } */
export async function localJobUploadUrl(userId: string | null | undefined, jobId: string, rawBody: unknown, depsIn?: Partial<LocalJobDeps>): Promise<Result> {
    const deps = localJobDeps(depsIn);
    const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as Record<string, unknown>;
    const loaded = await loadWorker(userId, body.workerId, deps);
    if (isResult(loaded)) return loaded;
    const lj = await leasedJob(loaded.userId, jobId, body.workerId, body.leaseId, deps);
    if ('status' in lj) return lj;
    if (!deps.storage.isConfigured()) return { status: 503, body: { error: 'Storage is not configured on this server.', code: 'storage_unavailable' } };
    const contentType = typeof body.contentType === 'string' ? body.contentType.toLowerCase() : '';
    const ext = OUTPUT_EXT[contentType];
    if (!ext) return { status: 400, body: { error: `Unsupported contentType. Use one of: ${Object.keys(OUTPUT_EXT).join(', ')}.`, code: 'invalid_request' } };
    const size = Number(body.size);
    if (!Number.isFinite(size) || size <= 0 || size > LOCAL_MAX_OUTPUT_BYTES) {
        return { status: 400, body: { error: `size must be 1..${LOCAL_MAX_OUTPUT_BYTES} bytes.`, code: 'invalid_request' } };
    }
    const key = localOutputKey(loaded.userId, jobId, ext);
    const presigned = await deps.presignPut(key, { contentType, contentLength: size, expiresIn: 30 * 60 });
    return { status: 200, body: { uploadUrl: presigned.uploadUrl, method: 'PUT', headers: presigned.headers, outputUrl: presigned.url, expiresInSec: 30 * 60 } };
}

/**
 * POST /api/providers/local/jobs/:id/complete
 *   success: { workerId, leaseId, status: 'succeeded', outputUrl }   (outputUrl from upload-url)
 *   failure: { workerId, leaseId, status: 'failed', error, errorCode? }
 * Success saves the output to the user's library exactly once (idempotent on retry).
 */
export async function completeLocalJob(userId: string | null | undefined, jobId: string, rawBody: unknown, depsIn?: Partial<LocalJobDeps>): Promise<Result> {
    const deps = localJobDeps(depsIn);
    const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as Record<string, unknown>;
    const loaded = await loadWorker(userId, body.workerId, deps);
    if (isResult(loaded)) return loaded;

    // Idempotent retry of a completion that already landed (e.g. the response was lost).
    const existing = await deps.prisma.job.findUnique({ where: { id: jobId } });
    if (existing && existing.userId === loaded.userId && existing.provider === LOCAL_PROVIDER && existing.status === PJ_STATUS.succeeded) {
        const s = readState(existing.providerResponseRaw, timingFor(existing.provider, existing.modelId, existing.type));
        if (s.requestId === body.leaseId && s.local?.workerId === body.workerId) {
            return { status: 200, body: { ok: true, alreadyCompleted: true, generationId: s.generationId ?? null, resultUrl: existing.resultUrl } };
        }
    }

    const lj = await leasedJob(loaded.userId, jobId, body.workerId, body.leaseId, deps);
    if ('status' in lj) return lj;
    const { job, state } = lj;
    const write = leaseWriter(deps, job);
    const now = deps.now();
    await touchWorker(loaded, { prisma: deps.prisma, now: deps.now });

    if (body.status === 'failed') {
        const reason = typeof body.error === 'string' && body.error.trim() ? body.error.trim().slice(0, 800) : 'unknown error';
        const code = typeof body.errorCode === 'string' && /^[a-z0-9_]{1,40}$/.test(body.errorCode) ? `local_${body.errorCode}`.slice(0, 48) : 'local_failed';
        try {
            await write({
                status: PJ_STATUS.failed,
                error: `FlyPic Desktop could not finish this job: ${reason}`.slice(0, 1000),
                errorCode: code,
                finishedAt: new Date(now),
                providerResponseRaw: { ...state, lastStatus: 'failed', local: { ...(state.local as LocalJobState), stage: 'failed', message: reason.slice(0, 300) } } as any,
            });
        } catch (err) {
            if (err instanceof LeaseLostError) return leaseLost('it was re-assigned');
            throw err;
        }
        deps.log(`[local-provider] job=${jobId} failed on worker=${loaded.id}: ${reason.slice(0, 200)}`);
        return { status: 200, body: { ok: true, status: 'failed' } };
    }

    if (body.status !== 'succeeded') return { status: 400, body: { error: "status must be 'succeeded' or 'failed'.", code: 'invalid_request' } };
    const outputUrl = typeof body.outputUrl === 'string' ? body.outputUrl.trim() : '';
    if (!/^https:\/\//i.test(outputUrl) && !(process.env.NODE_ENV !== 'production' && /^http:\/\//i.test(outputUrl))) {
        return { status: 400, body: { error: 'outputUrl (from upload-url) is required.', code: 'invalid_request' } };
    }
    if (deps.storage.isConfigured()) {
        // Only the object this job's upload-url issued — never an arbitrary URL into the library.
        const key = deps.keyFromUrl(outputUrl);
        const prefix = `local/${loaded.userId}-${jobId}.`;
        if (!key || !key.startsWith(prefix)) {
            return { status: 400, body: { error: 'outputUrl must be the URL returned by upload-url for this job.', code: 'invalid_output_url' } };
        }
    }

    try {
        const doneState: ProviderJobState = {
            ...state,
            lastStatus: 'succeeded',
            local: { ...(state.local as LocalJobState), progress: 1, stage: 'done', lastProgressAt: iso(now) },
        };
        const { generationId } = await finalizeProviderJobSuccess(
            job,
            { storedUrl: outputUrl, providerUrl: null, state: doneState, requestId: state.requestId, write, auditExtra: { workerId: loaded.id } },
            deps
        );
        deps.log(`[local-provider] job=${jobId} succeeded on worker=${loaded.id} → feed generation=${generationId}`);
        return { status: 200, body: { ok: true, status: 'succeeded', generationId, resultUrl: outputUrl } };
    } catch (err) {
        if (err instanceof LeaseLostError) return leaseLost('it was re-assigned');
        throw err;
    }
}

// ── Cron / status tick ─────────────────────────────────────────────────────

/**
 * Advance a local job without contacting anything external:
 *   - past its model budget → failed (`provider_timeout`)
 *   - queued, no online worker for the model for LOCAL_UNCLAIMED_MAX_MS → failed (`local_worker_offline`)
 *   - claimed, worker silent for LOCAL_WORKER_LOST_MS → back to the queue once, then failed (`local_worker_lost`)
 * Every write is a CAS on (id, status[, startedAt]), like the polled providers.
 */
export async function tickLocalJob(job: any, deps: ProviderJobDeps): Promise<TickOutcome> {
    const db = deps.prisma;
    const now = deps.now();
    const state = readState(job.providerResponseRaw, timingFor(job.provider, job.modelId, job.type));
    const failWhere = async (where: Record<string, unknown>, error: string, errorCode: string, outcome: TickOutcome): Promise<TickOutcome> => {
        const r = await db.job.updateMany({ where, data: { status: PJ_STATUS.failed, error, errorCode, finishedAt: new Date(now), providerResponseRaw: { ...state, lastStatus: 'failed' } as any } });
        return r.count ? outcome : 'lost_race';
    };

    if (job.status === PJ_STATUS.succeeded || job.status === PJ_STATUS.failed) return 'terminal';
    if (job.status === PJ_STATUS.submitting) {
        if (now - ms(job.createdAt) < SUBMIT_STALE_MS) return 'submitting';
        return failWhere({ id: job.id, status: PJ_STATUS.submitting }, 'This job was never queued for FlyPic Desktop. Please try again.', 'submit_unknown', 'submit_lost');
    }

    const age = now - ms(job.createdAt);
    if (age > state.maxAgeMs) {
        const where = job.status === PJ_STATUS.leased ? { id: job.id, status: PJ_STATUS.leased, startedAt: job.startedAt } : { id: job.id, status: job.status };
        return failWhere(
            where,
            `FlyPic Desktop didn't finish this job within ${Math.round(state.maxAgeMs / 60_000)} minutes, so we stopped waiting. Nothing was charged.`,
            'provider_timeout',
            'timed_out'
        );
    }

    const workers: WorkerRow[] = db.localWorker
        ? await db.localWorker.findMany({ where: { userId: job.userId, status: { not: 'offline' } } })
        : [];

    if (job.status === PJ_STATUS.pending) {
        const anyOnline = workers.some((w) => isWorkerOnline(w, now) && workerAdvertises(w, job.modelId));
        const queuedSince = ms(state.local?.claimedAt ? state.lastPolledAt ?? job.createdAt : job.createdAt);
        if (!anyOnline && now - queuedSince > LOCAL_UNCLAIMED_MAX_MS) {
            return failWhere(
                { id: job.id, status: PJ_STATUS.pending },
                'FlyPic Desktop was not running, so this job could not start. Open FlyPic Desktop (with ComfyUI running) and try again. Nothing was charged.',
                'local_worker_offline',
                'failed'
            );
        }
        return 'pending';
    }

    if (job.status === PJ_STATUS.leased) {
        const w = workers.find((x) => x.id === state.local?.workerId);
        const lastSign = Math.max(ms(w?.lastSeenAt), ms(state.local?.lastProgressAt), ms(job.startedAt));
        if (now - lastSign <= LOCAL_WORKER_LOST_MS) return 'leased';
        const lease = { id: job.id, status: PJ_STATUS.leased, startedAt: job.startedAt };
        if ((state.local?.claims ?? 1) < LOCAL_MAX_CLAIMS) {
            // Re-queue; the old lease id is void, so a zombie worker's complete is rejected.
            const r = await db.job.updateMany({
                where: lease,
                data: {
                    status: PJ_STATUS.pending,
                    startedAt: null,
                    providerResponseRaw: {
                        ...state,
                        requestId: LOCAL_QUEUED_REQUEST_ID,
                        lastStatus: 'requeued',
                        lastPolledAt: iso(now),
                        lastError: 'Your FlyPic Desktop stopped responding — waiting for it to come back.',
                        local: { ...(state.local as LocalJobState), workerId: null, progress: null, stage: 'queued', message: null },
                    } satisfies ProviderJobState as any,
                },
            });
            if (r.count) deps.log(`[local-provider] job=${job.id} worker=${state.local?.workerId} went silent — re-queued`);
            return r.count ? 'requeued' : 'lost_race';
        }
        return failWhere(lease, 'FlyPic Desktop stopped responding while running this job. Nothing was charged — please try again.', 'local_worker_lost', 'failed');
    }
    return 'terminal';
}

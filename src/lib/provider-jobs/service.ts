/**
 * Durable provider jobs: submit → persist → return { jobId } → finish in the
 * background. See docs/DURABLE_JOBS.md.
 *
 * Storage: the existing Prisma `Job` table, no new columns.
 *   - `status`              submitting | provider_pending | provider_polling | succeeded | failed
 *   - `params`              ProviderJobParams (exact provider body + how to save the output)
 *   - `providerResponseRaw` ProviderJobState (provider request id, poll schedule, retries, last body)
 *   - `startedAt`           lease token: when the current worker took the row (provider_polling)
 *   - `attempts`            how many times the job was POSTed to the provider (1, or 2 after the one recorded retry)
 *   - `resultUrl` / `error` / `errorCode` / `finishedAt`
 *
 * Concurrency: every state change is a compare-and-swap `updateMany` on
 * (id, status[, startedAt]). Two web machines + the cron machine can all tick
 * the same job; only the lease holder polls/finalizes, and the Generation row
 * is created in the same transaction as the CAS that marks the job succeeded,
 * so a result is saved exactly once.
 */

import { prisma as defaultPrisma } from '@/lib/db';
import { resolveProviderKey } from '@/lib/byok/resolve';
import { put as storagePut, isStorageConfigured } from '@/lib/storage';
import { logPlatformEvent } from '@/lib/audit';
import { DEFAULT_ADAPTERS, trimRaw, type ProviderAdapter, type ProviderPoll } from './adapters';
import { tickLocalJob } from './local';
import {
    PJ_STATUS,
    PJ_ACTIVE_STATUSES,
    LEASE_MS,
    SUBMIT_STALE_MS,
    MAX_SUBMITS,
    nextPollDelayMs,
    timingFor,
    type ProviderJobKind,
    type ProviderJobProvider,
} from './config';

// ── Shapes stored on the Job row ───────────────────────────────────────────

/** How to save a finished output into the user's feed (mirrors what the routes did inline). */
export interface ProviderJobOutput {
    prompt: string;
    /** Generation.model */
    model: string;
    generationType: 'video' | 'image';
    aspectRatio?: string | null;
    isPublic: boolean;
    keySource: string;
    creditsUsed?: number;
    /** Storage key prefix, e.g. `video` or `motion-transfer`. */
    storagePrefix: string;
    contentType: string;
    ext: string;
    /** Extra fields for the `video.generated` audit event. */
    audit?: Record<string, unknown>;
}

export interface ProviderJobParams {
    pj: 1;
    /** Model id actually POSTed (Higgsfield t2v/i2v variant, or Replicate owner/name[:version]). */
    submitModelId: string;
    /** Exact body sent to the provider — reused only for the one recorded resubmit. */
    input: Record<string, unknown>;
    /** Human label for the generating card. */
    label?: string;
    output: ProviderJobOutput;
}

export interface ProviderJobRetry {
    /** The request that failed and was replaced. */
    requestId: string;
    reason: string | null;
    at: string;
    /** The replacement request (null if the resubmit itself failed). */
    newRequestId: string | null;
}

export interface ProviderJobState {
    pj: 1;
    requestId: string | null;
    statusUrl?: string | null;
    submittedAt?: string;
    nextPollAt?: string;
    polls: number;
    pollErrors: number;
    downloadFailures?: number;
    lastStatus?: string;
    lastPolledAt?: string;
    /** Last transient problem (network, key) — job keeps waiting. */
    lastError?: string | null;
    retries: ProviderJobRetry[];
    /** Set right before the recorded resubmit POST; a takeover that finds it set fails safe instead of POSTing again. */
    resubmitInFlight?: { at: string; previousRequestId: string } | null;
    maxAgeMs: number;
    typicalSec: number;
    generationId?: string;
    /** How the job got here: route submit, handoff after a request-time wait, or the recovery script. */
    origin?: 'submit' | 'handoff' | 'recovery';
    last?: unknown;
    /** `local` provider only: which desktop worker holds the job and how far it got. */
    local?: LocalJobState;
}

export interface LocalJobState {
    workerId: string | null;
    claimedAt?: string;
    /** Claims so far (a lost worker's job is re-queued once). */
    claims: number;
    /** 0..1 */
    progress?: number | null;
    stage?: string | null;
    message?: string | null;
    lastProgressAt?: string;
}

// ── Dependencies (injectable for tests) ────────────────────────────────────

export interface ProviderJobDeps {
    prisma: any;
    adapters: Record<string, ProviderAdapter>;
    /** The user's provider key, server-side. Pure BYOK: only the user's own key. */
    resolveKey: (userId: string, provider: string) => Promise<string | null>;
    storage: {
        isConfigured: () => boolean;
        put: (key: string, body: Blob, opts: { access: 'public'; contentType: string }) => Promise<{ url: string }>;
    };
    /** Download the provider's output (plain GET). */
    download: (url: string) => Promise<Blob | null>;
    audit: (e: Parameters<typeof logPlatformEvent>[0]) => Promise<unknown>;
    now: () => number;
    log: (msg: string) => void;
}

async function defaultResolveKey(userId: string, provider: string): Promise<string | null> {
    const k = await resolveProviderKey(userId, provider as any);
    // Pure BYOK: never fall back to a platform key for a user's job.
    return k.source === 'byok' ? k.key : null;
}

async function defaultDownload(url: string): Promise<Blob | null> {
    const res = await fetch(url, { method: 'GET', cache: 'no-store', signal: AbortSignal.timeout(5 * 60_000) });
    if (!res.ok) return null;
    return await res.blob();
}

export function defaultProviderJobDeps(): ProviderJobDeps {
    return {
        prisma: defaultPrisma,
        adapters: DEFAULT_ADAPTERS,
        resolveKey: defaultResolveKey,
        storage: { isConfigured: isStorageConfigured, put: (k, b, o) => storagePut(k, b, o) },
        download: defaultDownload,
        audit: (e) => logPlatformEvent(e),
        now: () => Date.now(),
        log: (m) => console.log(m),
    };
}

function withDeps(partial?: Partial<ProviderJobDeps>): ProviderJobDeps {
    return { ...defaultProviderJobDeps(), ...(partial ?? {}) };
}

const iso = (ms: number) => new Date(ms).toISOString();
const ms = (d: Date | string | null | undefined) => (d ? new Date(d).getTime() : 0);

export function isProviderJobParams(p: unknown): p is ProviderJobParams {
    return !!p && typeof p === 'object' && (p as any).pj === 1 && typeof (p as any).submitModelId === 'string';
}

export function readState(raw: unknown, fallback: { maxAgeMs: number; typicalSec: number }): ProviderJobState {
    const s = (raw && typeof raw === 'object' ? raw : {}) as Partial<ProviderJobState>;
    return {
        pj: 1,
        requestId: s.requestId ?? null,
        statusUrl: s.statusUrl ?? null,
        submittedAt: s.submittedAt,
        nextPollAt: s.nextPollAt,
        polls: s.polls ?? 0,
        pollErrors: s.pollErrors ?? 0,
        downloadFailures: s.downloadFailures ?? 0,
        lastStatus: s.lastStatus,
        lastPolledAt: s.lastPolledAt,
        lastError: s.lastError ?? null,
        retries: Array.isArray(s.retries) ? s.retries : [],
        resubmitInFlight: s.resubmitInFlight ?? null,
        maxAgeMs: s.maxAgeMs ?? fallback.maxAgeMs,
        typicalSec: s.typicalSec ?? fallback.typicalSec,
        generationId: s.generationId,
        origin: s.origin,
        last: s.last,
        ...(s.local ? { local: s.local } : {}),
    };
}

// ── Submit ─────────────────────────────────────────────────────────────────

export interface BeginProviderJobInput {
    userId: string;
    provider: ProviderJobProvider;
    /** The model the user picked (Job.modelId). */
    modelId: string;
    kind: ProviderJobKind;
    params: Omit<ProviderJobParams, 'pj'>;
    keySource?: string;
    requestedSeconds?: number | null;
}

export interface SubmittedRequest {
    requestId: string;
    statusUrl?: string | null;
    raw?: unknown;
}

export class ProviderSubmitError extends Error {
    readonly jobId: string;
    readonly cause: unknown;
    constructor(jobId: string, cause: unknown) {
        super((cause as Error)?.message ?? String(cause));
        this.name = 'ProviderSubmitError';
        this.jobId = jobId;
        this.cause = cause;
    }
}

/**
 * Persist the Job row FIRST (status `submitting`), then POST, then record the
 * provider's request id. A crash between POST and the update leaves the row
 * in `submitting`; it fails safe after SUBMIT_STALE_MS and is never resubmitted.
 * A POST that throws marks the job failed and rethrows the original error.
 */
export async function submitProviderJob(
    input: BeginProviderJobInput,
    submit: () => Promise<SubmittedRequest>,
    depsIn?: Partial<ProviderJobDeps>
): Promise<{ jobId: string; requestId: string; typicalSec: number; maxAgeSec: number }> {
    const deps = withDeps(depsIn);
    const timing = timingFor(input.provider, input.modelId, input.kind);
    const state: ProviderJobState = {
        pj: 1, requestId: null, polls: 0, pollErrors: 0, retries: [], maxAgeMs: timing.maxAgeMs, typicalSec: timing.typicalSec, origin: 'submit',
    };
    const job = await deps.prisma.job.create({
        data: {
            userId: input.userId,
            provider: input.provider,
            modelId: input.modelId,
            type: input.kind,
            status: PJ_STATUS.submitting,
            params: { pj: 1, ...input.params } as any,
            providerResponseRaw: state as any,
            keySource: input.keySource ?? 'byok',
            requestedSeconds: input.requestedSeconds ?? null,
            creditsReserved: 0,
            attempts: 0,
        },
        select: { id: true },
    });

    let submitted: SubmittedRequest;
    try {
        submitted = await submit();
    } catch (err) {
        await deps.prisma.job.updateMany({
            where: { id: job.id, status: PJ_STATUS.submitting },
            data: {
                status: PJ_STATUS.failed,
                error: ((err as Error)?.message ?? 'Submit failed').slice(0, 1000),
                errorCode: 'submit_failed',
                finishedAt: new Date(deps.now()),
            },
        });
        throw new ProviderSubmitError(job.id, err);
    }

    deps.log(`[provider-jobs] submitted job=${job.id} provider=${input.provider} model=${input.params.submitModelId} request_id=${submitted.requestId}`);
    const t = deps.now();
    await deps.prisma.job.updateMany({
        where: { id: job.id, status: PJ_STATUS.submitting },
        data: {
            status: PJ_STATUS.pending,
            attempts: 1,
            providerResponseRaw: {
                ...state,
                requestId: submitted.requestId,
                statusUrl: submitted.statusUrl ?? null,
                submittedAt: iso(t),
                nextPollAt: iso(t + nextPollDelayMs(0)),
                last: trimRaw(submitted.raw ?? null),
            } satisfies ProviderJobState as any,
        },
    });
    return { jobId: job.id, requestId: submitted.requestId, typicalSec: timing.typicalSec, maxAgeSec: Math.round(timing.maxAgeMs / 1000) };
}

/**
 * Adopt a request the provider already accepted (e.g. a synchronous caller's
 * own wait ran out) so it finishes in the background instead of being lost.
 * Never POSTs.
 */
export async function adoptProviderRequest(
    input: BeginProviderJobInput & { requestId: string; statusUrl?: string | null; submittedAt?: number; origin?: 'handoff' | 'recovery'; attempts?: number },
    depsIn?: Partial<ProviderJobDeps>
): Promise<{ jobId: string }> {
    const deps = withDeps(depsIn);
    const timing = timingFor(input.provider, input.modelId, input.kind);
    const t = deps.now();
    const job = await deps.prisma.job.create({
        data: {
            userId: input.userId,
            provider: input.provider,
            modelId: input.modelId,
            type: input.kind,
            status: PJ_STATUS.pending,
            params: { pj: 1, ...input.params } as any,
            providerResponseRaw: {
                pj: 1,
                requestId: input.requestId,
                statusUrl: input.statusUrl ?? null,
                submittedAt: iso(input.submittedAt ?? t),
                nextPollAt: iso(t),
                polls: 0,
                pollErrors: 0,
                retries: [],
                maxAgeMs: timing.maxAgeMs,
                typicalSec: timing.typicalSec,
                origin: input.origin ?? 'handoff',
            } satisfies ProviderJobState as any,
            keySource: input.keySource ?? 'byok',
            requestedSeconds: input.requestedSeconds ?? null,
            creditsReserved: 0,
            attempts: input.attempts ?? 1,
        },
        select: { id: true },
    });
    deps.log(`[provider-jobs] adopted job=${job.id} provider=${input.provider} request_id=${input.requestId} origin=${input.origin ?? 'handoff'}`);
    return { jobId: job.id };
}

// ── Tick (poll / finalize / recorded resubmit) ─────────────────────────────

export type TickOutcome =
    | 'missing' | 'not_provider_job' | 'terminal' | 'submitting' | 'submit_lost'
    | 'not_due' | 'leased' | 'lost_race' | 'pending' | 'poll_error'
    | 'succeeded' | 'failed' | 'timed_out' | 'resubmitted' | 'download_retry' | 'requeued';

class LeaseLostError extends Error {
    constructor() { super('lease lost'); this.name = 'LeaseLostError'; }
}

/**
 * Advance one provider job by at most one step. Safe to call from anywhere,
 * any number of times, concurrently: cron drain, the owner's status poll.
 * `force` swaps the backoff schedule for a flat `minIntervalMs` (still respects the lease).
 */
export async function tickProviderJob(
    jobId: string,
    opts: { force?: boolean; minIntervalMs?: number; deps?: Partial<ProviderJobDeps> } = {}
): Promise<TickOutcome> {
    const deps = withDeps(opts.deps);
    const db = deps.prisma;
    const job = await db.job.findUnique({ where: { id: jobId } });
    if (!job) return 'missing';
    if (!isProviderJobParams(job.params)) return 'not_provider_job';
    // FlyPic Desktop jobs are pushed by the worker, not polled (./local.ts).
    if (job.provider === 'local') return tickLocalJob(job, deps);
    const now = deps.now();
    const params = job.params as ProviderJobParams;
    const state = readState(job.providerResponseRaw, timingFor(job.provider, job.modelId, job.type));

    if (job.status === PJ_STATUS.submitting) {
        if (now - ms(job.createdAt) < SUBMIT_STALE_MS) return 'submitting';
        // We don't know whether the provider accepted the POST. Never resubmit.
        const r = await db.job.updateMany({
            where: { id: jobId, status: PJ_STATUS.submitting },
            data: {
                status: PJ_STATUS.failed,
                errorCode: 'submit_unknown',
                error: 'We lost the connection while sending this job, so we could not confirm the provider received it. It was NOT resent. If it shows up in your provider dashboard, it can be recovered.',
                finishedAt: new Date(now),
            },
        });
        return r.count ? 'submit_lost' : 'lost_race';
    }

    // Claim a lease.
    const leaseAt = new Date(now);
    let claimed: { count: number };
    if (job.status === PJ_STATUS.pending) {
        // Owner is watching (force): poll at most every minIntervalMs. Otherwise follow the backoff.
        const due = opts.force
            ? !state.lastPolledAt || now - ms(state.lastPolledAt) >= (opts.minIntervalMs ?? 8_000)
            : !state.nextPollAt || ms(state.nextPollAt) <= now;
        if (!due) return 'not_due';
        claimed = await db.job.updateMany({
            where: { id: jobId, status: PJ_STATUS.pending },
            data: { status: PJ_STATUS.leased, startedAt: leaseAt },
        });
    } else if (job.status === PJ_STATUS.leased) {
        if (job.startedAt && now - ms(job.startedAt) < LEASE_MS) return 'leased';
        // Previous holder died (restart / crash) — take over.
        claimed = await db.job.updateMany({
            where: { id: jobId, status: PJ_STATUS.leased, startedAt: job.startedAt ?? null },
            data: { status: PJ_STATUS.leased, startedAt: leaseAt },
        });
        if (claimed.count) deps.log(`[provider-jobs] job=${jobId} took over a stale lease`);
    } else {
        return 'terminal';
    }
    if (!claimed.count) return 'lost_race';

    const lease = { id: jobId, status: PJ_STATUS.leased, startedAt: leaseAt };
    /** Write under the lease; throws LeaseLostError if someone else holds it now. */
    const write = async (data: Record<string, unknown>, client: any = db) => {
        const r = await client.job.updateMany({ where: lease, data });
        if (!r.count) throw new LeaseLostError();
    };
    const release = (s: ProviderJobState, extra: Record<string, unknown> = {}) =>
        write({ status: PJ_STATUS.pending, providerResponseRaw: s as any, ...extra });
    const fail = (s: ProviderJobState, error: string, errorCode: string) =>
        write({ status: PJ_STATUS.failed, providerResponseRaw: s as any, error: error.slice(0, 1000), errorCode, finishedAt: new Date(deps.now()) });

    try {
        // A takeover found a resubmit that may or may not have reached the provider.
        if (state.resubmitInFlight) {
            await fail(
                { ...state, resubmitInFlight: null },
                `An automatic retry of request ${state.resubmitInFlight.previousRequestId} was interrupted, so we can't tell whether it reached the provider. We did not send it again — check your provider dashboard.`,
                'resubmit_unknown'
            );
            return 'failed';
        }
        if (!state.requestId) {
            await fail(state, 'This job has no provider request id.', 'no_request_id');
            return 'failed';
        }

        const age = now - ms(state.submittedAt ?? job.createdAt);
        const providerName = job.provider === 'higgsfield' ? 'Higgsfield' : job.provider === 'replicate' ? 'Replicate' : job.provider;
        const adapter = deps.adapters[job.provider];
        if (!adapter) {
            await fail(state, `No status adapter for provider ${job.provider}.`, 'no_adapter');
            return 'failed';
        }

        const key = await deps.resolveKey(job.userId, job.provider);
        let poll: ProviderPoll | null = null;
        let pollError: string | null = null;
        if (!key) {
            pollError = `Your ${providerName} key is no longer connected — reconnect it under Connect your AI so we can collect this result.`;
        } else {
            try {
                poll = await adapter.poll(state.requestId, key, { statusUrl: state.statusUrl });
            } catch (err) {
                pollError = ((err as Error)?.message ?? String(err)).slice(0, 500);
            }
        }

        const polled: ProviderJobState = {
            ...state,
            polls: state.polls + 1,
            lastPolledAt: iso(now),
            ...(poll ? { lastStatus: poll.status, last: poll.raw, lastError: null, pollErrors: 0 } : { lastError: pollError, pollErrors: state.pollErrors + 1 }),
        };

        if (!poll || poll.state === 'pending') {
            if (age > state.maxAgeMs) {
                await fail(
                    polled,
                    `${providerName} hasn't finished request ${state.requestId} after ${Math.round(state.maxAgeMs / 60_000)} minutes, so we stopped waiting. It was NOT resubmitted${poll ? ` (last status: ${poll.status})` : ''}. If it completes later it can be recovered into your feed.`,
                    'provider_timeout'
                );
                deps.log(`[provider-jobs] job=${jobId} request_id=${state.requestId} timed out after ${Math.round(age / 1000)}s (max ${state.maxAgeMs / 1000}s) — not resubmitted`);
                return 'timed_out';
            }
            await release({ ...polled, nextPollAt: iso(now + nextPollDelayMs(polled.polls)) });
            return poll ? 'pending' : 'poll_error';
        }

        if (poll.state === 'failed') {
            // The one existing "retry once on a generic failure" — provider-reported only, recorded on the job.
            if (poll.retryable && adapter.resubmit && (job.attempts ?? 1) < MAX_SUBMITS && age < state.maxAgeMs / 2) {
                const marker: ProviderJobState = { ...polled, resubmitInFlight: { at: iso(deps.now()), previousRequestId: state.requestId } };
                await write({ providerResponseRaw: marker as any });
                let next: { requestId: string; statusUrl: string | null };
                try {
                    next = await adapter.resubmit(params.submitModelId, params.input, key!);
                } catch (err) {
                    const retries = [...state.retries, { requestId: state.requestId, reason: poll.upstreamError, at: iso(deps.now()), newRequestId: null }];
                    await fail(
                        { ...polled, retries, resubmitInFlight: null },
                        `${poll.message} An automatic retry could not be sent: ${((err as Error)?.message ?? '').slice(0, 200)}`,
                        'provider_failed'
                    );
                    return 'failed';
                }
                const t = deps.now();
                const retries = [...state.retries, { requestId: state.requestId, reason: poll.upstreamError, at: iso(t), newRequestId: next.requestId }];
                await write({
                    status: PJ_STATUS.pending,
                    attempts: (job.attempts ?? 1) + 1,
                    providerResponseRaw: {
                        ...polled,
                        requestId: next.requestId,
                        statusUrl: next.statusUrl,
                        retries,
                        resubmitInFlight: null,
                        polls: 0,
                        nextPollAt: iso(t + nextPollDelayMs(0)),
                    } satisfies ProviderJobState as any,
                });
                deps.log(`[provider-jobs] job=${jobId} generic failure on request_id=${state.requestId} — retried once as request_id=${next.requestId}`);
                return 'resubmitted';
            }
            await fail(polled, poll.message, poll.status === 'nsfw' ? 'provider_content_filter' : 'provider_failed');
            deps.log(`[provider-jobs] job=${jobId} request_id=${state.requestId} failed: ${poll.message}`);
            return 'failed';
        }

        // Succeeded: copy the output to our storage, then save to the feed exactly once.
        const out = params.output;
        let storedUrl = poll.outputUrl;
        if (deps.storage.isConfigured()) {
            let blob: Blob | null = null;
            try {
                blob = await deps.download(poll.outputUrl);
            } catch {
                blob = null;
            }
            if (blob) {
                // Deterministic key: a takeover re-upload overwrites the same object.
                const stored = await deps.storage.put(`${out.storagePrefix}/${job.userId}-${jobId}.${out.ext}`, blob, { access: 'public', contentType: out.contentType });
                storedUrl = stored.url;
            } else if ((state.downloadFailures ?? 0) < 3) {
                await release({ ...polled, downloadFailures: (state.downloadFailures ?? 0) + 1, nextPollAt: iso(now + 15_000) });
                return 'download_retry';
            } else {
                deps.log(`[provider-jobs] job=${jobId} could not copy output — saving the provider URL`);
            }
        }

        await finalizeProviderJobSuccess(job, { storedUrl, providerUrl: poll.outputUrl, state: polled, requestId: state.requestId, write }, deps);
        deps.log(`[provider-jobs] job=${jobId} request_id=${state.requestId} succeeded after ${Math.round(age / 1000)}s → feed`);
        return 'succeeded';
    } catch (err) {
        if (err instanceof LeaseLostError) return 'lost_race';
        // Unexpected error (DB blip, storage down): give the lease back and try again later.
        deps.log(`[provider-jobs] job=${jobId} tick error: ${(err as Error)?.message}`);
        try {
            await release({ ...state, lastError: ((err as Error)?.message ?? 'error').slice(0, 300), nextPollAt: iso(deps.now() + 30_000) });
        } catch {
            // lease lost or DB down — a later tick takes over after LEASE_MS
        }
        return 'poll_error';
    }
}

// ── Finalize (shared by polled providers and local desktop workers) ─────────

/**
 * Mark the job succeeded and save the output to the user's feed in ONE
 * transaction, under the caller's lease (`write` throws LeaseLostError when
 * someone else holds the job now), so a result is saved exactly once.
 */
export async function finalizeProviderJobSuccess(
    job: any,
    args: {
        storedUrl: string;
        /** Where the provider served it, when different from storedUrl. */
        providerUrl?: string | null;
        state: ProviderJobState;
        requestId: string | null;
        write: (data: Record<string, unknown>, client?: any) => Promise<void>;
        auditExtra?: Record<string, unknown>;
    },
    deps: ProviderJobDeps
): Promise<{ generationId: string }> {
    const params = job.params as ProviderJobParams;
    const out = params.output;
    const finishedAt = new Date(deps.now());
    const doneState: ProviderJobState = { ...args.state, nextPollAt: undefined };
    let generationId = '';
    await deps.prisma.$transaction(async (tx: any) => {
        await args.write({ status: PJ_STATUS.succeeded, resultUrl: args.storedUrl, finishedAt, error: null, errorCode: null, providerResponseRaw: doneState as any }, tx);
        const gen = await tx.generation.create({
            data: {
                userId: job.userId,
                prompt: out.prompt || (job.type === 'motion-transfer' ? 'Motion transfer' : 'Video'),
                imageUrl: args.storedUrl,
                originalUrl: args.providerUrl && args.storedUrl !== args.providerUrl ? args.providerUrl : undefined,
                type: out.generationType,
                model: out.model,
                aspectRatio: out.aspectRatio || undefined,
                creditsUsed: out.creditsUsed ?? 0,
                keySource: out.keySource,
                isPublic: out.isPublic,
                duration: Math.max(0, finishedAt.getTime() - ms(job.createdAt)),
            },
            select: { id: true },
        });
        generationId = gen.id;
        await tx.job.update({ where: { id: job.id }, data: { providerResponseRaw: { ...doneState, generationId: gen.id } as any } });
    });
    deps.audit({
        action: out.generationType === 'video' ? 'video.generated' : 'image.generated',
        entityType: 'generation',
        entityId: args.requestId ?? job.id,
        userId: job.userId,
        newValue: { model: out.model, provider: job.provider, keySource: out.keySource, jobId: job.id, attempts: job.attempts, ...(out.audit ?? {}), ...(args.auditExtra ?? {}) },
    }).catch(() => {});
    return { generationId };
}

export { LeaseLostError };

// ── Drain (cron) ───────────────────────────────────────────────────────────

/**
 * Cron entry: advance every in-flight provider job (oldest first) within a
 * time budget. Each tick is lease-guarded, so overlapping drains on several
 * machines are safe.
 */
export async function drainProviderJobs(opts: { budgetMs?: number; limit?: number; concurrency?: number; deps?: Partial<ProviderJobDeps> } = {}): Promise<{ checked: number; outcomes: Record<string, number> }> {
    const deps = withDeps(opts.deps);
    const start = deps.now();
    const budgetMs = opts.budgetMs ?? 90_000;
    const rows: Array<{ id: string }> = await deps.prisma.job.findMany({
        where: { status: { in: [...PJ_ACTIVE_STATUSES] } },
        orderBy: { createdAt: 'asc' },
        take: opts.limit ?? 200,
        select: { id: true },
    });
    const outcomes: Record<string, number> = {};
    let i = 0;
    const worker = async () => {
        while (i < rows.length && deps.now() - start < budgetMs) {
            const { id } = rows[i++];
            const o = await tickProviderJob(id, { deps: opts.deps });
            outcomes[o] = (outcomes[o] ?? 0) + 1;
        }
    };
    await Promise.all(Array.from({ length: Math.max(1, opts.concurrency ?? 4) }, worker));
    const interesting = Object.entries(outcomes).filter(([k]) => !['not_due', 'leased', 'not_provider_job'].includes(k));
    if (interesting.length) deps.log(`[provider-jobs] drain checked=${rows.length} ${JSON.stringify(outcomes)}`);
    return { checked: rows.length, outcomes };
}

// ── Client view ────────────────────────────────────────────────────────────

export interface ProviderJobView {
    id: string;
    /** processing | succeeded | failed */
    state: 'processing' | 'succeeded' | 'failed';
    status: string;
    provider: string;
    kind: string;
    modelId: string;
    label: string | null;
    requestId: string | null;
    providerStatus: string | null;
    attempts: number;
    retriedOnce: boolean;
    retries: ProviderJobRetry[];
    resultUrl: string | null;
    generationId: string | null;
    error: string | null;
    errorCode: string | null;
    note: string | null;
    /** 0..1 when the provider reports it (FlyPic Desktop workers do). */
    progress: number | null;
    stage: string | null;
    createdAt: string;
    finishedAt: string | null;
    elapsedSec: number;
    typicalSec: number;
    maxAgeSec: number;
}

/** Owner-safe view of a provider job (no provider body / inputs). */
export function providerJobView(job: any, nowMs: number = Date.now()): ProviderJobView {
    const params = (isProviderJobParams(job.params) ? job.params : null) as ProviderJobParams | null;
    const state = readState(job.providerResponseRaw, timingFor(job.provider, job.modelId, job.type));
    const terminal = job.status === PJ_STATUS.succeeded || job.status === PJ_STATUS.failed;
    const end = terminal && job.finishedAt ? ms(job.finishedAt) : nowMs;
    return {
        id: job.id,
        state: job.status === PJ_STATUS.succeeded ? 'succeeded' : job.status === PJ_STATUS.failed ? 'failed' : 'processing',
        status: job.status,
        provider: job.provider,
        kind: job.type,
        modelId: job.modelId,
        label: params?.label ?? null,
        requestId: state.requestId,
        providerStatus: state.lastStatus ?? null,
        attempts: job.attempts ?? 0,
        retriedOnce: state.retries.some((r) => !!r.newRequestId),
        retries: state.retries,
        resultUrl: job.resultUrl ?? null,
        generationId: state.generationId ?? null,
        error: job.error ?? null,
        errorCode: job.errorCode ?? null,
        note: terminal ? null : state.lastError ?? null,
        progress: typeof state.local?.progress === 'number' ? state.local.progress : null,
        stage: state.local?.stage ?? null,
        createdAt: new Date(job.createdAt).toISOString(),
        finishedAt: job.finishedAt ? new Date(job.finishedAt).toISOString() : null,
        elapsedSec: Math.max(0, Math.round((end - ms(job.createdAt)) / 1000)),
        typicalSec: state.typicalSec,
        maxAgeSec: Math.round(state.maxAgeMs / 1000),
    };
}

/** Find a provider job by provider request id (any attempt). */
export async function findProviderJobByRequestId(provider: string, requestId: string, depsIn?: Partial<ProviderJobDeps>): Promise<any | null> {
    const deps = withDeps(depsIn);
    return deps.prisma.job.findFirst({
        where: { provider, providerResponseRaw: { path: ['requestId'], equals: requestId } },
        orderBy: { createdAt: 'desc' },
    });
}

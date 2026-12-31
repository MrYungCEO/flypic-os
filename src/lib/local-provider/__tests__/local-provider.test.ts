/**
 * `local` provider (FlyPic Desktop pull-workers) — mock worker, in-memory DB,
 * no network, no real generation.
 *
 *  - register / heartbeat / deregister, scoped to the user
 *  - local model readiness: ready only with an online worker advertising it
 *  - /api/models + MCP list_models expose provider 'local', badge, hint
 *  - routing: no worker → 409 local_worker_required (not a key prompt);
 *    otherwise a durable provider job (Job row, provider 'local', 0 credits)
 *  - claim (exactly once) → progress → upload-url → complete → Generation saved once
 *  - lease safety: wrong/stale lease rejected; lost worker re-queued once, then failed
 *  - cron drain fails unclaimed jobs when no desktop comes online
 *  - the polled-provider machinery (keys, adapters, downloads) is never touched
 */
import { clock, fakePrisma, resetDb, rows, seedUser } from '../../provider-jobs/__tests__/fake-db';
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
    registerWorker,
    heartbeatWorker,
    localModelsForUser,
    localStatusForUser,
    findLocalModel,
    withLocalModels,
} from '../workers';
import { routeLocalGeneration, localJobInput } from '../route';
import { LOCAL_WORKER_REQUIRED_CODE, WORKER_ONLINE_WINDOW_MS, LOCAL_BADGE } from '../catalog';
import {
    claimLocalJob,
    localJobProgress,
    localJobUploadUrl,
    completeLocalJob,
    localOutputKey,
    type LocalJobDeps,
} from '../../provider-jobs/local';
import { drainProviderJobs, tickProviderJob } from '../../provider-jobs/service';
import { jobStatusForOwner } from '../../provider-jobs/status';
import { PJ_STATUS, LOCAL_UNCLAIMED_MAX_MS, LOCAL_WORKER_LOST_MS } from '../../provider-jobs/config';
import { computeReadiness, type ReadinessState } from '../../../hooks/useProviderReadiness';

const USER = 'user_local_1';
const OTHER = 'user_local_2';
const VIDEO = 'https://flypic-media.fly.storage.tigris.dev/uploads/drive.mp4';
const IMAGE = 'https://flypic-media.fly.storage.tigris.dev/uploads/char.png';
const STORAGE_BASE = 'https://flypic-media.fly.storage.tigris.dev/';

const realFetch = globalThis.fetch;
const realLog = console.log;
const realWarn = console.warn;
let fetchCalls = 0;

const forbidden = (what: string) => async () => {
    throw new Error(`${what} must never be called for a local job`);
};

/** Deps for every local call: fake DB + clock, mocked storage presign, nothing external. */
function deps(extra: Partial<LocalJobDeps> = {}): Partial<LocalJobDeps> {
    return {
        prisma: fakePrisma,
        now: () => clock.now,
        sleep: async (ms: number) => {
            clock.now += ms;
        },
        presignPut: async (key, o) => ({
            uploadUrl: `${STORAGE_BASE}${key}?X-Amz-Signature=fake`,
            method: 'PUT' as const,
            headers: { 'Content-Type': o.contentType },
            url: `${STORAGE_BASE}${key}`,
        }),
        keyFromUrl: (u: string) => (u.startsWith(STORAGE_BASE) ? u.slice(STORAGE_BASE.length).split('?')[0] : null),
        storage: { isConfigured: () => true, put: forbidden('storage.put') as any },
        download: forbidden('download') as any,
        resolveKey: forbidden('resolveKey') as any,
        adapters: {},
        audit: async () => undefined,
        log: () => undefined,
        ...extra,
    };
}
const ld = () => ({ prisma: fakePrisma, now: () => clock.now });

async function register(userId = USER, opts: Record<string, unknown> = {}) {
    const r = await registerWorker(
        userId,
        {
            machineId: `machine-${userId}`,
            name: 'Studio PC',
            platform: 'linux',
            appVersion: '0.4.0',
            comfyuiUp: true,
            gpu: { name: 'RTX 4090', vramGb: 24 },
            models: [{ modelId: 'motion-swap', name: 'Motion Swap', type: 'video' }],
            ...opts,
        },
        ld()
    );
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return (r.body as any).workerId as string;
}

async function queueMotionSwap(userId = USER) {
    const r = await routeLocalGeneration(
        { userId, modelId: 'motion-swap', body: { prompt: 'a knight', videoUrl: VIDEO, referenceImage: IMAGE, mode: 'replace', params: { steps: 6 } } },
        { local: ld(), jobs: deps() }
    );
    assert.ok(r);
    return r!;
}

beforeEach(() => {
    resetDb();
    // FlyPic Desktop is Pro-only; the fixtures are Pro users (the gate itself is tested in desktop-entitlement.test.ts).
    seedUser(USER, 'pro');
    seedUser(OTHER, 'pro');
    fetchCalls = 0;
    // Any real network call fails the test — nothing here may hit a provider.
    globalThis.fetch = (async () => {
        fetchCalls += 1;
        throw new Error('network disabled in tests');
    }) as typeof fetch;
    console.log = () => undefined;
    console.warn = () => undefined;
});
afterEach(() => {
    globalThis.fetch = realFetch;
    console.log = realLog;
    console.warn = realWarn;
    assert.equal(fetchCalls, 0, 'no network calls');
});

// ── Register / heartbeat ──────────────────────────────────────────────────

test('register returns a workerId; re-register of the same machine reuses it; auth + validation', async () => {
    assert.equal((await registerWorker(null, { machineId: 'x' }, ld())).status, 401);
    assert.equal((await registerWorker(USER, { models: [] }, ld())).status, 400);

    rows('aiModel').push({ id: 'm1', modelId: 'flux-dev', provider: 'replicate', type: 'image', name: 'Flux', isActive: true });
    const r = await registerWorker(
        USER,
        {
            machineId: 'm-1',
            comfyuiUp: true,
            models: [
                { modelId: 'motion-swap', type: 'video' },
                { modelId: 'krea2-local', name: 'Krea 2 (Local)', type: 'image' },
                { modelId: 'flux-dev', type: 'image' }, // a cloud model id — must not be hijacked
                { modelId: 'bad id!', type: 'image' },
                { modelId: 'no-type' },
            ],
        },
        ld()
    );
    assert.equal(r.status, 200);
    const b = r.body as any;
    assert.ok(b.workerId);
    assert.deepEqual(b.acceptedModels, ['motion-swap', 'krea2-local']);
    assert.deepEqual(b.rejectedModels.map((x: any) => x.modelId).sort(), ['bad id!', 'flux-dev', 'no-type'].sort());
    assert.equal(b.heartbeatIntervalMs, 15_000);
    assert.equal(b.status, 'online');

    const again = await registerWorker(USER, { machineId: 'm-1', comfyuiUp: true, models: [] }, ld());
    assert.equal((again.body as any).workerId, b.workerId);
    assert.equal(rows('localWorker').length, 1);

    // ComfyUI down → registered but never routed to.
    const down = await registerWorker(USER, { machineId: 'm-2', comfyuiUp: false, models: [{ modelId: 'motion-swap', type: 'video' }] }, ld());
    assert.equal((down.body as any).status, 'unavailable');
});

test('heartbeat is scoped to the owner; offline deregisters', async () => {
    const workerId = await register();
    assert.equal((await heartbeatWorker(OTHER, { workerId, comfyuiUp: true }, ld())).status, 404);
    assert.equal((await heartbeatWorker(USER, { workerId: 'nope' }, ld())).status, 404);
    clock.now += 10_000;
    const hb = await heartbeatWorker(USER, { workerId, comfyuiUp: true }, ld());
    assert.equal(hb.status, 200);
    assert.equal(rows('localWorker')[0].lastSeenAt.getTime(), clock.now);

    await heartbeatWorker(USER, { workerId, status: 'offline' }, ld());
    const st = await localStatusForUser(USER, ld());
    assert.equal((st.body as any).online, false);
    assert.equal((await findLocalModel(USER, 'motion-swap', ld()))!.onlineWorkers.length, 0);
});

// ── Readiness ─────────────────────────────────────────────────────────────

test('local models are ready only while an online worker advertises them', async () => {
    let list = await localModelsForUser(USER, 'video', ld());
    let ms = list.find((m) => m.modelId === 'motion-swap')!;
    assert.equal(ms.provider, 'local');
    assert.equal(ms.ready, false);
    assert.equal(ms.readyReason, 'no_worker_online');
    assert.equal(ms.badge, LOCAL_BADGE);
    assert.match(ms.hint, /Open FlyPic Desktop/);
    assert.equal(ms.keyRequired, false);
    assert.equal(ms.creditCost, 0);

    await register(OTHER); // someone else's machine never counts
    assert.equal((await localModelsForUser(USER, 'video', ld())).find((m) => m.modelId === 'motion-swap')!.ready, false);

    const workerId = await register(USER, { models: [{ modelId: 'motion-swap', type: 'video' }, { modelId: 'krea2-local', name: 'Krea 2 (Local)', type: 'image' }] });
    list = await localModelsForUser(USER, null, ld());
    ms = list.find((m) => m.modelId === 'motion-swap')!;
    assert.equal(ms.ready, true);
    assert.equal(ms.local.workersOnline, 1);
    assert.ok(list.find((m) => m.modelId === 'krea2-local' && m.ready && m.type === 'image'), 'advertised model listed while online');
    assert.equal((await localModelsForUser(USER, 'image', ld())).some((m) => m.modelId === 'motion-swap'), false, 'type filter');

    // Heartbeats stop → offline after the window; advertised-only models disappear.
    clock.now += WORKER_ONLINE_WINDOW_MS + 1_000;
    list = await localModelsForUser(USER, null, ld());
    assert.equal(list.find((m) => m.modelId === 'motion-swap')!.ready, false);
    assert.equal(list.some((m) => m.modelId === 'krea2-local'), false);

    // ComfyUI reported down → unavailable → not ready.
    await heartbeatWorker(USER, { workerId, comfyuiUp: false }, ld());
    assert.equal((await localModelsForUser(USER, 'video', ld()))[0].ready, false);
    await heartbeatWorker(USER, { workerId, comfyuiUp: true }, ld());
    assert.equal((await localModelsForUser(USER, 'video', ld()))[0].ready, true);

    // Signed out: catalog only, never ready.
    const anon = await localModelsForUser(null, null, ld());
    assert.deepEqual(anon.map((m) => [m.modelId, m.ready]), [['motion-swap', false]]);
});

test('studio readiness: local models need FlyPic Desktop, never a provider key', () => {
    const base: ReadinessState = { loading: false, loaded: true, cryptoConfigured: true, byokEnabled: false, plan: 'free', providers: {}, local: { online: false, workersOnline: 0, models: [] } };
    const model = { modelId: 'motion-swap', provider: 'local', type: 'video', name: 'Motion Swap' };
    const off = computeReadiness(base, model);
    assert.equal(off.status, 'setup-needed');
    assert.equal(off.local, true);
    assert.equal(off.provider, null);
    assert.equal(off.providerName, 'FlyPic Desktop');
    const on = computeReadiness({ ...base, local: { online: true, workersOnline: 1, models: ['motion-swap'] } }, model);
    assert.equal(on.status, 'ready');
    assert.equal(on.local, true);
    // A cloud model is unaffected by the desktop being online.
    const cloud = computeReadiness({ ...base, local: { online: true, workersOnline: 1, models: ['motion-swap'] } }, { modelId: 'minimax/video-01', provider: 'replicate', type: 'video' });
    assert.equal(cloud.status, 'setup-needed');
    assert.equal(cloud.provider, 'replicate');
    assert.notEqual(cloud.local, true);
});

// ── /api/models + MCP list_models ─────────────────────────────────────────

test('MCP list_models + withLocalModels expose provider local with ready/badge/hint', async () => {
    rows('aiModel').push({ id: 'v1', modelId: 'minimax/video-01', name: 'MiniMax', type: 'video', provider: 'replicate', isActive: true, isDefault: true, description: null });
    // Default deps (real Date.now) — the worker is fresh in real time.
    const realNow = Date.now();
    rows('localWorker').push({
        id: 'w_mcp', userId: USER, machineId: 'mm', status: 'online', comfyuiUp: true, name: null, platform: null, appVersion: null, gpu: null,
        models: [{ modelId: 'motion-swap', name: 'Motion Swap', type: 'video' }], lastSeenAt: new Date(realNow), createdAt: new Date(realNow), updatedAt: new Date(realNow),
    });
    const { listModels } = await import('../../mcp/services/queries');
    const mine = await listModels('video', { userId: USER });
    const ms: any = mine.find((m: any) => m.modelId === 'motion-swap');
    assert.ok(ms, 'motion-swap listed');
    assert.equal(ms.provider, 'local');
    assert.equal(ms.ready, true);
    assert.equal(ms.runsOn, 'desktop');
    assert.equal(ms.badge, LOCAL_BADGE);
    assert.equal(ms.keyRequired, false);
    assert.ok(mine.find((m: any) => m.modelId === 'minimax/video-01' && m.provider === 'replicate' && m.ready === undefined), 'cloud models unchanged');

    const theirs: any = (await listModels('video', { userId: OTHER })).find((m: any) => m.modelId === 'motion-swap');
    assert.equal(theirs.ready, false);
    assert.match(theirs.hint, /Open FlyPic Desktop/);

    // A DB row with the same id is replaced by the local entry (no duplicates).
    const merged = await withLocalModels([{ modelId: 'motion-swap', provider: 'local' }, { modelId: 'x/y', provider: 'replicate' }], 'video', { userId: USER, deps: { prisma: fakePrisma, now: () => realNow } });
    assert.equal(merged.filter((m) => m.modelId === 'motion-swap').length, 1);
    assert.equal((merged.find((m) => m.modelId === 'motion-swap') as any).ready, true);
});

test('GET /api/models lists motion-swap as a local model (signed out → not ready)', async () => {
    rows('aiModel').push({ id: 'v1', modelId: 'minimax/video-01', name: 'MiniMax', type: 'video', provider: 'replicate', isActive: true, isDefault: true, description: null, creditCost: 5, inputSchema: null });
    const { GET } = await import('../../../app/api/models/route');
    const res = await GET(new Request('http://localhost/api/models?type=video'));
    assert.equal(res.status, 200);
    const body = await res.json();
    const ms = body.models.find((m: any) => m.modelId === 'motion-swap');
    assert.ok(ms, 'motion-swap in /api/models');
    assert.equal(ms.provider, 'local');
    assert.equal(ms.ready, false);
    assert.equal(ms.readyReason, 'no_worker_online');
    assert.equal(ms.badge, LOCAL_BADGE);
    assert.match(ms.hint, /FlyPic Desktop/);
    assert.equal(ms.creditCost, 0);
    assert.ok(body.models.find((m: any) => m.modelId === 'minimax/video-01'));
});

// ── Routing ───────────────────────────────────────────────────────────────

test('routing: cloud models untouched; no worker → 409 open-desktop; bad input → 400', async () => {
    assert.equal(await routeLocalGeneration({ userId: USER, modelId: 'minimax/video-01', body: { prompt: 'x' } }, { local: ld(), jobs: deps() }), null);
    assert.equal(await routeLocalGeneration({ userId: USER, modelId: 'krea2-local', body: { prompt: 'x' } }, { local: ld(), jobs: deps() }), null, 'unadvertised non-catalog id is not local');

    const off = await queueMotionSwap();
    assert.equal(off.status, 409);
    assert.equal(off.body.code, LOCAL_WORKER_REQUIRED_CODE);
    assert.equal(off.body.provider, 'local');
    assert.equal(off.body.action, 'open_flypic_desktop');
    assert.notEqual(off.body.code, 'provider_setup_required');
    assert.equal(rows('job').length, 0, 'nothing queued');

    await register();
    const missing = await routeLocalGeneration({ userId: USER, modelId: 'motion-swap', body: { videoUrl: VIDEO } }, { local: ld(), jobs: deps() });
    assert.equal(missing!.status, 400);
    assert.deepEqual(missing!.body.missing, ['referenceImages']);
    const inline = await routeLocalGeneration({ userId: USER, modelId: 'motion-swap', body: { videoUrl: 'data:video/mp4;base64,AAAA', referenceImage: IMAGE } }, { local: ld(), jobs: deps() });
    assert.equal(inline!.status, 400);
    assert.equal(rows('job').length, 0);

    // Aliases map onto the desktop's input names.
    const { input } = localJobInput({ prompt: 'p', videoUrl: VIDEO, startImage: IMAGE, seed: 7, params: { poseStrength: 0.8 } });
    assert.deepEqual(input, { prompt: 'p', seed: 7, video: VIDEO, referenceImage: IMAGE, startImage: IMAGE, poseStrength: 0.8 });
});

test('full flow: queue → claim → progress → upload-url → complete saves to the library exactly once, free', async () => {
    const workerId = await register();
    const q = await queueMotionSwap();
    assert.equal(q.status, 202);
    assert.equal(q.body.provider, 'local');
    assert.equal(q.body.creditsUsed, 0);
    const jobId = q.body.jobId as string;

    // Reused durable provider-jobs row.
    const job = rows('job')[0];
    assert.equal(job.id, jobId);
    assert.equal(job.provider, 'local');
    assert.equal(job.status, PJ_STATUS.pending);
    assert.equal(job.type, 'motion-transfer');
    assert.equal(job.creditsReserved, 0);
    assert.equal(job.keySource, 'local');
    assert.equal(job.params.pj, 1);
    assert.equal(job.params.output.creditsUsed, 0);

    // Another user's worker never sees it.
    const otherWorker = await register(OTHER);
    const none = await claimLocalJob(OTHER, otherWorker, { waitMs: 0, deps: deps() });
    assert.equal((none.body as any).job, null);
    // Can't poll with someone else's worker id.
    assert.equal((await claimLocalJob(OTHER, workerId, { waitMs: 0, deps: deps() })).status, 404);

    const claim = await claimLocalJob(USER, workerId, { waitMs: 0, deps: deps() });
    const payload = (claim.body as any).job;
    assert.equal(payload.jobId, jobId);
    assert.equal(payload.modelId, 'motion-swap');
    assert.deepEqual(payload.input, { prompt: 'a knight', mode: 'replace', video: VIDEO, referenceImage: IMAGE, steps: 6 });
    assert.deepEqual(payload.output, { contentType: 'video/mp4', ext: 'mp4' });
    assert.match(payload.leaseId, /^lease_/);
    assert.equal(rows('job')[0].status, PJ_STATUS.leased);
    const { leaseId } = payload;

    // Already claimed → the next long-poll gets nothing.
    assert.equal(((await claimLocalJob(USER, workerId, { waitMs: 0, deps: deps() })).body as any).job, null);

    // Progress: wrong lease → 409 cancel; right lease → visible to the owner.
    const bad = await localJobProgress(USER, jobId, { workerId, leaseId: 'lease_wrong', progress: 0.3 }, deps());
    assert.equal(bad.status, 409);
    assert.equal(bad.body.cancel, true);
    const ok = await localJobProgress(USER, jobId, { workerId, leaseId, progress: 50, stage: 'sampling' }, deps());
    assert.equal(ok.status, 200);
    const view = await jobStatusForOwner(USER, jobId, { deps: deps() });
    assert.equal((view.body as any).providerJob.progress, 0.5);
    assert.equal((view.body as any).providerJob.stage, 'sampling');
    assert.equal((view.body as any).providerJob.provider, 'local');
    assert.equal((await jobStatusForOwner(OTHER, jobId, { deps: deps() })).status, 404);

    // Upload URL: deterministic per job.
    const up = await localJobUploadUrl(USER, jobId, { workerId, leaseId, contentType: 'video/mp4', size: 12_345_678 }, deps());
    assert.equal(up.status, 200);
    assert.equal(up.body.outputUrl, `${STORAGE_BASE}${localOutputKey(USER, jobId, 'mp4')}`);
    assert.equal((await localJobUploadUrl(USER, jobId, { workerId, leaseId, contentType: 'application/x-sh', size: 10 }, deps())).status, 400);

    // Complete: only this job's uploaded object is accepted.
    const wrongUrl = await completeLocalJob(USER, jobId, { workerId, leaseId, status: 'succeeded', outputUrl: 'https://evil.example/x.mp4' }, deps());
    assert.equal(wrongUrl.status, 400);
    const otherJobUrl = await completeLocalJob(USER, jobId, { workerId, leaseId, status: 'succeeded', outputUrl: `${STORAGE_BASE}local/${USER}-someotherjob.mp4` }, deps());
    assert.equal(otherJobUrl.status, 400);

    const done = await completeLocalJob(USER, jobId, { workerId, leaseId, status: 'succeeded', outputUrl: up.body.outputUrl }, deps());
    assert.equal(done.status, 200, JSON.stringify(done.body));
    assert.ok(done.body.generationId);

    const gens = rows('generation');
    assert.equal(gens.length, 1);
    assert.equal(gens[0].userId, USER);
    assert.equal(gens[0].model, 'motion-swap');
    assert.equal(gens[0].type, 'video');
    assert.equal(gens[0].imageUrl, up.body.outputUrl);
    assert.equal(gens[0].keySource, 'local');
    assert.equal(gens[0].creditsUsed, 0);
    assert.equal(gens[0].isPublic, false);
    const finished = rows('job')[0];
    assert.equal(finished.status, PJ_STATUS.succeeded);
    assert.equal(finished.resultUrl, up.body.outputUrl);
    assert.equal(finished.creditsCharged, 0);
    assert.equal(finished.providerResponseRaw.generationId, done.body.generationId);

    // Retried complete (lost response) is idempotent — still one Generation.
    const again = await completeLocalJob(USER, jobId, { workerId, leaseId, status: 'succeeded', outputUrl: up.body.outputUrl }, deps());
    assert.equal(again.status, 200);
    assert.equal(again.body.alreadyCompleted, true);
    assert.equal(rows('generation').length, 1);
    // Progress after the end tells the worker to stop.
    assert.equal((await localJobProgress(USER, jobId, { workerId, leaseId, progress: 1 }, deps())).body.cancel, true);
});

test('two workers long-polling at once: the job is claimed exactly once', async () => {
    const w1 = await register(USER, { machineId: 'a' });
    const w2 = await register(USER, { machineId: 'b' });
    await queueMotionSwap();
    const [a, b] = await Promise.all([
        claimLocalJob(USER, w1, { waitMs: 0, deps: deps() }),
        claimLocalJob(USER, w2, { waitMs: 0, deps: deps() }),
    ]);
    const got = [(a.body as any).job, (b.body as any).job].filter(Boolean);
    assert.equal(got.length, 1);
    assert.equal(rows('job')[0].attempts, 1);
});

test('long-poll waits, then returns a job queued while waiting', async () => {
    const workerId = await register();
    let queued = false;
    const d = deps({
        sleep: async (ms: number) => {
            clock.now += ms;
            if (!queued) {
                queued = true;
                await queueMotionSwap();
            }
        },
    });
    const r = await claimLocalJob(USER, workerId, { waitMs: 25_000, deps: d });
    assert.ok((r.body as any).job, 'job delivered within the same long-poll');
    const empty = await claimLocalJob(USER, workerId, { waitMs: 5_000, deps: deps() });
    assert.equal((empty.body as any).job, null);
});

test('worker failure is surfaced with the real error; nothing saved, nothing charged', async () => {
    const workerId = await register();
    const jobId = (await queueMotionSwap()).body.jobId as string;
    const { leaseId } = ((await claimLocalJob(USER, workerId, { waitMs: 0, deps: deps() })).body as any).job;
    const r = await completeLocalJob(USER, jobId, { workerId, leaseId, status: 'failed', error: 'CUDA out of memory (WanVideoSampler)', errorCode: 'oom' }, deps());
    assert.equal(r.status, 200);
    const job = rows('job')[0];
    assert.equal(job.status, PJ_STATUS.failed);
    assert.equal(job.errorCode, 'local_oom');
    assert.match(job.error, /CUDA out of memory/);
    assert.equal(rows('generation').length, 0);
});

test('lost worker: re-queued once (old lease void), then failed; polled-provider deps never used', async () => {
    const w1 = await register();
    const jobId = (await queueMotionSwap()).body.jobId as string;
    const first = ((await claimLocalJob(USER, w1, { waitMs: 0, deps: deps() })).body as any).job;

    // Still within the window → untouched.
    clock.now += 60_000;
    assert.equal(await tickProviderJob(jobId, { deps: deps() }), 'leased');

    clock.now += LOCAL_WORKER_LOST_MS;
    const d1 = await drainProviderJobs({ deps: deps() });
    assert.equal(d1.outcomes.requeued, 1);
    assert.equal(rows('job')[0].status, PJ_STATUS.pending);

    // The zombie's late complete is rejected — no double save.
    const zombie = await completeLocalJob(USER, jobId, { workerId: w1, leaseId: first.leaseId, status: 'succeeded', outputUrl: `${STORAGE_BASE}${localOutputKey(USER, jobId, 'mp4')}` }, deps());
    assert.equal(zombie.status, 409);
    assert.equal(rows('generation').length, 0);

    // The desktop comes back (restart) and picks it up again with a new lease.
    await heartbeatWorker(USER, { workerId: w1, comfyuiUp: true }, ld());
    const second = ((await claimLocalJob(USER, w1, { waitMs: 0, deps: deps() })).body as any).job;
    assert.ok(second);
    assert.notEqual(second.leaseId, first.leaseId);
    assert.equal(rows('job')[0].providerResponseRaw.local.claims, 2);

    clock.now += LOCAL_WORKER_LOST_MS + 1_000;
    const d2 = await drainProviderJobs({ deps: deps() });
    assert.equal(d2.outcomes.failed, 1);
    assert.equal(rows('job')[0].errorCode, 'local_worker_lost');
});

test('queued job with no desktop online fails after the unclaimed window', async () => {
    const workerId = await register();
    const jobId = (await queueMotionSwap()).body.jobId as string;
    await heartbeatWorker(USER, { workerId, status: 'offline' }, ld());
    clock.now += LOCAL_UNCLAIMED_MAX_MS - 1_000;
    assert.equal(await tickProviderJob(jobId, { deps: deps() }), 'pending');
    clock.now += 2_000;
    assert.equal(await tickProviderJob(jobId, { deps: deps() }), 'failed');
    const job = rows('job')[0];
    assert.equal(job.errorCode, 'local_worker_offline');
    assert.match(job.error, /Open FlyPic Desktop/);
});

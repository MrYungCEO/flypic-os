/**
 * Durable provider jobs — all providers mocked, no network, no real DB.
 *
 *  - a job running far past the old in-request timeout completes via cron
 *  - two concurrent drains (+ a status poll) finalize exactly once
 *  - a machine dying mid-finalize: another takes over, the zombie can't double-save
 *  - provider failure surfaces the real reason + request id
 *  - generic failure → exactly one recorded resubmit, never a second
 *  - our own wait limit / lost submit never resubmits
 *  - status endpoint is owner-scoped
 *  - recovery: GET-only, saves once, dry run writes nothing
 */
import { clock, fakePrisma, resetDb, rows } from './fake-db';
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
    submitProviderJob,
    tickProviderJob,
    drainProviderJobs,
    providerJobView,
    type ProviderJobDeps,
    type ProviderJobOutput,
} from '../service';
import { LEASE_MS, PJ_STATUS, SUBMIT_STALE_MS, timingFor } from '../config';
import { jobStatusForOwner, listProviderJobsForOwner } from '../status';
import { recoverProviderJob } from '../recover';
import { submitHiggsfieldJob } from '../submit';
import { handoffHiggsfieldTimeout } from '../handoff';
import { HIGGSFIELD, GENJUTSU_MOTION_TRANSFER_ID, runHiggsfield, isHiggsfieldWaitTimeout } from '../../higgsfield';
import type { ProviderAdapter, ProviderPoll } from '../adapters';

const USER = 'user_3CRUheIRqLvGNomQ5ma20ER4PO1';
const OTHER = 'user_other';
const KEY = 'test-id:test-secret'; // fake, never sent anywhere real
const OUT_URL = 'https://cdn.higgsfield.example/out/v.mp4';
const VIDEO = 'https://flypic-media.fly.storage.tigris.dev/motion-transfer/video-1.mp4';
const IMAGE = 'https://flypic-media.fly.storage.tigris.dev/motion-transfer/image-1.png';

const OUTPUT: ProviderJobOutput = {
    prompt: '', model: GENJUTSU_MOTION_TRANSFER_ID, generationType: 'video', isPublic: false, keySource: 'byok',
    creditsUsed: 0, storagePrefix: 'motion-transfer/genjutsu', contentType: 'video/mp4', ext: 'mp4',
};

const realFetch = globalThis.fetch;
const realLog = console.log;
const realWarn = console.warn;
const realError = console.error;

/** Records every provider call; `script(n)` decides the n-th poll's answer. */
function fakeAdapter(script: (pollNo: number, requestId: string) => ProviderPoll | Promise<ProviderPoll>) {
    const calls = { polls: 0, resubmits: 0, pollIds: [] as string[] };
    const adapter: ProviderAdapter = {
        async poll(requestId) {
            calls.polls += 1;
            calls.pollIds.push(requestId);
            return script(calls.polls, requestId);
        },
        async resubmit() {
            calls.resubmits += 1;
            return { requestId: `req-retry-${calls.resubmits}`, statusUrl: null };
        },
    };
    return { adapter, calls };
}

const pending = (status = 'in_progress'): ProviderPoll => ({ state: 'pending', status, raw: { status } });
const done = (): ProviderPoll => ({ state: 'succeeded', status: 'completed', outputUrl: OUT_URL, raw: { status: 'completed' } });

function deps(adapter: ProviderAdapter, extra: Partial<ProviderJobDeps> = {}) {
    const puts: string[] = [];
    const d: Partial<ProviderJobDeps> = {
        prisma: fakePrisma,
        adapters: { higgsfield: adapter, replicate: adapter },
        resolveKey: async (u) => (u === USER || u === OTHER ? KEY : null),
        storage: {
            isConfigured: () => true,
            put: async (key) => { puts.push(key); return { url: `https://flypic-media.fly.storage.tigris.dev/${key}` }; },
        },
        download: async () => new Blob([new Uint8Array([1, 2, 3])], { type: 'video/mp4' }),
        audit: async () => undefined,
        now: () => clock.now,
        log: () => {},
        ...extra,
    };
    return { d, puts };
}

async function newJob(d: Partial<ProviderJobDeps>, requestId = 'req-1', userId = USER) {
    return submitProviderJob(
        {
            userId, provider: 'higgsfield', modelId: GENJUTSU_MOTION_TRANSFER_ID, kind: 'motion-transfer',
            params: { submitModelId: GENJUTSU_MOTION_TRANSFER_ID, input: { video_url: VIDEO, image_url: IMAGE }, label: 'Genjutsu', output: OUTPUT },
        },
        async () => ({ requestId, statusUrl: null, raw: { request_id: requestId, status: 'queued' } }),
        d
    );
}

const job = (id: string) => rows('job').find((j) => j.id === id)!;

beforeEach(() => {
    resetDb();
    rows('user').push({ id: USER, email: 'u@x' }, { id: OTHER, email: 'o@x' });
    console.log = () => {};
    console.warn = () => {};
    console.error = () => {};
});
afterEach(() => {
    globalThis.fetch = realFetch;
    console.log = realLog;
    console.warn = realWarn;
    console.error = realError;
});

test('submit persists the job and returns at once — no polling inside the request', async () => {
    const { adapter, calls } = fakeAdapter(() => pending());
    const { d } = deps(adapter);
    const r = await newJob(d);
    assert.equal(calls.polls, 0, 'submit never polls');
    const j = job(r.jobId);
    assert.equal(j.status, PJ_STATUS.pending);
    assert.equal(j.attempts, 1);
    assert.equal(j.userId, USER);
    assert.equal(j.provider, 'higgsfield');
    assert.equal(j.providerResponseRaw.requestId, 'req-1');
    assert.equal(j.params.submitModelId, GENJUTSU_MOTION_TRANSFER_ID);
    assert.equal(r.maxAgeSec, 45 * 60, 'Genjutsu budget is 45 min');
});

test('real Higgsfield submit: exactly one POST, then 202-style return (mocked fetch)', async () => {
    const calls: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method || 'GET').toUpperCase();
        calls.push(`${method} ${url}`);
        if (url === VIDEO || url === IMAGE) return new Response(null, { status: 200 });
        if (url.startsWith(HIGGSFIELD.baseUrl) && method === 'POST') return Response.json({ request_id: 'hf-1', status: 'queued' });
        throw new Error(`unexpected fetch ${method} ${url}`);
    }) as typeof fetch;
    const { d } = deps(fakeAdapter(() => pending()).adapter);
    const r = await submitHiggsfieldJob({
        userId: USER, modelId: GENJUTSU_MOTION_TRANSFER_ID, key: KEY, kind: 'motion-transfer', label: 'Genjutsu',
        params: { prompt: '', videoUrl: VIDEO, imageUrl: IMAGE, resolution: '720p' }, output: OUTPUT, deps: d,
    });
    assert.equal(calls.filter((c) => c.startsWith('POST')).length, 1);
    assert.equal(calls.filter((c) => c.includes('/requests/')).length, 0, 'no status polling in the request');
    assert.equal(r.requestId, 'hf-1');
    assert.equal(job(r.jobId).status, PJ_STATUS.pending);
    assert.equal(job(r.jobId).params.input.video_url, VIDEO);
});

test('a job running 12 min (old timeout was 4m40s) completes via the cron drain into the feed', async () => {
    const start = clock.now;
    const { adapter, calls } = fakeAdapter(() => (clock.now - start >= 12 * 60_000 ? done() : pending()));
    const { d, puts } = deps(adapter);
    const { jobId } = await newJob(d);
    let outcome = '';
    for (let minute = 1; minute <= 20 && job(jobId).status !== 'succeeded'; minute++) {
        clock.now = start + minute * 60_000;
        const r = await drainProviderJobs({ deps: d });
        outcome = Object.keys(r.outcomes).join(',');
    }
    const j = job(jobId);
    assert.equal(j.status, 'succeeded', outcome);
    assert.equal(calls.resubmits, 0, 'never resubmitted');
    assert.equal(rows('generation').length, 1);
    const g = rows('generation')[0];
    assert.equal(g.userId, USER);
    assert.equal(g.type, 'video');
    assert.equal(g.model, GENJUTSU_MOTION_TRANSFER_ID);
    assert.equal(g.originalUrl, OUT_URL);
    assert.equal(g.imageUrl, j.resultUrl);
    assert.deepEqual(puts, [`motion-transfer/genjutsu/${USER}-${jobId}.mp4`]);
    assert.equal(j.providerResponseRaw.generationId, g.id);
    assert.ok(g.duration >= 12 * 60_000);
});

test('two concurrent cron drains + an owner status poll finalize exactly once', async () => {
    const { adapter, calls } = fakeAdapter(() => done());
    const { d, puts } = deps(adapter);
    const ids = [];
    for (let i = 0; i < 5; i++) ids.push((await newJob(d, `req-${i}`)).jobId);
    clock.now += 60_000;
    const [a, b, s] = await Promise.all([
        drainProviderJobs({ deps: d }),
        drainProviderJobs({ deps: d }),
        jobStatusForOwner(USER, ids[0], { deps: d }),
    ]);
    assert.equal(s.status, 200);
    assert.equal(rows('generation').length, 5, 'one feed entry per job');
    assert.equal(puts.length, 5, 'one upload per job');
    assert.equal(calls.polls, 5, 'each job polled once (lease)');
    for (const id of ids) assert.equal(job(id).status, 'succeeded');
    const succeeded = (a.outcomes.succeeded ?? 0) + (b.outcomes.succeeded ?? 0);
    assert.ok(succeeded <= 5 && succeeded >= 4, `drains finalized ${succeeded}`);
    // Further drains are no-ops.
    await drainProviderJobs({ deps: d });
    assert.equal(rows('generation').length, 5);
});

test('machine restart mid-finalize: another worker takes over after the lease; the zombie cannot double-save', async () => {
    const { adapter } = fakeAdapter(() => done());
    let releaseZombie!: () => void;
    const zombieDownload = new Promise<Blob>((r) => { releaseZombie = () => r(new Blob([new Uint8Array([9])])); });
    const zombie = deps(adapter, { download: () => zombieDownload });
    const { jobId } = await newJob(zombie.d);
    clock.now += 60_000;
    const zombieTick = tickProviderJob(jobId, { deps: zombie.d }); // hangs in download = machine "dies"
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(job(jobId).status, PJ_STATUS.leased);

    const fresh = deps(adapter);
    assert.equal(await tickProviderJob(jobId, { deps: fresh.d }), 'leased', 'live lease is respected');
    clock.now += LEASE_MS + 1_000;
    assert.equal(await tickProviderJob(jobId, { deps: fresh.d }), 'succeeded');
    assert.equal(rows('generation').length, 1);

    releaseZombie(); // the old machine wakes up
    assert.equal(await zombieTick, 'lost_race');
    assert.equal(rows('generation').length, 1, 'still exactly one feed entry');
    assert.equal(job(jobId).status, 'succeeded');
});

test('state survives a restart: a fresh process (new deps) resumes polling the same request id', async () => {
    const { adapter: a1 } = fakeAdapter(() => pending());
    const { d: d1 } = deps(a1);
    const { jobId } = await newJob(d1, 'req-keep');
    clock.now += 60_000;
    await drainProviderJobs({ deps: d1 });
    // "restart": nothing in memory survives except the DB rows
    const { adapter: a2, calls } = fakeAdapter(() => done());
    const { d: d2 } = deps(a2);
    clock.now += 60_000;
    await drainProviderJobs({ deps: d2 });
    assert.deepEqual(calls.pollIds, ['req-keep']);
    assert.equal(job(jobId).status, 'succeeded');
    assert.equal(calls.resubmits, 0);
});

test('provider failure surfaces the real reason + request id (real Higgsfield adapter, mocked GET)', async () => {
    const posts: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if ((init?.method || 'GET').toUpperCase() !== 'GET') { posts.push(url); throw new Error('no POST expected'); }
        if (url.includes('/requests/req-1/status')) return Response.json({ request_id: 'req-1', status: 'failed', error: 'Source video longer than 30s' });
        throw new Error(`unexpected ${url}`);
    }) as typeof fetch;
    const { d } = deps(undefined as any);
    delete (d as any).adapters; // use the real adapters
    const { jobId } = await newJob(d);
    clock.now += 60_000;
    assert.equal(await tickProviderJob(jobId, { deps: d }), 'failed');
    const j = job(jobId);
    assert.equal(j.status, 'failed');
    assert.equal(j.errorCode, 'provider_failed');
    assert.match(j.error, /req-1/);
    assert.match(j.error, /Source video longer than 30s/);
    assert.equal(posts.length, 0, 'a specific failure is never resubmitted');
    const v = providerJobView(j, clock.now);
    assert.equal(v.state, 'failed');
    assert.equal(v.retriedOnce, false);
});

test('generic failure → exactly one recorded resubmit, shown as "retried once"; a second generic failure is final', async () => {
    const generic: ProviderPoll = { state: 'failed', status: 'failed', message: 'Higgsfield couldn\'t generate this (request X).', upstreamError: 'Generation failed', retryable: true, raw: {} };
    const { adapter, calls } = fakeAdapter(() => generic);
    const { d } = deps(adapter);
    const { jobId } = await newJob(d);
    clock.now += 60_000;
    assert.equal(await tickProviderJob(jobId, { deps: d }), 'resubmitted');
    let j = job(jobId);
    assert.equal(j.attempts, 2);
    assert.equal(j.status, PJ_STATUS.pending);
    assert.equal(j.providerResponseRaw.requestId, 'req-retry-1');
    assert.deepEqual(j.providerResponseRaw.retries.map((r: any) => [r.requestId, r.newRequestId]), [['req-1', 'req-retry-1']]);
    assert.equal(providerJobView(j, clock.now).retriedOnce, true);

    clock.now += 60_000;
    assert.equal(await tickProviderJob(jobId, { deps: d }), 'failed');
    j = job(jobId);
    assert.equal(calls.resubmits, 1, 'never a second resubmit');
    assert.equal(j.status, 'failed');
});

test('our own wait limit never resubmits: job past its max age fails with provider_timeout, zero POSTs', async () => {
    const { adapter, calls } = fakeAdapter(() => pending('in_progress'));
    const { d } = deps(adapter);
    const { jobId } = await newJob(d);
    const max = timingFor('higgsfield', GENJUTSU_MOTION_TRANSFER_ID, 'motion-transfer').maxAgeMs;
    clock.now += max + 60_000;
    assert.equal(await tickProviderJob(jobId, { deps: d }), 'timed_out');
    const j = job(jobId);
    assert.equal(j.errorCode, 'provider_timeout');
    assert.match(j.error, /NOT resubmitted/);
    assert.equal(calls.resubmits, 0);
});

test('a submit whose outcome was lost (crash after POST) fails safe and is never resent', async () => {
    const { adapter, calls } = fakeAdapter(() => done());
    const { d } = deps(adapter);
    let jobId = '';
    await assert.rejects(
        submitProviderJob(
            { userId: USER, provider: 'higgsfield', modelId: 'm', kind: 'video', params: { submitModelId: 'm', input: {}, output: OUTPUT } },
            async () => {
                jobId = rows('job')[0].id;
                // simulate the process dying right after the POST: the row stays `submitting`
                rows('job')[0].status = PJ_STATUS.submitting;
                throw Object.assign(new Error('socket hang up'), { simulatedCrash: true });
            },
            d
        )
    );
    // The thrown POST marks it failed; emulate a true crash instead by resetting to submitting.
    job(jobId).status = PJ_STATUS.submitting;
    clock.now += SUBMIT_STALE_MS + 1;
    assert.equal(await tickProviderJob(jobId, { deps: d }), 'submit_lost');
    assert.equal(job(jobId).errorCode, 'submit_unknown');
    assert.equal(calls.polls + calls.resubmits, 0);
});

test('runHiggsfield wait timeout: one POST, typed timeout error, handoff adopts it and cron finishes it', async () => {
    let posts = 0;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method || 'GET').toUpperCase();
        if (url === VIDEO || url === IMAGE) return new Response(null, { status: 200 });
        if (url.startsWith(HIGGSFIELD.baseUrl) && method === 'POST') { posts += 1; return Response.json({ request_id: 'hf-slow', status: 'queued' }); }
        if (url.includes('/requests/hf-slow/status')) return Response.json({ request_id: 'hf-slow', status: 'in_progress' });
        throw new Error(`unexpected ${method} ${url}`);
    }) as typeof fetch;
    let err: unknown;
    try {
        await runHiggsfield(GENJUTSU_MOTION_TRANSFER_ID, { prompt: '', videoUrl: VIDEO, imageUrl: IMAGE, resolution: '720p' }, { key: KEY, maxWaitMs: 30, pollIntervalMs: 5 });
    } catch (e) { err = e; }
    assert.ok(isHiggsfieldWaitTimeout(err), String(err));
    assert.equal(posts, 1, 'timing out on our side is never resubmitted');

    const { adapter } = fakeAdapter(() => done());
    const { d } = deps(adapter);
    const handed = await handoffHiggsfieldTimeout(err, { userId: USER, modelId: GENJUTSU_MOTION_TRANSFER_ID, kind: 'motion-transfer', output: OUTPUT, deps: d });
    assert.ok(handed);
    assert.match(handed!.message, /did NOT resubmit/);
    assert.equal(job(handed!.jobId).providerResponseRaw.requestId, 'hf-slow');
    await drainProviderJobs({ deps: d });
    assert.equal(job(handed!.jobId).status, 'succeeded');
    assert.equal(posts, 1);
});

test('status endpoint: 401 anonymous, 404 for another user, owner sees the safe view (no inputs leaked)', async () => {
    const { adapter } = fakeAdapter(() => pending());
    const { d } = deps(adapter);
    const { jobId } = await newJob(d);
    assert.equal((await jobStatusForOwner(null, jobId, { deps: d })).status, 401);
    const other = await jobStatusForOwner(OTHER, jobId, { deps: d });
    assert.equal(other.status, 404);
    assert.deepEqual(other.body, { error: 'Not found' });
    assert.equal((await jobStatusForOwner(USER, 'nope', { deps: d })).status, 404);

    clock.now += 30_000;
    const mine = await jobStatusForOwner(USER, jobId, { deps: d });
    assert.equal(mine.status, 200);
    const v = mine.body.providerJob as any;
    assert.equal(v.state, 'processing');
    assert.equal(v.requestId, 'req-1');
    assert.equal(v.typicalSec, 8 * 60);
    assert.equal(v.elapsedSec, 30);
    assert.equal(v.label, 'Genjutsu');
    const json = JSON.stringify(mine.body);
    assert.ok(!json.includes(VIDEO) && !json.includes('params') && !json.includes(KEY), 'no inputs / key in the response');

    const list = await listProviderJobsForOwner(USER, { deps: d });
    assert.equal((list.body.jobs as any[]).length, 1);
    assert.equal(((await listProviderJobsForOwner(OTHER, { deps: d })).body.jobs as any[]).length, 0);
    assert.equal((await listProviderJobsForOwner(null, { deps: d })).status, 401);
});

test('recovery: GET-only with the user key, saves into the feed once, dry run writes nothing, POST is blocked', async () => {
    const seen: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method || 'GET').toUpperCase();
        seen.push(`${method} ${url}`);
        if (url === `${HIGGSFIELD.baseUrl}/requests/75d2601b-93ee-4b06-aff7-5c4c660edc4b/status`) {
            assert.equal((init?.headers as any)?.Authorization, `Key ${KEY}`, "uses the user's BYOK key");
            return Response.json({ request_id: '75d2601b-93ee-4b06-aff7-5c4c660edc4b', status: 'completed', video: { url: OUT_URL } });
        }
        throw new Error(`unexpected ${method} ${url}`);
    }) as typeof fetch;
    const { d, puts } = deps(undefined as any);
    delete (d as any).adapters;
    const base = { provider: 'higgsfield' as const, requestId: '75d2601b-93ee-4b06-aff7-5c4c660edc4b', userId: USER, modelId: GENJUTSU_MOTION_TRANSFER_ID, kind: 'motion-transfer' as const };

    const dry = await recoverProviderJob({ ...base, dryRun: true }, d);
    assert.equal(dry.outcome, 'would_save');
    assert.equal(rows('job').length + rows('generation').length, 0, 'dry run writes nothing');

    const r = await recoverProviderJob(base, d);
    assert.equal(r.outcome, 'saved');
    assert.equal(rows('generation').length, 1);
    assert.equal(rows('generation')[0].userId, USER);
    assert.equal(rows('generation')[0].model, GENJUTSU_MOTION_TRANSFER_ID);
    assert.equal(puts.length, 1);
    assert.ok(seen.every((s) => s.startsWith('GET ')), seen.join('\n'));

    const again = await recoverProviderJob(base, d);
    assert.equal(again.outcome, 'already_saved');
    assert.equal(rows('generation').length, 1, 're-running never saves twice');

    // The guard: a POST to a provider host inside recovery is refused.
    const { withGetOnlyProviderFetch } = await import('../recover');
    await assert.rejects(
        withGetOnlyProviderFetch(() => fetch(`${HIGGSFIELD.baseUrl}/x`, { method: 'POST' })),
        /GET-only/
    );

    // Wrong user / no key → error, no writes.
    const before = rows('job').length;
    assert.equal((await recoverProviderJob({ ...base, requestId: 'other', userId: 'user_nokey' }, d)).outcome, 'error');
    assert.equal(rows('job').length, before);
});

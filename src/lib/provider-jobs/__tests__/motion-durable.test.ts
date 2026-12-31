/**
 * Every MOTION_MODELS entry goes through a durable submit adapter: ONE
 * provider POST, a persisted provider_pending Job row, return at once — no
 * model waits for its result inside /api/motion-transfer. Providers mocked,
 * in-memory DB, no network.
 */
import { fakePrisma, resetDb, rows, clock } from './fake-db';
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MOTION_MODELS, motionHiggsfieldParams, type MotionModel } from '../../motion-models';
import { MOTION_SUBMIT_ADAPTERS, submitMotionJob } from '../motion';
import { PJ_STATUS, timingFor } from '../config';
import type { ProviderJobDeps } from '../service';
import { HIGGSFIELD, clearHiggsfieldDiscoveryCache } from '../../higgsfield';

const USER = 'user_motion';
const KEY = 'test-id:test-secret'; // fake, never sent anywhere real
const VIDEO = 'https://flypic-media.fly.storage.tigris.dev/motion-transfer/video-1.mp4';
const IMAGE = 'https://flypic-media.fly.storage.tigris.dev/motion-transfer/image-1.png';
const IMAGE2 = 'https://flypic-media.fly.storage.tigris.dev/motion-transfer/image-2.png';

const realFetch = globalThis.fetch;
const quiet = { log: console.log, warn: console.warn, error: console.error };

const deps: Partial<ProviderJobDeps> = {
    prisma: fakePrisma,
    adapters: {
        higgsfield: { poll: async () => assert.fail('submit must not poll'), resubmit: async () => assert.fail('no resubmit') },
        replicate: { poll: async () => assert.fail('submit must not poll'), resubmit: async () => assert.fail('no resubmit') },
    },
    resolveKey: async () => KEY,
    audit: async () => undefined,
    now: () => clock.now,
    log: () => {},
};

/** Mocks the provider HTTP APIs; records every call. */
function mockProviders() {
    const calls: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method || 'GET').toUpperCase();
        calls.push(`${method} ${url}`);
        if (url === VIDEO || url === IMAGE || url === IMAGE2) return new Response(null, { status: 200, headers: { 'content-type': url === VIDEO ? 'video/mp4' : 'image/png' } });
        if (url.startsWith(HIGGSFIELD.baseUrl) && method === 'POST') return Response.json({ request_id: `hf-${calls.length}`, status: 'queued' });
        if (url.startsWith(HIGGSFIELD.baseUrl) && /\/requests\//.test(url)) assert.fail(`status poll inside submit: ${url}`);
        if (url.startsWith(HIGGSFIELD.baseUrl)) return Response.json({ items: [], models: [] }); // model discovery
        throw new Error(`unexpected fetch ${method} ${url}`);
    }) as typeof fetch;
    return calls;
}

beforeEach(() => {
    resetDb();
    clearHiggsfieldDiscoveryCache();
    rows('user').push({ id: USER, email: 'm@x' });
    console.log = () => {};
    console.warn = () => {};
    console.error = () => {};
});
afterEach(() => {
    globalThis.fetch = realFetch;
    Object.assign(console, quiet);
});

test('every motion provider has a durable submit adapter', () => {
    for (const m of MOTION_MODELS) {
        assert.ok(MOTION_SUBMIT_ADAPTERS[m.provider], `${m.key}: no durable adapter for provider ${m.provider}`);
    }
    assert.equal(MOTION_MODELS.length, 9);
});

for (const model of MOTION_MODELS) {
    test(`${model.key} (${model.provider}) → ${MOTION_SUBMIT_ADAPTERS[model.provider]}: one POST, job row, no wait`, async () => {
        const calls = mockProviders();
        const replicateCalls: Array<{ owner: string; name: string; input: Record<string, any> }> = [];
        const images = Array.from({ length: Math.min(2, model.images.max) }, (_, i) => (i === 0 ? IMAGE : IMAGE2));
        const resolution = model.resolutions.length ? model.defaultResolution : null;
        const accepted = await submitMotionJob(
            model,
            { userId: USER, key: KEY, prompt: '', videoUrl: VIDEO, imageUrls: images, resolution, sourceSec: 6, duration: 6 },
            {
                deps,
                createPrediction: (async (owner: string, name: string, input: Record<string, any>) => {
                    replicateCalls.push({ owner, name, input });
                    return { id: 'pred-1', status: 'starting' } as any;
                }) as any,
            }
        );

        const jobs = rows('job');
        assert.equal(jobs.length, 1);
        const j = jobs[0];
        assert.equal(j.id, accepted.jobId);
        assert.equal(j.status, PJ_STATUS.pending, 'accepted by the provider, finished later by the cron drain');
        assert.equal(j.type, 'motion-transfer');
        assert.equal(j.provider, model.provider);
        assert.equal(j.modelId, model.modelId);
        assert.equal(j.userId, USER);
        assert.equal(j.attempts, 1);
        assert.equal(j.params.label, model.label);
        assert.equal(j.params.output.model, model.modelId);
        assert.equal(rows('generation').length, 0, 'the feed row is written by the drain, not the request');
        assert.equal(accepted.maxAgeSec, timingFor(model.provider, model.modelId, 'motion-transfer').maxAgeMs / 1000);

        if (model.provider === 'higgsfield') {
            const posts = calls.filter((c) => c.startsWith('POST'));
            assert.equal(posts.length, 1, `exactly one provider POST: ${posts.join(', ')}`);
            assert.ok(posts[0].startsWith(`POST ${HIGGSFIELD.baseUrl}`));
            assert.equal(replicateCalls.length, 0);
            assert.equal(accepted.requestId, j.providerResponseRaw.requestId);
            // The submitted body is what MOTION_MODELS asks for.
            const p = motionHiggsfieldParams(model, { prompt: '', videoUrl: VIDEO, imageUrls: images, resolution, sourceSec: 6 });
            assert.ok(JSON.stringify(j.params.input).includes(VIDEO), 'driving video sent');
            assert.ok(JSON.stringify(j.params.input).includes(IMAGE), 'character image sent');
            if (images.length > 1) assert.ok(JSON.stringify(j.params.input).includes(IMAGE2), 'reference image sent');
            if (model.prompt === 'required') assert.ok(p.prompt && JSON.stringify(j.params.input).includes(p.prompt.slice(0, 20)), 'default prompt sent');
        } else {
            assert.equal(replicateCalls.length, 1);
            assert.equal(`${replicateCalls[0].owner}/${replicateCalls[0].name}`, model.modelId);
            assert.deepEqual(replicateCalls[0].input, { image: IMAGE, video: VIDEO, mode: 'std' }); // no duration field in the schema — output follows the video
            assert.equal(calls.filter((c) => c.startsWith('POST')).length, 0);
            assert.equal(accepted.requestId, 'pred-1');
        }
    });
}

test('/api/motion-transfer POST routes every model through submitMotionJob and never waits', () => {
    const src = readFileSync(join(__dirname, '../../../app/api/motion-transfer/route.ts'), 'utf8');
    const post = src.slice(0, src.indexOf('export async function GET'));
    const higgsfieldBranch = src.slice(src.indexOf('async function higgsfieldMotionTransfer'));
    assert.match(post, /submitMotionJob\(motionModel,/, 'Replicate branch submits a durable job');
    assert.match(higgsfieldBranch, /submitMotionJob\(model,/, 'Higgsfield branch submits a durable job');
    for (const waiter of ['runHiggsfield', 'waitForPrediction', 'maxWaitMs', 'createPrediction(']) {
        assert.ok(!src.includes(waiter), `route must not wait in the request (${waiter})`);
    }
    // Only two providers exist, and the POST dispatches both.
    const providers = new Set(MOTION_MODELS.map((m: MotionModel) => m.provider));
    assert.deepEqual([...providers].sort(), ['higgsfield', 'replicate']);
    assert.match(post, /motionModel\.provider === 'higgsfield'/);
});

/**
 * Local-provider worker ↔ cloud protocol — tested against a MOCK cloud and a
 * MOCK ComfyUI (real HTTP/WebSocket servers on 127.0.0.1; nothing external is
 * contacted, nothing is downloaded, nothing is rendered).
 *
 *   npx tsx src/lib/local-provider/__tests__/worker.test.ts
 *
 * Part 1 drives the worker with a fake runtime to pin down the protocol;
 * part 2 runs one Motion Swap job through the REAL runtime (registry check,
 * input ingest, graph build, local job manager, disk storage) against the mock
 * ComfyUI, end to end.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Part 2 points the real local-model stack at temp dirs + the mock ComfyUI (set before it loads).
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'flypic-provider-test-'));
process.env.FLYPIC_USER_DATA = TMP;
process.env.FLYPIC_LOCAL_OUTPUT_DIR = path.join(TMP, 'out');
process.env.FLYPIC_LOCAL_STORAGE = 'disk';
process.env.FLYPIC_LOCAL_MODELS = 'on';

import { CloudClient } from '../cloud-client';
import { LOCAL_PROVIDER_PROTOCOL_VERSION, type CloudModelAdvert, type LocalModelAdvert } from '../protocol';
import { LocalProviderWorker, RuntimeRunError, type LocalRuntime, type RuntimeProgress, type RuntimeStatus } from '../worker';
import { startMockCloud, startMockComfy, MOCK_USER_ID, TOKEN, type MockCloud, type MockJob } from './mock-servers';
import { getLocalModel } from '../../local-models/registry';
import { MOTION_SWAP_FILES } from '../../local-models/motion-swap/spec';
import { MOTION_SWAP_REQUIRED_NODES, MS_NODE } from '../../local-models/motion-swap/graph';
import { isValidCloudToken, normalizeCloudUrl } from '../service';

const checks: [string, () => Promise<void>][] = [];
const check = (name: string, fn: () => Promise<void>) => checks.push([name, fn]);
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
/** The mock storage is plain http on loopback; foreign plain-http hosts stay refused. */
const TEST_MEDIA_POLICY = (u: URL) => u.protocol === 'https:' || u.hostname === '127.0.0.1';
const FAST = { heartbeatMs: 40, pollWaitSec: 0, comfyDownRetryMs: 30, backoffMinMs: 20, backoffMaxMs: 100, progressMinIntervalMs: 0 };

// ── Fake runtime (part 1) ───────────────────────────────────────────────────

const ADVERT: LocalModelAdvert = {
    modelId: 'local/motion-swap', key: 'motion-swap', name: 'Motion Swap', description: 'x', type: 'video', available: true, missing: [], inputSchema: { local: true },
};

interface FakeRuntime extends LocalRuntime {
    status_: RuntimeStatus;
    ingested: { size: number; text: string; filename: string; mime: string }[];
    runs: { request: Record<string, unknown>; signal: AbortSignal }[];
    setupCalls: string[];
    /** What run() does. `hang` keeps sampling (progress every 10 ms) until aborted. */
    behaviour: 'ok' | 'fail' | 'hang';
    contentType: string;
}

function fakeRuntime(): FakeRuntime {
    let n = 0;
    const rt: FakeRuntime = {
        status_: { reachable: true, gpu: { name: 'Fake GPU', vramTotal: 24e9, vramFree: 20e9 }, models: [ADVERT] },
        ingested: [],
        runs: [],
        setupCalls: [],
        behaviour: 'ok',
        contentType: 'video/mp4',
        async status() { return JSON.parse(JSON.stringify(rt.status_)); },
        getModel(id) {
            const m = getLocalModel(id);
            return m && !m.hidden ? m : undefined;
        },
        async ingest(data, filename, mime) {
            rt.ingested.push({ size: data.byteLength, text: Buffer.from(data).toString('utf8'), filename, mime });
            const ext = mime.startsWith('video/') ? 'mp4' : 'png';
            return { name: `flypic_fake${String(++n).padStart(6, '0')}.${ext}`, kind: mime.startsWith('video/') ? 'video' : 'image', duration: mime.startsWith('video/') ? 10 : undefined };
        },
        async run(_model, request, opts) {
            rt.runs.push({ request: request as Record<string, unknown>, signal: opts.signal });
            const steps: RuntimeProgress[] = [
                { phase: 'queued', progress: 0, stage: 'Queued on local GPU' },
                { phase: 'running', progress: 0.3, stage: 'Generating · step 1/6', step: { value: 1, max: 6 } },
                { phase: 'running', progress: 0.8, stage: 'Generating · step 6/6', step: { value: 6, max: 6 } },
            ];
            for (const p of steps) { opts.onProgress(p); await sleep(5); }
            if (rt.behaviour === 'fail') throw new RuntimeRunError('MiniMaxH3ReferenceToVideo: CUDA out of memory', 'generation_failed');
            if (rt.behaviour === 'hang') {
                for (let i = 1; !opts.signal.aborted; i++) {
                    opts.onProgress({ phase: 'running', progress: 0.8, stage: `Decoding · tick ${i}` });
                    await sleep(10);
                }
                throw new RuntimeRunError('Generation was cancelled', 'cancelled');
            }
            return { data: new Uint8Array(Buffer.from('RENDERED-VIDEO')), contentType: rt.contentType, ext: 'mp4', width: 736, height: 1280, frames: 124, fps: 24, seed: 7, renderMs: 1234 };
        },
        async ensureSetup(modelId) { rt.setupCalls.push(modelId); },
    };
    return rt;
}

async function harness(opts: { runtime?: FakeRuntime; token?: string } = {}) {
    const cloud = await startMockCloud();
    const storage = await startMockCloud(); // a separate origin: media + presigned PUTs
    cloud.uploadBase = storage.url;
    cloud.longPollMaxMs = 200;
    const runtime = opts.runtime ?? fakeRuntime();
    const worker = new LocalProviderWorker({
        cloud: new CloudClient({ baseUrl: cloud.url, token: opts.token ?? TOKEN, timeoutMs: 5_000 }),
        runtime,
        machineId: 'machine-123',
        machineName: 'test-box',
        appVersion: '9.9.9',
        platform: 'linux',
        arch: 'x64',
        allowMediaUrl: TEST_MEDIA_POLICY,
        timing: FAST,
    });
    const done = async () => { await worker.stop(); await cloud.close(); await storage.close(); };
    return { cloud, storage, runtime, worker, done };
}

/** What the cloud's routeLocalGeneration queues: media as plain URL strings, bare model id. */
const motionJob = (cloud: MockCloud, storage: MockCloud, id = 'job-1', input: Record<string, unknown> = {}): MockJob => cloud.enqueue({
    id,
    modelId: 'motion-swap',
    input: {
        video: `${storage.url}/media/driving.mp4`,
        referenceImage: `${storage.url}/media/hero.png`,
        referenceImages: [`${storage.url}/media/hero.png`],
        prompt: 'a knight',
        subject: 'person',
        seed: 7,
        ...input,
    },
});
const terminal = (j: MockJob) => j.status === 'succeeded' || j.status === 'failed';

// ── Part 1: protocol ────────────────────────────────────────────────────────

check('register: bearer token, machine + comfyuiUp + GPU, runnable models under the bare cloud key', async () => {
    const rt = fakeRuntime();
    rt.status_.models = [ADVERT, { ...ADVERT, modelId: 'local/krea2-turbo', key: 'krea2-turbo', type: 'image', available: false, missing: ['krea2_turbo_fp8.safetensors'] }];
    const h = await harness({ runtime: rt });
    try {
        h.worker.start();
        await h.cloud.waitFor(() => h.cloud.registers.length === 1);
        const r = h.cloud.registers[0] as Record<string, unknown>;
        assert.equal(r.protocol, LOCAL_PROVIDER_PROTOCOL_VERSION);
        assert.equal(r.machineId, 'machine-123');
        assert.equal(r.name, 'test-box');
        assert.deepEqual([r.platform, r.appVersion], ['linux', '9.9.9']);
        assert.equal(r.status, 'online');
        assert.equal(r.comfyuiUp, true);
        assert.equal((r.gpu as { name: string }).name, 'Fake GPU');
        assert.deepEqual(r.models as CloudModelAdvert[], [{ modelId: 'motion-swap', name: 'Motion Swap', type: 'video', description: 'x', inputSchema: { local: true } }]);
        assert.deepEqual(h.cloud.rows.get('w1')!.models.map(m => m.modelId), ['motion-swap']);
        const reg = h.cloud.requests.find(x => x.path === '/api/providers/local/register')!;
        assert.equal(reg.auth, `Bearer ${TOKEN}`);
        await h.cloud.waitFor(() => h.cloud.heartbeats.length >= 2);
        assert.equal(h.cloud.heartbeats[0].workerId, 'w1');
        assert.equal(h.cloud.heartbeats[0].comfyuiUp, true);
        assert.ok(h.cloud.polls.some(p => p.query.workerId === 'w1' && p.query.waitMs === '0'), JSON.stringify(h.cloud.polls.slice(0, 2)));
        assert.equal(h.worker.snapshot().state, 'online');
    } finally { await h.done(); }
});

check('job: claimed with lease, inputs fetched once (no token to storage), progress, upload-url + PUT, succeeded', async () => {
    const h = await harness();
    try {
        const job = motionJob(h.cloud, h.storage);
        h.worker.start();
        await h.cloud.waitFor(() => terminal(job));
        assert.equal(job.status, 'succeeded', `${job.errorCode} ${job.error}`);
        const c = h.cloud.completions[0];
        assert.deepEqual(c.body, { workerId: 'w1', leaseId: job.leaseId, status: 'succeeded', outputUrl: `${h.storage.url}/public/local/${MOCK_USER_ID}-job-1.mp4` });
        assert.equal(c.status, 200);
        assert.equal(job.resultUrl, c.body.outputUrl);
        // The output bytes reached the presigned URL (exact size requested).
        assert.equal(h.storage.uploads.get(`local/${MOCK_USER_ID}-job-1.mp4`)?.toString(), 'RENDERED-VIDEO');
        assert.deepEqual(h.cloud.uploadUrls.map(u => [u.body.leaseId, u.body.contentType, u.body.size]), [[job.leaseId, 'video/mp4', 'RENDERED-VIDEO'.length]]);
        // referenceImage + referenceImages[0] are the same URL → downloaded + ingested once.
        assert.deepEqual(h.runtime.ingested.map(i => i.text).sort(), ['MEDIA:driving.mp4', 'MEDIA:hero.png']);
        const req = (h.runtime as FakeRuntime).runs[0].request;
        assert.match((req.video as { name: string }).name, /^flypic_fake\d+\.mp4$/);
        const refs = req.referenceImages as { name: string }[];
        assert.equal(refs.length, 1);
        assert.match(refs[0].name, /^flypic_fake\d+\.png$/);
        assert.equal(req.prompt, 'a knight');
        assert.equal(req.subject, 'person');
        assert.equal(req.durationSeconds, 5); // default filled in by the model's normalize()
        // The bearer token never went to the storage origin.
        assert.ok(h.storage.requests.length >= 3);
        assert.ok(h.storage.requests.every(r => r.auth === undefined));
        // Progress: every post leased + accepted, monotonic 0..1, stages in order.
        assert.ok(h.cloud.progress.every(p => p.status === 200 && p.body.leaseId === job.leaseId && p.body.workerId === 'w1'));
        const stages = h.cloud.progress.map(p => p.body.stage);
        for (const st of ['Received by your computer', 'Getting your files', 'Queued on local GPU', 'Generating · step 6/6', 'Sending the result to FlyPic']) assert.ok(stages.includes(st), `stage ${st}`);
        const values = h.cloud.progress.map(p => p.body.progress as number);
        assert.ok(values.every((v, i) => v <= 1 && (i === 0 || v >= values[i - 1])), 'progress is monotonic 0..1');
        assert.ok(h.cloud.progress.some(p => p.body.message === 'step 6/6'));
        assert.equal(h.worker.snapshot().completed, 1);
    } finally { await h.done(); }
});

check('job: invalid input → failed(invalid_input) with the real reason, nothing rendered', async () => {
    const h = await harness();
    try {
        const job = motionJob(h.cloud, h.storage, 'job-bad', { referenceImage: undefined, referenceImages: undefined });
        h.worker.start();
        await h.cloud.waitFor(() => terminal(job));
        const b = h.cloud.completions[0].body;
        assert.deepEqual([b.status, b.errorCode, b.leaseId], ['failed', 'invalid_input', job.leaseId]);
        assert.match(String(b.error), /At least one reference image is required/);
        assert.equal(job.errorCode, 'local_invalid_input');
        assert.match(String(job.error), /^FlyPic Desktop could not finish this job: .*reference image/);
        assert.equal(h.runtime.runs.length, 0);
    } finally { await h.done(); }
});

check('job: advertised model the runtime can’t load → failed(unsupported_model)', async () => {
    const rt = fakeRuntime();
    rt.status_.models = [ADVERT, { ...ADVERT, modelId: 'local/teleport-v9', key: 'teleport-v9', name: 'Teleport' }];
    const h = await harness({ runtime: rt });
    try {
        const job = h.cloud.enqueue({ id: 'job-x', modelId: 'teleport-v9', input: {} });
        h.worker.start();
        await h.cloud.waitFor(() => terminal(job));
        assert.equal(h.cloud.completions[0].body.errorCode, 'unsupported_model');
        assert.equal(job.errorCode, 'local_unsupported_model');
    } finally { await h.done(); }
});

check('model not installed → not advertised, so the cloud never routes its job here', async () => {
    const rt = fakeRuntime();
    rt.status_.models = [{ ...ADVERT, available: false, missing: [MOTION_SWAP_FILES.unet] }];
    const h = await harness({ runtime: rt });
    try {
        const job = motionJob(h.cloud, h.storage);
        h.worker.start();
        await h.cloud.waitFor(() => h.cloud.polls.length >= 3);
        assert.deepEqual(h.cloud.registers[0].models, []);
        assert.equal(job.status, 'provider_pending');
        assert.equal(rt.runs.length, 0);
        // Installed later → the next heartbeat re-advertises it and the job is claimed.
        rt.status_.models = [ADVERT];
        await h.cloud.waitFor(() => terminal(job));
        assert.equal(job.status, 'succeeded');
    } finally { await h.done(); }
});

check('job: ComfyUI error is reported verbatim as failed(generation_failed)', async () => {
    const rt = fakeRuntime();
    rt.behaviour = 'fail';
    const h = await harness({ runtime: rt });
    try {
        const job = motionJob(h.cloud, h.storage);
        h.worker.start();
        await h.cloud.waitFor(() => terminal(job));
        const b = h.cloud.completions[0].body;
        assert.deepEqual([b.status, b.errorCode, b.error], ['failed', 'generation_failed', 'MiniMaxH3ReferenceToVideo: CUDA out of memory']);
        assert.equal(job.errorCode, 'local_generation_failed');
        assert.equal(h.worker.snapshot().failed, 1);
    } finally { await h.done(); }
});

check('job: cancelled in the cloud → next progress 409 lease_lost → render aborted, result dropped', async () => {
    const rt = fakeRuntime();
    rt.behaviour = 'hang';
    const h = await harness({ runtime: rt });
    try {
        const job = motionJob(h.cloud, h.storage);
        h.worker.start();
        await h.cloud.waitFor(() => rt.runs.length === 1);
        await h.cloud.waitFor(() => h.cloud.heartbeats.some(hb => hb.status === 'busy'));
        h.cloud.cancel(job.id);
        await h.cloud.waitFor(() => rt.runs[0].signal.aborted);
        await h.cloud.waitFor(() => h.worker.snapshot().state === 'online' && !h.worker.snapshot().currentJob);
        assert.ok(h.cloud.progress.some(p => p.status === 409), 'the worker learned via a 409');
        assert.deepEqual(h.cloud.completions.filter(c => c.status === 200), [], 'nothing completed after the cancel');
        assert.equal(job.errorCode, 'cancelled');
        assert.equal(h.storage.uploads.size, 0);
    } finally { await h.done(); }
});

check('upload-url rejects the output (unsupported content type) → failed(upload_failed)', async () => {
    const rt = fakeRuntime();
    rt.contentType = 'application/octet-stream';
    const h = await harness({ runtime: rt });
    try {
        const job = motionJob(h.cloud, h.storage);
        h.worker.start();
        await h.cloud.waitFor(() => terminal(job));
        assert.equal(h.cloud.uploadUrls[0].status, 400);
        assert.equal(h.cloud.completions[0].body.errorCode, 'upload_failed');
        assert.match(String(h.cloud.completions[0].body.error), /Unsupported contentType/);
    } finally { await h.done(); }
});

check('storage down (upload-url 503) → failed(upload_failed)', async () => {
    const h = await harness();
    try {
        h.cloud.overrides.uploadUrl = () => [503, { error: 'Storage is not configured on this server.', code: 'storage_unavailable' }];
        const job = motionJob(h.cloud, h.storage);
        h.worker.start();
        await h.cloud.waitFor(() => terminal(job));
        assert.equal(job.errorCode, 'local_upload_failed');
    } finally { await h.done(); }
});

check('ComfyUI down → "unavailable", no models advertised, no job polling; recovers', async () => {
    const rt = fakeRuntime();
    rt.status_ = { reachable: false, error: 'connect ECONNREFUSED 127.0.0.1:8188', models: [ADVERT] };
    const h = await harness({ runtime: rt });
    try {
        h.worker.start();
        await h.cloud.waitFor(() => h.cloud.heartbeats.length >= 2);
        const r = h.cloud.registers[0];
        assert.deepEqual([r.status, r.comfyuiUp, r.models], ['unavailable', false, []]);
        assert.equal(h.cloud.rows.get('w1')!.status, 'unavailable');
        assert.equal(h.cloud.heartbeats.at(-1)!.status, 'unavailable');
        assert.equal(h.cloud.polls.length, 0);
        assert.equal(h.worker.snapshot().state, 'unavailable');
        // ComfyUI comes back → online again and polling resumes.
        rt.status_ = { reachable: true, models: [ADVERT] };
        await h.cloud.waitFor(() => h.cloud.polls.length > 0);
        await h.cloud.waitFor(() => h.cloud.rows.get('w1')!.status === 'online');
    } finally { await h.done(); }
});

check('heartbeat 404 (cloud forgot the worker) → registers again (same machineId → same workerId)', async () => {
    const h = await harness();
    try {
        h.cloud.overrides.heartbeat = (n) => (n === 1 ? [404, { error: 'Unknown worker — register again.', code: 'worker_unknown' }] : undefined);
        h.worker.start();
        await h.cloud.waitFor(() => h.cloud.registers.length >= 2);
        await h.cloud.waitFor(() => h.cloud.heartbeats.length >= 3);
        assert.equal(h.worker.snapshot().workerId, 'w1');
    } finally { await h.done(); }
});

check('rejected token (401) → worker stops as "unauthorized", no retry storm', async () => {
    const h = await harness({ token: 'fp_live_wrong_token_xxxxxxxxxxxx' });
    try {
        h.worker.start();
        await h.cloud.waitFor(() => h.worker.snapshot().state === 'unauthorized');
        await sleep(150);
        assert.equal(h.cloud.requests.length, 1);
        assert.equal(h.worker.running, false);
    } finally { await h.done(); }
});

check('cloud 5xx → backoff and retry, then registers', async () => {
    const h = await harness();
    try {
        h.cloud.overrides.register = (n) => (n < 3 ? [503, { error: 'deploying' }] : undefined);
        h.worker.start();
        await h.cloud.waitFor(() => h.worker.snapshot().workerId === 'w1');
        assert.equal(h.cloud.registers.length, 3);
    } finally { await h.done(); }
});

check('stop (app closing) mid-job → failed(worker_shutdown), then heartbeat "offline" deregisters', async () => {
    const rt = fakeRuntime();
    rt.behaviour = 'hang';
    const h = await harness({ runtime: rt });
    try {
        const job = motionJob(h.cloud, h.storage);
        h.worker.start();
        await h.cloud.waitFor(() => rt.runs.length === 1);
        await h.worker.stop('shutdown');
        assert.equal(h.cloud.completions[0].body.errorCode, 'worker_shutdown');
        assert.equal(job.errorCode, 'local_worker_shutdown');
        const paths = h.cloud.requests.map(r => r.path);
        const offline = h.cloud.requests.findLastIndex(r => r.path === '/api/providers/local/heartbeat' && (r.body as { status?: string }).status === 'offline');
        assert.ok(offline > paths.lastIndexOf('/api/providers/local/jobs/job-1/complete'), 'deregister after the job result');
        assert.deepEqual(h.cloud.requests[offline].body, { workerId: 'w1', status: 'offline', comfyuiUp: false });
        assert.equal(h.cloud.rows.get('w1')!.status, 'offline');
        assert.ok(!paths.includes('/api/providers/local/deregister'));
        assert.equal(h.worker.snapshot().state, 'stopped');
    } finally { await h.done(); }
});

check('inputs: plain-http media on a foreign origin is refused (https only)', async () => {
    const h = await harness();
    try {
        const job = h.cloud.enqueue({ id: 'job-http', modelId: 'motion-swap', input: { video: 'http://198.51.100.7/x.mp4', referenceImage: 'http://198.51.100.7/y.png' } });
        h.worker.start();
        await h.cloud.waitFor(() => terminal(job));
        const b = h.cloud.completions[0].body;
        assert.equal(b.errorCode, 'input_download_failed');
        assert.match(String(b.error), /https/);
    } finally { await h.done(); }
});

check('service helpers: token + cloud URL validation', async () => {
    assert.ok(isValidCloudToken(TOKEN));
    assert.ok(!isValidCloudToken('sk-abc'));
    assert.ok(!isValidCloudToken('fp_live_short'));
    assert.equal(normalizeCloudUrl('https://flypic.ai/some/path'), 'https://flypic.ai');
    assert.equal(normalizeCloudUrl('http://localhost:3000'), 'http://localhost:3000');
    assert.equal(normalizeCloudUrl('http://evil.example.com'), null);
    assert.equal(normalizeCloudUrl('javascript:alert(1)'), null);
});

// ── Part 2: real runtime + mock ComfyUI ─────────────────────────────────────

check('end to end: Motion Swap job through the real runtime on a mock ComfyUI', async () => {
    const comfy = await startMockComfy({ nodes: [...MOTION_SWAP_REQUIRED_NODES], files: Object.values(MOTION_SWAP_FILES), samplerNode: MS_NODE.generate, outputNode: MS_NODE.output });
    process.env.COMFYUI_URL = comfy.url;
    const { comfyRuntime } = await import('../runtime');
    const runtime = comfyRuntime();
    const cloud = await startMockCloud();
    const storage = await startMockCloud();
    cloud.uploadBase = storage.url;
    cloud.longPollMaxMs = 200;
    const worker = new LocalProviderWorker({
        cloud: new CloudClient({ baseUrl: cloud.url, token: TOKEN }),
        runtime,
        machineId: 'm-e2e',
        machineName: 'e2e',
        appVersion: '1.0.0',
        allowMediaUrl: TEST_MEDIA_POLICY,
        timing: FAST,
    });
    try {
        // The registry check sees every node + weight → Motion Swap advertised as available.
        const status = await runtime.status({ fresh: true });
        assert.equal(status.reachable, true);
        assert.equal(status.gpu?.name, 'Mock RTX 4090');
        const ms = status.models.find(m => m.key === 'motion-swap')!;
        assert.deepEqual([ms.available, ms.missing], [true, []]);

        const job = motionJob(cloud, storage, 'e2e-job', { duration: 3 });
        worker.start();
        await cloud.waitFor(() => terminal(job), 20_000);
        assert.equal(job.status, 'succeeded', `${job.errorCode} ${job.error}`);
        assert.equal(storage.uploads.get(`local/${MOCK_USER_ID}-e2e-job.mp4`)?.toString(), 'FAKE-MP4-OUTPUT');

        // ComfyUI received both inputs under flypic_<uuid> names and one graph that uses them.
        assert.equal(comfy.uploads.length, 2);
        assert.ok(comfy.uploads.every(u => /^flypic_[0-9a-f]{32}\.(mp4|png)$/.test(u.name)), JSON.stringify(comfy.uploads));
        assert.equal(comfy.prompts.length, 1);
        const g = comfy.prompts[0].graph;
        const videoName = comfy.uploads.find(u => u.name.endsWith('.mp4'))!.name;
        const imageName = comfy.uploads.find(u => u.name.endsWith('.png'))!.name;
        assert.equal(g[MS_NODE.drivingVideo].inputs.file, videoName);
        assert.equal(g[MS_NODE.reference].inputs.image, imageName);
        assert.equal(g[MS_NODE.ref2v].class_type, 'MiniMaxH3ReferenceToVideo');
        assert.deepEqual(g[MS_NODE.ref2v].inputs['ref_images.ref_image_0'], [MS_NODE.reference, 0]);
        assert.equal(g[MS_NODE.subject].inputs.text, 'person');
        assert.equal(g[MS_NODE.slice].inputs.duration, 3);
        assert.ok(!Object.values(g).some(n => /Wan|Sam2/.test(n.class_type)), 'no Wan graph');
        // WebSocket sampler progress made it to the cloud as "Generating · step i/3".
        assert.ok(cloud.progress.some(p => /Generating · step \d\/3/.test(String(p.body.stage))), cloud.progress.map(p => p.body.stage).join(' | '));
        // The render was kept on this machine's disk too.
        assert.ok(fs.readdirSync(process.env.FLYPIC_LOCAL_OUTPUT_DIR!).some(f => f.endsWith('.mp4')));
    } finally {
        await worker.stop();
        await cloud.close();
        await storage.close();
        await comfy.close();
    }
});

// ── Run ─────────────────────────────────────────────────────────────────────

(async () => {
    let failed = 0;
    for (const [name, fn] of checks) {
        try {
            let timer: ReturnType<typeof setTimeout> | undefined;
            await Promise.race([fn(), new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('check timed out after 30 s')), 30_000); })]);
            clearTimeout(timer);
            console.log(`  ✓ ${name}`);
        } catch (err) {
            failed++;
            console.log(`  ✗ ${name}\n    ${err instanceof Error ? err.stack?.split('\n').slice(0, 3).join('\n    ') : String(err)}`);
        }
    }
    fs.rmSync(TMP, { recursive: true, force: true });
    console.log(`\n${checks.length - failed}/${checks.length} checks passed`);
    process.exit(failed ? 1 : 0);
})();

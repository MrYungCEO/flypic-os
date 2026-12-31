/**
 * Regression: a job dispatched by the DEPLOYED cloud contract must round-trip
 * through the real desktop worker.
 *
 *   npx tsx src/lib/local-provider/__tests__/worker-job-roundtrip.test.ts
 *
 * The mock cloud (mock-servers.ts) is a port of feat/local-provider-cloud's
 * workers.ts + provider-jobs/local.ts: GET /jobs?waitMs → `{ job }` with a
 * leaseId, every later call lease-checked (409 lease_lost otherwise),
 * upload-url `{ contentType, size }` → presigned PUT + `outputUrl`, complete
 * `{ status: 'succeeded', outputUrl }`, deregister = heartbeat `status:
 * 'offline'`, and job routing by the BARE model id the cloud catalog uses
 * (`motion-swap`). Media inputs arrive as plain URL strings, as the cloud's
 * localJobInput() produces them.
 *
 * Runs the REAL comfyRuntime (registry probe, ingest, graph, local job
 * manager) against a MOCK ComfyUI. Nothing external is contacted, nothing is
 * rendered, nothing is billed.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'flypic-provider-roundtrip-'));
process.env.FLYPIC_USER_DATA = TMP;
process.env.FLYPIC_LOCAL_OUTPUT_DIR = path.join(TMP, 'out');
process.env.FLYPIC_LOCAL_STORAGE = 'disk';
process.env.FLYPIC_LOCAL_MODELS = 'on';

import { CloudClient } from '../cloud-client';
import { comfyRuntime } from '../runtime';
import { LocalProviderWorker } from '../worker';
import { startMockCloud, startMockComfy, MOCK_USER_ID, TOKEN } from './mock-servers';
import { MOTION_SWAP_FILES } from '../../local-models/motion-swap/spec';
import { MOTION_SWAP_REQUIRED_NODES, MS_NODE } from '../../local-models/motion-swap/graph';

const FAST = { heartbeatMs: 40, pollWaitSec: 0, comfyDownRetryMs: 30, backoffMinMs: 20, backoffMaxMs: 100, progressMinIntervalMs: 0 };

async function main() {
    const comfy = await startMockComfy({ nodes: [...MOTION_SWAP_REQUIRED_NODES], files: Object.values(MOTION_SWAP_FILES), samplerNode: MS_NODE.generate, outputNode: MS_NODE.output });
    process.env.COMFYUI_URL = comfy.url;
    const cloud = await startMockCloud();
    const storage = await startMockCloud(); // separate origin: input media + presigned PUT target
    cloud.uploadBase = storage.url;
    // A worker that ignores waitMs gets held for the cloud's full cap — keep it short so the test fails fast instead of hanging.
    cloud.longPollMaxMs = 2_000;
    const worker = new LocalProviderWorker({
        cloud: new CloudClient({ baseUrl: cloud.url, token: TOKEN, timeoutMs: 5_000 }),
        runtime: comfyRuntime(),
        machineId: 'machine-roundtrip',
        machineName: 'roundtrip-box',
        appVersion: '9.9.9',
        platform: 'linux',
        allowMediaUrl: (u) => u.protocol === 'https:' || u.hostname === '127.0.0.1',
        log: (level, msg, data) => { if (level !== 'info') console.log(`    [worker ${level}] ${msg} ${data ? JSON.stringify(data) : ''}`); },
        timing: FAST,
    });

    let failed = 0;
    const step = (name: string, fn: () => void) => {
        try { fn(); console.log(`  ✓ ${name}`); } catch (err) { failed++; console.log(`  ✗ ${name}\n    ${err instanceof Error ? err.message : String(err)}`); }
    };

    // Exactly what the cloud's routeLocalGeneration queues for POST /api/video { model: 'motion-swap', video, referenceImage, prompt, duration }.
    const job = cloud.enqueue({
        modelId: 'motion-swap',
        kind: 'motion-transfer',
        input: { prompt: 'a knight', duration: 3, seed: 7, video: `${storage.url}/media/driving.mp4`, referenceImage: `${storage.url}/media/hero.png` },
    });

    try {
        worker.start();
        try {
            await cloud.waitFor(() => job.status === 'succeeded' || job.status === 'failed' || cloud.completions.length > 0, 20_000);
            await cloud.waitFor(() => job.status === 'succeeded' || job.status === 'failed', 2_000).catch(() => {});
        } catch { /* assertions below report what went wrong */ }

        step('register advertises the bare cloud id "motion-swap" (what the cloud catalog routes)', () => {
            assert.deepEqual(cloud.rows.get('w1')?.models.map(m => m.modelId), ['motion-swap'], JSON.stringify(cloud.registers[0]?.models));
            assert.equal(cloud.rows.get('w1')?.status, 'online');
        });
        step('poll: GET /jobs?workerId=…&waitMs=… and the job is claimed with a lease', () => {
            const claim = cloud.polls.find(p => p.job);
            assert.ok(claim, `no poll claimed the job; queries: ${JSON.stringify(cloud.polls.map(p => p.query))}`);
            assert.equal(claim.query.workerId, 'w1');
            assert.ok('waitMs' in claim.query, `poll query has no waitMs: ${JSON.stringify(claim.query)}`);
            assert.equal(job.workerId, 'w1');
            assert.match(String(job.leaseId), /^lease_/);
        });
        step('progress: every post carries workerId + leaseId and is accepted (no 409 lease_lost)', () => {
            const posts = cloud.progress.filter(p => p.jobId === job.id);
            assert.ok(posts.length >= 3, `only ${posts.length} progress posts`);
            assert.deepEqual(posts.filter(p => p.status !== 200).map(p => [p.status, p.body]), []);
            assert.ok(posts.every(p => p.body.leaseId === job.leaseId && typeof p.body.progress === 'number' && (p.body.progress as number) <= 1));
            assert.ok(posts.some(p => /Generating · step \d\/3/.test(String(p.body.stage))), posts.map(p => p.body.stage).join(' | '));
        });
        step('inputs: plain URL strings were downloaded and ingested into ComfyUI', () => {
            assert.equal(comfy.uploads.length, 2, JSON.stringify(comfy.uploads));
            assert.equal(comfy.prompts.length, 1);
            const g = comfy.prompts[0].graph;
            assert.equal(g[MS_NODE.drivingVideo].inputs.file, comfy.uploads.find(u => u.name.endsWith('.mp4'))!.name);
            assert.equal(g[MS_NODE.reference].inputs.image, comfy.uploads.find(u => u.name.endsWith('.png'))!.name);
            assert.equal(g[MS_NODE.slice].inputs.duration, 3, 'cloud `duration` reached the model');
        });
        step('upload: upload-url { leaseId, contentType, size } → PUT the bytes to the presigned URL', () => {
            const u = cloud.uploadUrls.find(x => x.jobId === job.id);
            assert.ok(u, 'upload-url never called');
            assert.equal(u.status, 200, JSON.stringify(u.body));
            assert.deepEqual([u.body.leaseId, u.body.contentType, u.body.size], [job.leaseId, 'video/mp4', 'FAKE-MP4-OUTPUT'.length]);
            assert.equal(storage.uploads.get(`local/${MOCK_USER_ID}-${job.id}.mp4`)?.toString(), 'FAKE-MP4-OUTPUT');
            const put = storage.requests.find(r => r.method === 'PUT');
            assert.ok(put && put.auth === undefined, 'no bearer token to storage');
        });
        step('complete: { status: "succeeded", outputUrl } accepted → cloud job succeeded with the output recorded', () => {
            const c = cloud.completions.find(x => x.jobId === job.id);
            assert.ok(c, 'complete never called');
            assert.equal(c.status, 200, JSON.stringify(c.body));
            assert.equal(c.body.status, 'succeeded');
            assert.equal(c.body.leaseId, job.leaseId);
            assert.equal(job.status, 'succeeded', `job ended ${job.status} ${job.errorCode ?? ''} ${job.error ?? ''}`);
            assert.equal(job.resultUrl, `${storage.url}/public/local/${MOCK_USER_ID}-${job.id}.mp4`);
            assert.equal(job.generationId, `gen_${job.id}`);
            assert.equal(job.progress, 1);
            assert.equal(worker.snapshot().completed, 1);
        });
    } finally {
        await worker.stop();
    }

    step('stop: deregisters via heartbeat { status: "offline" } (the cloud has no /deregister route)', () => {
        assert.equal(cloud.heartbeats.at(-1)?.status, 'offline');
        assert.equal(cloud.rows.get('w1')?.status, 'offline');
        const unrouted = cloud.requests.filter(r => r.path.startsWith('/api/') && !/^\/api\/providers\/local\/(register|heartbeat|jobs)/.test(r.path));
        assert.deepEqual(unrouted.map(r => r.path), []);
    });

    await cloud.close();
    await storage.close();
    await comfy.close();
    fs.rmSync(TMP, { recursive: true, force: true });
    console.log(failed ? `\n${failed} failed` : '\nall passed');
    process.exit(failed ? 1 : 0);
}

void main();

/**
 * Owner tool (not part of the unit tests): run the real desktop worker + real
 * comfyRuntime (mock ComfyUI) against the CLOUD's actual handler code, not a
 * re-implementation. The cloud repo serves its workers.ts / route.ts /
 * provider-jobs/local.ts over HTTP with an in-memory DB
 * (src/lib/local-provider/__tests__/real-cloud-server.ts there).
 *
 *   npx tsx src/lib/local-provider/__tests__/real-cloud-crosscheck.ts ../flypic-release
 *
 * A Motion Swap request is queued through the cloud's routeLocalGeneration
 * (what POST /api/video does), the worker claims and runs it, and the cloud's
 * Job row must end `succeeded` with a Generation saved. Nothing external is
 * contacted, nothing is rendered, nothing is billed.
 */

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'flypic-provider-crosscheck-'));
process.env.FLYPIC_USER_DATA = TMP;
process.env.FLYPIC_LOCAL_OUTPUT_DIR = path.join(TMP, 'out');
process.env.FLYPIC_LOCAL_STORAGE = 'disk';
process.env.FLYPIC_LOCAL_MODELS = 'on';

import { CloudClient } from '../cloud-client';
import { comfyRuntime } from '../runtime';
import { LocalProviderWorker } from '../worker';
import { startMockComfy } from './mock-servers';
import { MOTION_SWAP_FILES } from '../../local-models/motion-swap/spec';
import { MOTION_SWAP_REQUIRED_NODES, MS_NODE } from '../../local-models/motion-swap/graph';

const cloudRepo = path.resolve(process.argv[2] ?? '../flypic-release');
if (!fs.existsSync(path.join(cloudRepo, 'src/lib/local-provider/__tests__/real-cloud-server.ts'))) throw new Error(`usage: real-cloud-crosscheck.ts <cloud repo> (no real-cloud-server.ts in ${cloudRepo})`);

(async () => {
    const child = spawn(path.join(cloudRepo, 'node_modules/.bin/tsx'), ['src/lib/local-provider/__tests__/real-cloud-server.ts'], { cwd: cloudRepo, env: { ...process.env, NODE_ENV: 'test' }, stdio: ['ignore', 'pipe', 'pipe'] });
    let cloudLog = '';
    child.stderr.on('data', (d) => { cloudLog += d; });
    const first = await new Promise<string>((resolve, reject) => {
        // The cloud's db module logs a banner first; the server's line is the JSON one.
        readline.createInterface({ input: child.stdout }).on('line', (l) => { if (l.startsWith('{')) resolve(l); });
        child.once('exit', (code) => reject(new Error(`cloud server exited ${code}\n${cloudLog}`)));
    });
    const { url, token } = JSON.parse(first) as { url: string; token: string };
    const comfy = await startMockComfy({ nodes: [...MOTION_SWAP_REQUIRED_NODES], files: Object.values(MOTION_SWAP_FILES), samplerNode: MS_NODE.generate, outputNode: MS_NODE.output });
    process.env.COMFYUI_URL = comfy.url;
    const worker = new LocalProviderWorker({
        cloud: new CloudClient({ baseUrl: url, token }),
        runtime: comfyRuntime(),
        machineId: 'crosscheck-machine',
        machineName: 'crosscheck',
        appVersion: '9.9.9',
        platform: 'linux',
        timing: { heartbeatMs: 200, pollWaitSec: 1 },
        log: (level, msg, data) => console.log(`  [worker ${level}] ${msg} ${data ? JSON.stringify(data) : ''}`),
    });
    const state = async () => (await (await fetch(`${url}/__test/state`)).json()) as { jobs: any[]; generations: any[]; workers: any[]; uploads: Record<string, string> };
    let code = 1;
    try {
        worker.start();
        // Wait until the cloud's own readiness rule sees the worker online with motion-swap.
        for (let i = 0; i < 100; i++) {
            const s = await state();
            if (s.workers[0]?.status === 'online' && s.workers[0].models.some((m: { modelId: string }) => m.modelId === 'motion-swap')) break;
            await new Promise((r) => setTimeout(r, 100));
        }
        const gen = await fetch(`${url}/__test/generate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ modelId: 'motion-swap', prompt: 'a knight', videoUrl: `${url}/media/drive.mp4`, referenceImage: `${url}/media/char.png`, duration: 3 }),
        });
        const accepted = await gen.json();
        console.log('routeLocalGeneration →', gen.status, JSON.stringify(accepted));
        assert.equal(gen.status, 202, 'the cloud must route motion-swap to the online worker (not 409 local_worker_required)');

        let s = await state();
        for (let i = 0; i < 200 && !['succeeded', 'failed'].includes(s.jobs[0]?.status); i++) {
            await new Promise((r) => setTimeout(r, 100));
            s = await state();
        }
        const job = s.jobs.find((j) => j.id === accepted.jobId);
        console.log('cloud Job →', JSON.stringify({ status: job?.status, resultUrl: job?.resultUrl, errorCode: job?.errorCode, error: job?.error, local: job?.providerResponseRaw?.local }));
        console.log('cloud Generation →', JSON.stringify(s.generations.map((g) => ({ id: g.id, model: g.model, imageUrl: g.imageUrl, creditsUsed: g.creditsUsed }))));
        assert.equal(job?.status, 'succeeded');
        assert.equal(s.generations.length, 1);
        assert.equal(s.generations[0].model, 'motion-swap');
        const key = Object.keys(s.uploads)[0];
        assert.match(key, new RegExp(`^local/user_crosscheck-${accepted.jobId}\\.mp4$`));
        assert.equal(s.uploads[key], 'FAKE-MP4-OUTPUT');
        assert.equal(job.resultUrl, `${url}/storage/${key}`);

        await worker.stop();
        const after = await state();
        assert.equal(after.workers[0].status, 'offline', 'deregistered via heartbeat status offline');
        console.log('REAL CLOUD CROSSCHECK OK');
        code = 0;
    } catch (err) {
        console.log(String(err instanceof Error ? err.stack : err));
        console.log(cloudLog.split('\n').slice(-20).join('\n'));
    } finally {
        await worker.stop();
        child.kill('SIGTERM');
        await comfy.close();
        fs.rmSync(TMP, { recursive: true, force: true });
    }
    process.exit(code);
})();

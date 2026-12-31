/**
 * Regression: the worker must go "online" in the CLOUD when ComfyUI is
 * reachable, and "unavailable" only when it really is down.
 *
 *   npx tsx src/lib/local-provider/__tests__/worker-online.test.ts
 *
 * The bug: the worker sent `comfy: { reachable: true }` but the cloud's
 * register/heartbeat handlers read only a flat `comfyuiUp` boolean, so every
 * LocalWorker row was stored `status: "unavailable", comfyuiUp: false` while
 * lastSeenAt kept moving — the cloud never routed a job to it. The mock cloud
 * here stores the row with the cloud's own `statusFrom` rule.
 *
 * Uses the REAL comfyRuntime (registry probe) against a MOCK ComfyUI HTTP
 * server; nothing external is contacted and nothing is rendered.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'flypic-provider-online-'));
process.env.FLYPIC_USER_DATA = TMP;
process.env.FLYPIC_LOCAL_OUTPUT_DIR = path.join(TMP, 'out');
process.env.FLYPIC_LOCAL_STORAGE = 'disk';
process.env.FLYPIC_LOCAL_MODELS = 'on';

import { CloudClient } from '../cloud-client';
import { comfyRuntime } from '../runtime';
import { LocalProviderWorker } from '../worker';
import { startMockCloud, startMockComfy, TOKEN, type MockCloud } from './mock-servers';
import { MOTION_SWAP_FILES } from '../../local-models/motion-swap/spec';
import { MOTION_SWAP_REQUIRED_NODES, MS_NODE } from '../../local-models/motion-swap/graph';

/** The LocalWorker columns this regression is about. */
const pick = (r: { status: string; comfyuiUp: boolean; platform: string | null; appVersion: string | null } | undefined) =>
    r && { status: r.status, comfyuiUp: r.comfyuiUp, platform: r.platform, appVersion: r.appVersion };

const FAST = { heartbeatMs: 40, pollWaitSec: 0, comfyDownRetryMs: 30, backoffMinMs: 20, backoffMaxMs: 100, progressMinIntervalMs: 0 };

function worker(cloud: MockCloud) {
    return new LocalProviderWorker({
        cloud: new CloudClient({ baseUrl: cloud.url, token: TOKEN }),
        runtime: comfyRuntime(),
        machineId: 'machine-online-test',
        machineName: 'test-box',
        appVersion: '9.9.9',
        platform: 'linux',
        log: () => {},
        timing: FAST,
    });
}

async function main() {
    let failed = 0;
    const run = async (name: string, fn: () => Promise<void>) => {
        try {
            await fn();
            console.log(`  ✓ ${name}`);
        } catch (err) {
            failed++;
            console.log(`  ✗ ${name}\n    ${err instanceof Error ? err.stack : err}`);
        }
    };

    await run('reachable ComfyUI → cloud row "online", comfyuiUp true, worker state "online"', async () => {
        const comfy = await startMockComfy({ nodes: [...MOTION_SWAP_REQUIRED_NODES], files: Object.values(MOTION_SWAP_FILES), samplerNode: MS_NODE.generate, outputNode: MS_NODE.output });
        process.env.COMFYUI_URL = comfy.url;
        const cloud = await startMockCloud();
        const w = worker(cloud);
        try {
            w.start();
            await cloud.waitFor(() => cloud.heartbeats.length >= 2, 5_000);
            const reg = cloud.registers[0];
            assert.equal(reg.comfyuiUp, true, 'register must carry the flat comfyuiUp the cloud reads');
            assert.equal(reg.platform, 'linux');
            assert.equal(reg.appVersion, '9.9.9');
            assert.equal(cloud.heartbeats.at(-1)!.comfyuiUp, true, 'heartbeat must carry comfyuiUp');
            assert.deepEqual(pick(cloud.rows.get('w1')), { status: 'online', comfyuiUp: true, platform: 'linux', appVersion: '9.9.9' });
            assert.equal(w.snapshot().state, 'online');
            assert.equal(w.snapshot().workerId, 'w1');
        } finally {
            await w.stop();
            await cloud.close();
            await comfy.close();
        }
    });

    await run('ComfyUI down → "unavailable"; ComfyUI comes up → re-probes and goes "online"', async () => {
        // A port nothing listens on: grab one from a mock, then close it.
        const dead = await startMockComfy({ nodes: [], files: [], samplerNode: 'x' });
        await dead.close();
        process.env.COMFYUI_URL = dead.url;
        const cloud = await startMockCloud();
        const w = worker(cloud);
        let comfy: Awaited<ReturnType<typeof startMockComfy>> | null = null;
        try {
            w.start();
            await cloud.waitFor(() => cloud.heartbeats.length >= 2, 5_000);
            assert.equal(cloud.registers[0].comfyuiUp, false);
            assert.deepEqual(pick(cloud.rows.get('w1')), { status: 'unavailable', comfyuiUp: false, platform: 'linux', appVersion: '9.9.9' });
            assert.equal(w.snapshot().state, 'unavailable');

            comfy = await startMockComfy({ nodes: [...MOTION_SWAP_REQUIRED_NODES], files: Object.values(MOTION_SWAP_FILES), samplerNode: MS_NODE.generate, outputNode: MS_NODE.output });
            process.env.COMFYUI_URL = comfy.url;
            await cloud.waitFor(() => cloud.rows.get('w1')!.status === 'online', 5_000);
            assert.equal(cloud.rows.get('w1')!.comfyuiUp, true);
            assert.equal(cloud.registers.length, 1, 'recovers on the same worker, no re-register');
            assert.equal(w.snapshot().state, 'online');
        } finally {
            await w.stop();
            await cloud.close();
            await comfy?.close();
        }
    });

    fs.rmSync(TMP, { recursive: true, force: true });
    if (failed) {
        console.log(`\n${failed} failed`);
        process.exit(1);
    }
    console.log('\nall passed');
    process.exit(0);
}

void main();

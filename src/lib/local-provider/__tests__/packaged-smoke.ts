/**
 * Owner tool (not part of the unit tests): boot a PACKAGED desktop server
 * against the mock cloud + mock ComfyUI and check the local-provider worker
 * auto-starts, registers Motion Swap as available, and deregisters on stop.
 *
 *   npx tsx src/lib/local-provider/__tests__/packaged-smoke.ts <path/to/app-server/.../server.js>
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startMockCloud, startMockComfy, TOKEN } from './mock-servers';
import { MOTION_SWAP_FILES } from '../../local-models/motion-swap/spec';
import { MOTION_SWAP_REQUIRED_NODES, MS_NODE } from '../../local-models/motion-swap/graph';

const serverJs = process.argv[2];
if (!serverJs || !fs.existsSync(serverJs)) throw new Error('usage: packaged-smoke.ts <server.js>');

(async () => {
    const cloud = await startMockCloud();
    const comfy = await startMockComfy({ nodes: [...MOTION_SWAP_REQUIRED_NODES], files: Object.values(MOTION_SWAP_FILES), samplerNode: MS_NODE.generate, outputNode: MS_NODE.output });
    const data = fs.mkdtempSync(path.join(os.tmpdir(), 'flypic-pkg-smoke-'));
    const port = 18000 + Math.floor(Math.random() * 1000);
    const child = spawn(process.execPath, [serverJs], {
        cwd: path.dirname(serverJs),
        env: {
            PATH: process.env.PATH, HOME: process.env.HOME, NODE_ENV: 'production', PORT: String(port), HOSTNAME: '127.0.0.1',
            FLYPIC_DESKTOP: '1', FLYPIC_LOCAL_SETUP: 'on', FLYPIC_USER_DATA: data, FLYPIC_LOCAL_STORAGE: 'disk',
            FLYPIC_APP_VERSION: 'smoke', COMFYUI_URL: comfy.url, FLYPIC_CLOUD_URL: cloud.url, FLYPIC_CLOUD_TOKEN: TOKEN,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    child.stdout.on('data', d => { out += d; });
    child.stderr.on('data', d => { out += d; });
    const base = `http://127.0.0.1:${port}`;
    try {
        // Instrumentation auto-starts the worker → it registers with the (mock) cloud.
        await cloud.waitFor(() => cloud.registers.length >= 1, 90_000);
        const reg = cloud.registers[0] as { appVersion: string; models: { modelId: string }[]; status: string };
        // Only runnable models are advertised, under the bare cloud key.
        const ms = reg.models.find(m => m.modelId === 'motion-swap');
        console.log('register:', JSON.stringify({ status: reg.status, version: reg.appVersion, motionSwap: ms }));
        assert.equal(reg.appVersion, 'smoke');
        assert.ok(ms, 'motion-swap advertised');
        await cloud.waitFor(() => cloud.heartbeats.length >= 1, 30_000);
        const status = await (await fetch(`${base}/api/local/provider`)).json();
        console.log('GET /api/local/provider:', JSON.stringify({ connected: status.connected, state: status.worker?.state, workerId: status.worker?.workerId }));
        assert.equal(status.connected, true);
        assert.equal(status.worker.workerId, 'w1');
        // What Electron's quit handler sends.
        const stop = await fetch(`${base}/api/local/provider`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'stop' }) });
        assert.equal(stop.status, 200);
        assert.equal(cloud.rows.get('w1')?.status, 'offline', 'deregistered (heartbeat status offline)');
        // A foreign Origin is refused (same guard as the setup routes).
        const foreign = await fetch(`${base}/api/local/provider`, { headers: { Origin: 'https://evil.example' } });
        assert.equal(foreign.status, 403);
        console.log('PACKAGED SMOKE OK');
    } catch (err) {
        console.log(out.split('\n').slice(-30).join('\n'));
        throw err;
    } finally {
        child.kill('SIGTERM');
        await cloud.close();
        await comfy.close();
        fs.rmSync(data, { recursive: true, force: true });
    }
    process.exit(0);
})();

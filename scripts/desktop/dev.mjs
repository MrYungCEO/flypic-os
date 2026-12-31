#!/usr/bin/env node
/**
 * Run the desktop shell against a dev server:  pnpm desktop:dev
 *
 * Attaches to FLYPIC_DESKTOP_DEV_URL when set (an already-running `next dev`
 * started with FLYPIC_DESKTOP=1); otherwise starts `next dev` in desktop mode
 * on a free port and stops it when the window closes.
 */

import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const electronDir = path.join(root, 'electron');
const bin = (dir, name) => path.join(dir, 'node_modules', '.bin', process.platform === 'win32' ? `${name}.cmd` : name);
const shell = process.platform === 'win32';

if (!fs.existsSync(bin(electronDir, 'electron'))) {
    console.error('Electron is not installed. Run: pnpm desktop:install');
    process.exit(1);
}
for (const entry of ['main', 'preload']) {
    const res = spawnSync(bin(root, 'esbuild'), [
        path.join(electronDir, `${entry}.ts`), '--bundle', '--platform=node', '--target=node20', '--format=cjs',
        '--external:electron', `--outfile=${path.join(electronDir, 'dist', `${entry}.cjs`)}`, '--log-level=warning',
    ], { stdio: 'inherit', shell });
    if (res.status !== 0) process.exit(res.status || 1);
}

const freePort = () => new Promise((resolve, reject) => {
    const s = net.createServer();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

// A separate data folder so dev runs never touch a real install's setup state.
const userData = process.env.FLYPIC_USER_DATA || path.join(os.homedir(), '.flypic-dev');
const desktopEnv = { ...process.env, FLYPIC_DESKTOP: '1', NEXT_PUBLIC_FLYPIC_DESKTOP: '1', FLYPIC_LOCAL_SETUP: process.env.FLYPIC_LOCAL_SETUP || 'on', FLYPIC_USER_DATA: userData };

let next = null;
let devUrl = process.env.FLYPIC_DESKTOP_DEV_URL;
if (!devUrl) {
    const port = await freePort();
    // `localhost`, not 127.0.0.1: Next's dev server only serves its dev assets to its own origin.
    devUrl = `http://localhost:${port}`;
    next = spawn(bin(root, 'next'), ['dev', '-p', String(port)], { cwd: root, env: desktopEnv, stdio: 'inherit', shell });
}

// Extra arguments go to Electron, e.g. `pnpm desktop:dev --no-sandbox`.
const electron = spawn(bin(electronDir, 'electron'), [electronDir, ...process.argv.slice(2)], {
    cwd: electronDir,
    env: { ...desktopEnv, NODE_ENV: 'development', FLYPIC_DESKTOP_DEV_URL: devUrl },
    stdio: 'inherit',
    shell,
});
const stop = () => { try { next?.kill(); } catch { /* already gone */ } };
electron.on('exit', (code) => { stop(); process.exit(code ?? 0); });
process.on('SIGINT', () => { electron.kill(); stop(); });
process.on('SIGTERM', () => { electron.kill(); stop(); });

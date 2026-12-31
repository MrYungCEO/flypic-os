/**
 * Desktop setup — unit checks with a MOCKED ComfyUI (no test runner in this repo):
 *
 *   npx tsx src/lib/local-models/__tests__/desktop-setup.test.ts
 *
 * HTTP and the filesystem are both in-memory fakes: nothing is downloaded and
 * nothing is written outside this process.
 */

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { candidateDirs, detectComfyUI, type DetectFs } from '../comfy-detect';
import {
    buildPlan,
    runInstall,
    untar,
    type ExecResult,
    type InstallEvent,
    type InstallerIO,
} from '../installer';
import {
    FEATURES,
    REQUIREMENTS,
    recommendedFeatures,
    requirementsFor,
    tierForVram,
    validateManifest,
    type Requirement,
} from '../requirements';
import type { VerifiedFile } from '../setup-state';

const checks: [string, () => void | Promise<void>][] = [];
const check = (name: string, fn: () => void | Promise<void>) => checks.push([name, fn]);
const sha = (data: Uint8Array) => createHash('sha256').update(data).digest('hex');
const GiB = 1024 ** 3;
/** Byte-for-byte equality (Buffer and Uint8Array differ by prototype in deepEqual). */
const sameBytes = (actual: Uint8Array | undefined, expected: Uint8Array, message?: string) =>
    assert.ok(!!actual && Buffer.compare(Buffer.from(actual), Buffer.from(expected)) === 0, message ?? 'file content differs');

// ── In-memory filesystem + fake network ─────────────────────────────────────

interface FakeWorld {
    io: InstallerIO;
    files: Map<string, Uint8Array>;
    dirs: Set<string>;
    requests: { url: string; range?: string; auth?: string; method: string }[];
    execs: { cmd: string; args: string[] }[];
    /** URL → handler. */
    routes: Map<string, (req: { range?: string; auth?: string }) => Response | Promise<Response>>;
    exec: (cmd: string, args: string[]) => ExecResult;
    free: number | null;
}

function fakeWorld(): FakeWorld {
    const files = new Map<string, Uint8Array>();
    const dirs = new Set<string>();
    const mtimes = new Map<string, number>();
    let clock = 1_000_000;
    const world: FakeWorld = {
        files, dirs, requests: [], execs: [], routes: new Map(), free: 500 * GiB,
        exec: () => ({ code: 1, stdout: '', stderr: 'not mocked', notFound: true }),
        io: null as unknown as InstallerIO,
    };
    const touch = (p: string) => mtimes.set(p, ++clock);
    const addDirs = (p: string) => { for (let d = p; d && d !== path.dirname(d); d = path.dirname(d)) dirs.add(d); };
    world.io = {
        async stat(p) {
            if (files.has(p)) return { size: files.get(p)!.byteLength, mtimeMs: mtimes.get(p) ?? 0, isDirectory: false };
            if (dirs.has(p)) return { size: 0, mtimeMs: 0, isDirectory: true };
            return null;
        },
        async mkdirp(p) { addDirs(p); },
        async rename(from, to) {
            if (files.has(from)) {
                files.set(to, files.get(from)!);
                files.delete(from);
                touch(to);
                return;
            }
            // Directory: move everything under it.
            for (const key of [...files.keys()]) if (key.startsWith(from + path.sep)) { files.set(to + key.slice(from.length), files.get(key)!); files.delete(key); }
            for (const key of [...dirs]) if (key === from || key.startsWith(from + path.sep)) { dirs.add(to + key.slice(from.length)); dirs.delete(key); }
        },
        async remove(p) {
            files.delete(p);
            for (const key of [...files.keys()]) if (key.startsWith(p + path.sep)) files.delete(key);
            for (const key of [...dirs]) if (key === p || key.startsWith(p + path.sep)) dirs.delete(key);
        },
        async readFile(p) {
            const data = files.get(p);
            if (!data) throw Object.assign(new Error(`ENOENT ${p}`), { code: 'ENOENT' });
            return data;
        },
        async writeFile(p, data) {
            addDirs(path.dirname(p));
            files.set(p, typeof data === 'string' ? Buffer.from(data) : data);
            touch(p);
        },
        async openAppend(p) {
            return {
                async write(chunk) {
                    files.set(p, Buffer.concat([files.get(p) ?? Buffer.alloc(0), chunk]));
                    touch(p);
                },
                async close() { /* nothing to release */ },
            };
        },
        read(p) {
            const data = files.get(p) ?? Buffer.alloc(0);
            return (async function* () { for (let i = 0; i < data.byteLength; i += 7) yield data.subarray(i, i + 7); })();
        },
        async freeBytes() { return world.free; },
        fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
            const url = String(input);
            const headers = new Headers(init?.headers);
            const req = { range: headers.get('range') ?? undefined, auth: headers.get('authorization') ?? undefined };
            world.requests.push({ url, ...req, method: init?.method ?? 'GET' });
            const handler = world.routes.get(url);
            if (!handler) throw new TypeError(`fetch failed (no mock for ${url})`);
            return handler(req);
        }) as typeof fetch,
        async exec(cmd, args) {
            world.execs.push({ cmd, args });
            return world.exec(cmd, args);
        },
        async sleep() { clock += 5_000; },
        now: () => ++clock,
    };
    return world;
}

/** Serves `data`, honouring Range like a real file host. */
function serveFile(data: Uint8Array) {
    return ({ range }: { range?: string }) => {
        const m = /^bytes=(\d+)-$/.exec(range ?? '');
        if (!m) return new Response(Buffer.from(data), { status: 200 });
        const from = Number(m[1]);
        if (from >= data.byteLength) return new Response(null, { status: 416 });
        return new Response(Buffer.from(data.subarray(from)), { status: 206 });
    };
}

const COMFY = '/fake/ComfyUI';
const bytesOf = (text: string) => new Uint8Array(Buffer.from(text));
const MODEL_A = bytesOf('model-a-weights-'.repeat(40));
const MODEL_B = bytesOf('model-b-weights-'.repeat(25));

/** A tiny two-feature manifest shaped like the real one. */
const TEST_MANIFEST: Requirement[] = [
    {
        id: 'a', kind: 'checkpoint', label: 'Model A', filename: 'a.safetensors', targetSubdir: 'models/checkpoints',
        source: 'https://huggingface.co/x/a/resolve/main/a.safetensors', sha256: sha(MODEL_A), sizeBytes: MODEL_A.byteLength, features: ['image-sdxl'],
    },
    {
        id: 'b', kind: 'lora', label: 'Model B', filename: 'b.safetensors', targetSubdir: 'models/loras',
        source: 'https://huggingface.co/x/b/resolve/main/b.safetensors', sha256: sha(MODEL_B), sizeBytes: MODEL_B.byteLength, features: ['image-sdxl'], optional: true,
    },
    {
        id: 'node', kind: 'custom_node', label: 'Video tools', filename: 'ComfyUI-VideoHelperSuite', targetSubdir: 'custom_nodes',
        source: 'https://github.com/Kosinkadink/ComfyUI-VideoHelperSuite', ref: 'main', provides: ['VHS_VideoCombine'], sizeBytes: 1000, features: ['video-minimax-h3'],
    },
    {
        id: 'wf', kind: 'workflow', label: 'Workflow', filename: 'FlyPic - test.json', targetSubdir: 'user/default/workflows/FlyPic',
        source: 'flypic:workflow/local/test', sizeBytes: 0, features: ['image-sdxl'], optional: true,
    },
];
const URL_A = (TEST_MANIFEST[0] as { source: string }).source;
const URL_B = (TEST_MANIFEST[1] as { source: string }).source;
const DEST_A = path.join(COMFY, 'models', 'checkpoints', 'a.safetensors');
const DEST_B = path.join(COMFY, 'models', 'loras', 'b.safetensors');

function install(world: FakeWorld, extra: Partial<Parameters<typeof runInstall>[0]> = {}) {
    const events: InstallEvent[] = [];
    const verified: Record<string, VerifiedFile> = extra.verified ?? {};
    return runInstall({
        comfyPath: COMFY,
        apiBase: null,
        features: ['image-sdxl'],
        manifest: TEST_MANIFEST,
        io: world.io,
        onEvent: (ev) => events.push(ev),
        verified,
        onVerified: (rel, file) => { verified[rel] = file; },
        buildWorkflow: (modelId) => ({ '1': { class_type: 'Test', inputs: { modelId } } }),
        backoffMs: [0],
        ...extra,
    }).then(result => ({ result, events, verified }));
}

// ── Manifest ────────────────────────────────────────────────────────────────

check('the shipped manifest is structurally valid', () => {
    assert.deepEqual(validateManifest(), []);
    assert.ok(REQUIREMENTS.length >= 20);
    // Every feature must be installable in principle: at least one item each.
    for (const f of FEATURES) assert.ok(requirementsFor([f.id]).length > 0, f.id);
});

check('every model in the manifest pins its exact size, and every sourced model a sha256', () => {
    for (const r of REQUIREMENTS) {
        if (r.kind === 'custom_node' || r.kind === 'workflow') continue;
        assert.ok(r.sizeBytes > 1_000_000, `${r.id} size`);
        assert.match(r.sha256 ?? '', /^[0-9a-f]{64}$/, `${r.id} sha256`);
    }
});

check('validateManifest reports bad entries', () => {
    const bad = [
        { ...TEST_MANIFEST[0], targetSubdir: 'models/loras' },
        { ...TEST_MANIFEST[0], id: 'dup', filename: '../evil.safetensors' },
        { ...TEST_MANIFEST[0], id: 'dup', filename: 'c.safetensors', source: 'http://example.com/c', sha256: 'nope' },
        { ...TEST_MANIFEST[2], id: 'n2', filename: 'Other', provides: [] },
    ] as Requirement[];
    const problems = validateManifest(bad).join('\n');
    for (const want of ['not valid for kind', 'plain name', 'duplicate id', 'https URL', 'sha256 must be', 'node classes it provides']) {
        assert.ok(problems.includes(want), `expected "${want}" in:\n${problems}`);
    }
});

check('GPU tier picks the lighter set on a small card and everything on a big one', () => {
    assert.equal(tierForVram(8 * GiB), 'low');
    assert.equal(tierForVram(12 * GiB), 'mid');
    assert.equal(tierForVram(24 * GiB), 'high');
    assert.equal(tierForVram(0), null);
    assert.deepEqual(recommendedFeatures({ tier: 'low', vramBytes: 8 * GiB }), ['image-sdxl', 'upscale-image']);
    assert.ok(!recommendedFeatures({ tier: 'mid', vramBytes: 12 * GiB }).includes('video-minimax-h3'));
    assert.ok(recommendedFeatures({ tier: 'mid', vramBytes: 11.7 * GiB }).includes('image-krea2'), 'a "12 GB" card reports a bit less');
    assert.equal(recommendedFeatures({ tier: 'high', vramBytes: 24 * GiB }).length, FEATURES.length);
    assert.deepEqual(recommendedFeatures({ tier: null }), ['image-sdxl', 'upscale-image'], 'unknown GPU gets the lightest set');
});

// ── Detector ────────────────────────────────────────────────────────────────

function fakeFs(dirs: string[], files: Record<string, string> = {}): DetectFs {
    const all = new Set<string>();
    for (const d of dirs) for (let p = d; p && p !== path.posix.dirname(p) && p !== path.win32.dirname(p); p = p.includes('\\') ? path.win32.dirname(p) : path.posix.dirname(p)) all.add(p);
    return {
        existsSync: (p) => all.has(p) || p in files,
        readFileSync: (p) => {
            if (!(p in files)) throw new Error(`ENOENT ${p}`);
            return files[p];
        },
        statSync: (p) => ({ isDirectory: () => all.has(p) }),
    };
}

function comfyServer(base: string, opts: { vram?: number; argv?: string[]; folderPaths?: Record<string, string[]>; manager?: boolean } = {}): typeof fetch {
    return (async (input: RequestInfo | URL) => {
        const url = String(input);
        if (!url.startsWith(base)) throw new TypeError('fetch failed');
        const p = url.slice(base.length);
        const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
        if (p === '/system_stats') return json({ system: { comfyui_version: '0.35.0', argv: opts.argv ?? ['main.py'] }, devices: [{ name: 'cuda:0 NVIDIA GeForce RTX 4090', vram_total: opts.vram ?? 24 * GiB, vram_free: 20 * GiB }] });
        if (p === '/object_info/KSampler') return json({ KSampler: {} });
        if (p === '/internal/folder_paths' && opts.folderPaths) return json(opts.folderPaths);
        if (p === '/manager/version' && opts.manager) return new Response('V3.30', { status: 200 });
        return new Response('not found', { status: 404 });
    }) as typeof fetch;
}
const noServer: typeof fetch = (async () => { throw new TypeError('fetch failed'); }) as typeof fetch;
const RESULT_KEYS = ['apiBase', 'desktop', 'desktopNeedsFirstRun', 'found', 'gpu', 'managerAvailable', 'notes', 'path', 'pythonPath', 'running', 'source', 'version'];

check('detector: nothing installed → found:false, typed result, no throw', async () => {
    const d = await detectComfyUI({ fetchImpl: noServer, fs: fakeFs([]), env: {}, platform: 'linux', homedir: '/home/u' });
    assert.deepEqual(Object.keys(d).sort(), RESULT_KEYS);
    assert.deepEqual({ found: d.found, path: d.path, version: d.version, running: d.running, apiBase: d.apiBase }, { found: false, path: null, version: null, running: false, apiBase: null });
    assert.ok(d.notes.length >= 2);
});

check('detector: never throws even when fs and fetch explode', async () => {
    const boom = () => { throw new Error('boom'); };
    const d = await detectComfyUI({ fetchImpl: boom as unknown as typeof fetch, fs: { existsSync: boom, readFileSync: boom, statSync: boom }, env: {}, platform: 'linux', homedir: '/home/u' });
    assert.equal(d.found, false);
    assert.deepEqual(Object.keys(d).sort(), RESULT_KEYS);
});

check('detector: running server on 8188 + install found from /internal/folder_paths', async () => {
    const d = await detectComfyUI({
        fetchImpl: comfyServer('http://127.0.0.1:8188', { folderPaths: { custom_nodes: ['/srv/comfy/custom_nodes'] }, manager: true }),
        fs: fakeFs(['/srv/comfy/models', '/srv/comfy/custom_nodes', '/srv/comfy/venv/bin'], { '/srv/comfy/venv/bin/python': '' }),
        env: {}, platform: 'linux', homedir: '/home/u',
    });
    assert.deepEqual(
        { found: d.found, path: d.path, version: d.version, running: d.running, apiBase: d.apiBase, source: d.source, manager: d.managerAvailable },
        { found: true, path: '/srv/comfy', version: '0.35.0', running: true, apiBase: 'http://127.0.0.1:8188', source: 'server', manager: true },
    );
    assert.deepEqual(d.gpu, { name: 'cuda:0 NVIDIA GeForce RTX 4090', vramBytes: 24 * GiB, tier: 'high' });
    assert.equal(d.pythonPath, '/srv/comfy/venv/bin/python');
});

check('detector: ComfyUI Desktop on Windows — port 8000, basePath from %APPDATA% config', async () => {
    const appData = 'C:\\Users\\u\\AppData\\Roaming';
    const base = 'D:\\AI\\ComfyUI';
    const d = await detectComfyUI({
        fetchImpl: comfyServer('http://127.0.0.1:8000', { vram: 8 * GiB }),
        fs: fakeFs([`${base}\\models`, `${base}\\custom_nodes`, `${appData}\\ComfyUI`], {
            [`${appData}\\ComfyUI\\config.json`]: JSON.stringify({ basePath: base }),
            [`${base}\\.venv\\Scripts\\python.exe`]: '',
        }),
        env: { APPDATA: appData }, platform: 'win32', homedir: 'C:\\Users\\u',
    });
    assert.deepEqual(
        { found: d.found, path: d.path, running: d.running, apiBase: d.apiBase, source: d.source, desktop: d.desktop, tier: d.gpu?.tier },
        { found: true, path: base, running: true, apiBase: 'http://127.0.0.1:8000', source: 'desktop-config', desktop: true, tier: 'low' },
    );
    assert.equal(d.pythonPath, `${base}\\.venv\\Scripts\\python.exe`);
});

check('detector: installed on disk but closed (macOS scan) → found, not running, version from disk', async () => {
    const root = '/Users/u/Documents/ComfyUI';
    const d = await detectComfyUI({
        fetchImpl: noServer,
        fs: fakeFs([`${root}/models`, `${root}/custom_nodes`], { [`${root}/comfyui_version.py`]: '__version__ = "0.34.1"\n' }),
        env: {}, platform: 'darwin', homedir: '/Users/u',
    });
    assert.deepEqual({ found: d.found, path: d.path, version: d.version, running: d.running, apiBase: d.apiBase, source: d.source },
        { found: true, path: root, version: '0.34.1', running: false, apiBase: null, source: 'scan' });
});

check('detector: Desktop app present but never opened → desktopNeedsFirstRun', async () => {
    const d = await detectComfyUI({ fetchImpl: noServer, fs: fakeFs(['/Applications/ComfyUI.app']), env: {}, platform: 'darwin', homedir: '/Users/u' });
    assert.equal(d.found, false);
    assert.equal(d.desktopNeedsFirstRun, true);
});

check('detector: something else on the port (not ComfyUI) is ignored', async () => {
    const other = (async () => new Response(JSON.stringify({ hello: 'world' }), { status: 200 })) as typeof fetch;
    const d = await detectComfyUI({ fetchImpl: other, fs: fakeFs([]), env: {}, platform: 'linux', homedir: '/home/u' });
    assert.equal(d.running, false);
});

check('detector: scans the documented per-OS folders', () => {
    const win = candidateDirs('win32', 'C:\\Users\\u', { APPDATA: 'C:\\Users\\u\\AppData\\Roaming', ProgramFiles: 'C:\\Program Files' }, path.win32);
    assert.ok(win.includes('C:\\Users\\u\\AppData\\Roaming\\ComfyUI') && win.includes('C:\\Program Files\\ComfyUI') && win.includes('C:\\Users\\u\\Documents\\ComfyUI'));
    const mac = candidateDirs('darwin', '/Users/u', {}, path.posix);
    assert.ok(mac.includes('/Users/u/Library/Application Support/ComfyUI') && mac.includes('/Applications/ComfyUI'));
    const linux = candidateDirs('linux', '/home/u', {}, path.posix);
    assert.ok(linux.includes('/home/u/.config/ComfyUI') && linux.includes('/home/u/ComfyUI'));
});

// ── Installer ───────────────────────────────────────────────────────────────

check('plan: reports present / missing / incomplete and the bytes left to download', async () => {
    const w = fakeWorld();
    await w.io.writeFile(DEST_A, MODEL_A);
    await w.io.writeFile(DEST_B, MODEL_B.subarray(0, 100)); // truncated download
    const plan = await buildPlan({ comfyPath: COMFY, features: ['image-sdxl'], manifest: TEST_MANIFEST, io: w.io });
    assert.deepEqual(plan.items.map(i => [i.id, i.status]), [['a', 'present'], ['b', 'incomplete'], ['wf', 'missing']]);
    assert.deepEqual(plan.totals, { items: 3, present: 1, missing: 2, downloadBytes: MODEL_B.byteLength, freeBytes: 500 * GiB });
    assert.equal(plan.features.find(f => f.id === 'image-sdxl')!.installed, true, 'only the optional item is missing');
    assert.equal(plan.features.find(f => f.id === 'video-minimax-h3')!.installed, false);
});

check('installer: downloads, verifies sha256, moves into the right subfolder, writes the workflow', async () => {
    const w = fakeWorld();
    w.routes.set(URL_A, serveFile(MODEL_A));
    w.routes.set(URL_B, serveFile(MODEL_B));
    const { result, events, verified } = await install(w);
    assert.equal(result.ok, true);
    assert.deepEqual(result.installed, ['a', 'b', 'wf']);
    sameBytes(w.files.get(DEST_A), MODEL_A);
    sameBytes(w.files.get(DEST_B), MODEL_B);
    assert.ok(!w.files.has(`${DEST_A}.flypic-part`), 'no partial left behind');
    assert.ok(w.files.has(path.join(COMFY, 'user', 'default', 'workflows', 'FlyPic', 'FlyPic - test.json')));
    assert.equal(verified['models/checkpoints/a.safetensors'].sha256, sha(MODEL_A));
    assert.deepEqual(events.filter(e => e.type === 'step').map(e => (e as { step: string }).step), ['check', 'models', 'nodes', 'workflows', 'verify']);
    const last = events.filter(e => e.type === 'overall').pop() as { percent: number; receivedBytes: number };
    assert.equal(last.percent, 100);
    assert.equal(last.receivedBytes, MODEL_A.byteLength + MODEL_B.byteLength);
    assert.ok(events.some(e => e.type === 'item' && e.id === 'a' && e.status === 'downloading' && e.receivedBytes === MODEL_A.byteLength));
});

check('installer: idempotent — a second run downloads nothing and re-hashes nothing', async () => {
    const w = fakeWorld();
    w.routes.set(URL_A, serveFile(MODEL_A));
    w.routes.set(URL_B, serveFile(MODEL_B));
    const first = await install(w);
    const requestsAfterFirst = w.requests.length;
    let reads = 0;
    const read = w.io.read;
    w.io.read = (p) => { reads++; return read(p); };
    const second = await install(w, { verified: first.verified });
    assert.equal(w.requests.length, requestsAfterFirst, 'no network on the second run');
    assert.equal(reads, 0, 'checksum cache hit: nothing re-hashed');
    assert.deepEqual(second.result.installed, []);
    assert.deepEqual(second.result.skipped, ['a', 'b', 'wf']);
    assert.equal(second.result.ok, true);
});

check('installer: skip-on-checksum — a file already on disk is hashed once, kept, and never fetched', async () => {
    const w = fakeWorld();
    await w.io.writeFile(DEST_A, MODEL_A);
    await w.io.writeFile(DEST_B, MODEL_B);
    const { result, verified } = await install(w); // no routes mocked: any fetch would throw
    assert.deepEqual(w.requests, []);
    assert.deepEqual(result.skipped, ['a', 'b']);
    assert.equal(verified['models/loras/b.safetensors'].sha256, sha(MODEL_B));
});

check('installer: right size but wrong checksum → re-downloaded and replaced', async () => {
    const w = fakeWorld();
    const corrupt = new Uint8Array(MODEL_A);
    corrupt[10] ^= 0xff;
    await w.io.writeFile(DEST_A, corrupt);
    await w.io.writeFile(DEST_B, MODEL_B);
    w.routes.set(URL_A, serveFile(MODEL_A));
    const { result } = await install(w);
    assert.deepEqual(result.installed, ['a', 'wf']);
    sameBytes(w.files.get(DEST_A), MODEL_A);
});

check('installer: resumes a partial download with a Range request', async () => {
    const w = fakeWorld();
    await w.io.writeFile(`${DEST_A}.flypic-part`, MODEL_A.subarray(0, 200));
    await w.io.writeFile(DEST_B, MODEL_B);
    w.routes.set(URL_A, serveFile(MODEL_A));
    const { result, events } = await install(w);
    assert.equal(w.requests.find(r => r.url === URL_A)!.range, 'bytes=200-');
    sameBytes(w.files.get(DEST_A), MODEL_A);
    assert.equal(result.ok, true);
    const total = (events.find(e => e.type === 'overall') as { totalBytes: number }).totalBytes;
    assert.equal(total, MODEL_A.byteLength - 200, 'the overall bar only counts what is left');
});

check('installer: a dropped connection is retried and resumed', async () => {
    const w = fakeWorld();
    await w.io.writeFile(DEST_B, MODEL_B);
    let calls = 0;
    w.routes.set(URL_A, (req) => {
        calls++;
        // First attempt: the connection closes after 300 bytes.
        if (calls === 1) return new Response(Buffer.from(MODEL_A.subarray(0, 300)), { status: 200 });
        return serveFile(MODEL_A)(req);
    });
    const { result } = await install(w);
    assert.equal(calls, 2);
    assert.equal(w.requests.filter(r => r.url === URL_A)[1].range, 'bytes=300-');
    sameBytes(w.files.get(DEST_A), MODEL_A);
    assert.equal(result.ok, true);
});

check('installer: a download that never matches its checksum fails cleanly and leaves nothing behind', async () => {
    const w = fakeWorld();
    await w.io.writeFile(DEST_B, MODEL_B);
    const wrong = new Uint8Array(MODEL_A.byteLength).fill(7);
    w.routes.set(URL_A, serveFile(wrong));
    const { result } = await install(w, { retries: 1 });
    assert.equal(result.ok, false);
    assert.deepEqual(result.failed.map(f => [f.id, f.code]), [['a', 'checksum_mismatch']]);
    assert.ok(!w.files.has(DEST_A) && !w.files.has(`${DEST_A}.flypic-part`));
    assert.equal(w.requests.filter(r => r.url === URL_A).length, 2, 'one retry');
});

check('installer: gated host → auth_required without retries; the token is sent only to its own host', async () => {
    const w = fakeWorld();
    w.routes.set(URL_A, ({ auth }) => (auth === 'Bearer hf_test' ? serveFile(MODEL_A)({}) : new Response('gated', { status: 401 })));
    w.routes.set(URL_B, serveFile(MODEL_B));
    const denied = await install(w);
    assert.deepEqual(denied.result.failed.map(f => [f.id, f.code]), [['a', 'auth_required']]);
    assert.equal(w.requests.filter(r => r.url === URL_A).length, 1);
    assert.match(denied.result.failed[0].message, /Hugging Face/);
    sameBytes(w.files.get(DEST_B), MODEL_B, 'the other items still install');

    const allowed = await install(w, { tokens: { huggingface: 'hf_test', civitai: 'cv_test' } });
    assert.equal(allowed.result.ok, true);
    assert.ok(w.requests.every(r => r.auth === undefined || r.auth === 'Bearer hf_test'));
});

check('installer: not enough disk space stops the run with disk_full before any download', async () => {
    const w = fakeWorld();
    w.free = 10;
    w.routes.set(URL_A, serveFile(MODEL_A));
    const { result } = await install(w);
    assert.equal(result.ok, false);
    assert.deepEqual(result.failed.map(f => f.code), ['disk_full']);
    assert.deepEqual(w.requests, []);
    assert.match(result.failed[0].message, /free disk space/);
});

check('installer: cancel mid-download keeps the partial for the next run', async () => {
    const w = fakeWorld();
    const controller = new AbortController();
    w.routes.set(URL_A, () => {
        let pulls = 0;
        const stream = new ReadableStream<Uint8Array>({
            pull(c) {
                if (pulls++ === 0) return c.enqueue(MODEL_A.subarray(0, 128));
                controller.abort(); // the user presses "Stop" after the first chunk landed
                c.error(Object.assign(new Error('aborted'), { name: 'AbortError' }));
            },
        });
        return new Response(stream, { status: 200 });
    });
    const { result } = await install(w, { signal: controller.signal });
    assert.equal(result.cancelled, true);
    assert.equal(result.ok, false);
    assert.equal(w.files.get(`${DEST_A}.flypic-part`)!.byteLength, 128);
    assert.ok(!w.files.has(DEST_A));
});

check('installer: custom node via git clone + pip, then skipped on the next run', async () => {
    const w = fakeWorld();
    const nodeDir = path.join(COMFY, 'custom_nodes', 'ComfyUI-VideoHelperSuite');
    w.exec = (cmd, args) => {
        if (cmd === 'git') {
            const tmp = args[args.length - 1];
            w.dirs.add(tmp);
            w.files.set(path.join(tmp, 'requirements.txt'), bytesOf('opencv-python\n'));
            return { code: 0, stdout: '', stderr: '' };
        }
        return { code: 0, stdout: 'ok', stderr: '' };
    };
    const first = await install(w, { features: ['video-minimax-h3'], pythonPath: '/fake/ComfyUI/venv/bin/python' });
    assert.deepEqual(first.result.installed, ['node']);
    assert.ok(w.files.has(path.join(nodeDir, 'requirements.txt')));
    assert.ok(!w.files.has(path.join(nodeDir, '.flypic-pending')), 'marker cleared once dependencies are in');
    assert.deepEqual(w.execs.map(e => e.cmd), ['git', '/fake/ComfyUI/venv/bin/python']);
    assert.deepEqual(w.execs[0].args.slice(0, 5), ['clone', '--depth', '1', '--branch', 'main']);

    const second = await install(w, { features: ['video-minimax-h3'], pythonPath: '/fake/ComfyUI/venv/bin/python' });
    assert.deepEqual(second.result.skipped, ['node']);
    assert.equal(w.execs.length, 2, 'nothing re-run');
});

check('installer: no git on the machine → falls back to the GitHub archive (path traversal refused)', async () => {
    const w = fakeWorld();
    const tarEntry = (name: string, body: string) => {
        const header = Buffer.alloc(512);
        header.write(name, 0);
        header.write(body.length.toString(8).padStart(11, '0'), 124);
        header.write('0', 156);
        const padded = Buffer.alloc(Math.ceil(body.length / 512) * 512);
        padded.write(body);
        return Buffer.concat([header, padded]);
    };
    const tar = Buffer.concat([tarEntry('repo-main/__init__.py', 'print(1)'), tarEntry('repo-main/../../escape.py', 'bad'), Buffer.alloc(1024)]);
    assert.deepEqual(untar(tar).map(e => e.path), ['repo-main/__init__.py', 'repo-main/../../escape.py']);
    w.routes.set('https://github.com/Kosinkadink/ComfyUI-VideoHelperSuite/archive/main.tar.gz', () => new Response(gzipSync(tar), { status: 200 }));
    const { result } = await install(w, { features: ['video-minimax-h3'] }); // exec is "not found" by default
    assert.deepEqual(result.installed, ['node']);
    const nodeDir = path.join(COMFY, 'custom_nodes', 'ComfyUI-VideoHelperSuite');
    assert.equal(Buffer.from(w.files.get(path.join(nodeDir, '__init__.py'))!).toString(), 'print(1)');
    assert.ok(![...w.files.keys()].some(k => k.includes('escape')), 'entry outside the folder was dropped');
});

check('installer: failed pip leaves the pack marked incomplete so the next run retries only the dependencies', async () => {
    const w = fakeWorld();
    let pipOk = false;
    w.exec = (cmd, args) => {
        if (cmd === 'git') {
            const tmp = args[args.length - 1];
            w.dirs.add(tmp);
            w.files.set(path.join(tmp, 'requirements.txt'), bytesOf('x\n'));
            return { code: 0, stdout: '', stderr: '' };
        }
        return pipOk ? { code: 0, stdout: '', stderr: '' } : { code: 1, stdout: '', stderr: 'ERROR: no matching distribution' };
    };
    const first = await install(w, { features: ['video-minimax-h3'], pythonPath: 'python' });
    assert.deepEqual(first.result.failed.map(f => f.code), ['deps_failed']);
    const plan = await buildPlan({ comfyPath: COMFY, features: ['video-minimax-h3'], manifest: TEST_MANIFEST, io: w.io });
    assert.equal(plan.items[0].status, 'incomplete');
    pipOk = true;
    const second = await install(w, { features: ['video-minimax-h3'], pythonPath: 'python' });
    assert.deepEqual(second.result.installed, ['node']);
    assert.equal(w.execs.filter(e => e.cmd === 'git').length, 1, 'not cloned twice');
});

check('installer: new nodes on a running ComfyUI → Manager restart, /object_info re-read, features verified', async () => {
    const w = fakeWorld();
    const api = 'http://127.0.0.1:8188';
    let rebooted = false;
    w.exec = (cmd, args) => {
        if (cmd === 'git') w.dirs.add(args[args.length - 1]);
        return { code: 0, stdout: '', stderr: '' };
    };
    w.routes.set(`${api}/object_info`, () => new Response(JSON.stringify(rebooted ? { KSampler: {}, VHS_VideoCombine: {} } : { KSampler: {} }), { status: 200 }));
    w.routes.set(`${api}/system_stats`, () => new Response('{}', { status: 200 }));
    w.routes.set(`${api}/customnode/install/git_url`, () => new Response('forbidden', { status: 403 }));
    w.routes.set(`${api}/manager/reboot`, () => { rebooted = true; return new Response('', { status: 200 }); });
    const verifyCalls: string[][] = [];
    const { result } = await install(w, {
        features: ['video-minimax-h3'], apiBase: api, managerAvailable: true,
        verifyFeatures: async (features) => { verifyCalls.push([...features]); return features.map(id => ({ id, ready: true, problems: [] })); },
    });
    assert.equal(rebooted, true);
    assert.equal(result.restartRequired, false);
    assert.equal(result.ok, true);
    assert.deepEqual(verifyCalls, [['video-minimax-h3']]);
    assert.deepEqual(result.verification, [{ id: 'video-minimax-h3', ready: true, problems: [] }]);
    assert.equal(w.requests.filter(r => r.url === `${api}/object_info`).length, 2, 'read before, re-read after');
});

check('installer: without ComfyUI-Manager the user is told to restart ComfyUI', async () => {
    const w = fakeWorld();
    const api = 'http://127.0.0.1:8188';
    w.exec = (cmd, args) => { if (cmd === 'git') w.dirs.add(args[args.length - 1]); return { code: 0, stdout: '', stderr: '' }; };
    w.routes.set(`${api}/object_info`, () => new Response(JSON.stringify({ KSampler: {} }), { status: 200 }));
    w.routes.set(`${api}/system_stats`, () => new Response('{}', { status: 200 }));
    const { result } = await install(w, { features: ['video-minimax-h3'], apiBase: api, managerAvailable: false });
    assert.equal(result.restartRequired, true);
    assert.equal(result.ok, true);
    assert.equal(result.verification, null);
});

check('installer: a node pack ComfyUI already loaded under another folder name is not reinstalled', async () => {
    const w = fakeWorld();
    const api = 'http://127.0.0.1:8188';
    w.routes.set(`${api}/object_info`, () => new Response(JSON.stringify({ VHS_VideoCombine: {} }), { status: 200 }));
    w.routes.set(`${api}/system_stats`, () => new Response('{}', { status: 200 }));
    const { result } = await install(w, { features: ['video-minimax-h3'], apiBase: api });
    assert.deepEqual(result.skipped, ['node']);
    assert.deepEqual(w.execs, []);
});

check('installer: an item with no known source is reported, not fetched', async () => {
    const w = fakeWorld();
    const manifest = [{ ...TEST_MANIFEST[0], source: null }] as Requirement[];
    const { result } = await install(w, { manifest });
    assert.deepEqual(result.failed.map(f => f.code), ['no_source']);
    assert.deepEqual(w.requests, []);
    const plan = await buildPlan({ comfyPath: COMFY, features: ['image-sdxl'], manifest, io: w.io });
    assert.equal(plan.items[0].status, 'unavailable');
    assert.equal(plan.features.find(f => f.id === 'image-sdxl')!.unavailable, true);
});

(async () => {
    let failed = 0;
    for (const [name, fn] of checks) {
        try {
            await fn();
            console.log(`  ✓ ${name}`);
        } catch (err) {
            failed++;
            console.error(`  ✗ ${name}\n    ${err instanceof Error ? err.stack ?? err.message : err}`);
        }
    }
    console.log(`\n${checks.length - failed}/${checks.length} checks passed`);
    process.exit(failed ? 1 : 0);
})();

/**
 * ComfyUI detector (server-only).
 *
 * Finds the user's ComfyUI two ways and merges the answers:
 *   1. a running server — probes loopback URLs (`/system_stats`, `/object_info`);
 *   2. the install on disk — the saved path, ComfyUI Desktop's own config file,
 *      then the usual per-OS folders.
 *
 * Never throws: every failure ends up as `found: false` plus a note.
 * Only fixed loopback URLs (or COMFYUI_URL from the environment) are probed —
 * nothing here comes from a request.
 */

import nodeFs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { tierForVram, type GpuTier } from './requirements';

export interface ComfyGpu {
    name: string;
    vramBytes: number;
    tier: GpuTier | null;
}

export interface ComfyDetection {
    /** ComfyUI exists on this machine (running, on disk, or both). */
    found: boolean;
    /** Directory holding models/ and custom_nodes/, when it could be located. */
    path: string | null;
    version: string | null;
    running: boolean;
    /** Base URL of the running server; null when it isn't running. */
    apiBase: string | null;
    /** How `path` was found. */
    source: 'saved' | 'env' | 'server' | 'desktop-config' | 'scan' | null;
    /** The ComfyUI Desktop app (as opposed to a manual / portable install). */
    desktop: boolean;
    /** Desktop app is installed but has not finished its own first-run setup. */
    desktopNeedsFirstRun: boolean;
    gpu: ComfyGpu | null;
    /** ComfyUI's own Python, used to install custom-node dependencies. */
    pythonPath: string | null;
    /** ComfyUI-Manager answers on the running server (lets us restart ComfyUI). */
    managerAvailable: boolean;
    /** Why something is missing — for logs and the "details" disclosure. */
    notes: string[];
}

/** The slice of node:fs the detector needs (injectable for tests). */
export interface DetectFs {
    existsSync(p: string): boolean;
    readFileSync(p: string, enc: 'utf8'): string;
    statSync(p: string): { isDirectory(): boolean };
}

export interface DetectOptions {
    /** Previously saved install path (setup state). */
    savedPath?: string | null;
    /** Previously saved server URL (setup state). */
    savedApiBase?: string | null;
    timeoutMs?: number;
    fetchImpl?: typeof fetch;
    fs?: DetectFs;
    env?: Record<string, string | undefined>;
    platform?: NodeJS.Platform;
    homedir?: string;
}

/** 8188 = manual / portable installs, 8000 = ComfyUI Desktop. */
export const DEFAULT_COMFY_PORTS = [8188, 8000] as const;

const NOT_FOUND: ComfyDetection = {
    found: false, path: null, version: null, running: false, apiBase: null, source: null,
    desktop: false, desktopNeedsFirstRun: false, gpu: null, pythonPath: null, managerAvailable: false, notes: [],
};

type PathApi = path.PlatformPath;

function isDir(fs: DetectFs, p: string): boolean {
    try { return fs.existsSync(p) && fs.statSync(p).isDirectory(); } catch { return false; }
}

/** A ComfyUI directory holds both models/ and custom_nodes/ (true for Desktop's base path too). */
export function isComfyRoot(p: string | null | undefined, fs: DetectFs = nodeFs, px: PathApi = path): p is string {
    return !!p && isDir(fs, px.join(p, 'models')) && isDir(fs, px.join(p, 'custom_nodes'));
}

/** Where ComfyUI Desktop keeps `config.json` (its `basePath` is the user's ComfyUI directory). */
export function desktopConfigDir(platform: NodeJS.Platform, home: string, env: Record<string, string | undefined>, px: PathApi = path): string {
    if (platform === 'win32') return px.join(env.APPDATA || px.join(home, 'AppData', 'Roaming'), 'ComfyUI');
    if (platform === 'darwin') return px.join(home, 'Library', 'Application Support', 'ComfyUI');
    return px.join(env.XDG_CONFIG_HOME || px.join(home, '.config'), 'ComfyUI');
}

/** Places the ComfyUI Desktop *application* installs to (it isn't the ComfyUI directory itself). */
function desktopAppPaths(platform: NodeJS.Platform, home: string, env: Record<string, string | undefined>, px: PathApi): string[] {
    if (platform === 'win32') {
        const local = env.LOCALAPPDATA || px.join(home, 'AppData', 'Local');
        return [
            px.join(local, 'Programs', '@comfyorgcomfyui-electron'),
            px.join(local, 'Programs', 'ComfyUI'),
            px.join(env.ProgramFiles || 'C:\\Program Files', 'ComfyUI'),
        ];
    }
    if (platform === 'darwin') return ['/Applications/ComfyUI.app', px.join(home, 'Applications', 'ComfyUI.app')];
    return [];
}

/** Common install folders, most likely first. */
export function candidateDirs(platform: NodeJS.Platform, home: string, env: Record<string, string | undefined>, px: PathApi = path): string[] {
    const docs = px.join(home, 'Documents');
    const common = [px.join(docs, 'ComfyUI'), px.join(home, 'ComfyUI')];
    if (platform === 'win32') {
        const appData = env.APPDATA || px.join(home, 'AppData', 'Roaming');
        const programFiles = env.ProgramFiles || 'C:\\Program Files';
        return [
            ...common,
            px.join(appData, 'ComfyUI'),
            px.join(programFiles, 'ComfyUI'),
            px.join(home, 'ComfyUI_windows_portable', 'ComfyUI'),
            px.join(home, 'Desktop', 'ComfyUI_windows_portable', 'ComfyUI'),
            px.join(home, 'Downloads', 'ComfyUI_windows_portable', 'ComfyUI'),
            'C:\\ComfyUI',
            'C:\\ComfyUI_windows_portable\\ComfyUI',
            px.join(appData, 'StabilityMatrix', 'Packages', 'ComfyUI'),
        ];
    }
    if (platform === 'darwin') {
        return [...common, px.join(home, 'Library', 'Application Support', 'ComfyUI'), '/Applications/ComfyUI'];
    }
    return [
        ...common,
        px.join(env.XDG_CONFIG_HOME || px.join(home, '.config'), 'ComfyUI'),
        px.join(home, 'comfy', 'ComfyUI'),
        px.join(home, '.local', 'share', 'ComfyUI'),
        '/opt/ComfyUI',
    ];
}

function readDesktopBasePath(fs: DetectFs, configDir: string, px: PathApi): string | null {
    try {
        const cfg = JSON.parse(fs.readFileSync(px.join(configDir, 'config.json'), 'utf8')) as { basePath?: unknown };
        return typeof cfg.basePath === 'string' && cfg.basePath ? cfg.basePath : null;
    } catch {
        return null;
    }
}

function readVersionFromDisk(fs: DetectFs, root: string, px: PathApi): string | null {
    try {
        const m = /__version__\s*=\s*["']([^"']+)["']/.exec(fs.readFileSync(px.join(root, 'comfyui_version.py'), 'utf8'));
        if (m) return m[1];
    } catch { /* Desktop's base path has no source tree */ }
    return null;
}

/** ComfyUI's own interpreter — a venv next to the install, or the portable build's embedded Python. */
export function findComfyPython(root: string, platform: NodeJS.Platform, fs: DetectFs = nodeFs, px: PathApi = path): string | null {
    const candidates = platform === 'win32'
        ? [
            px.join(root, '.venv', 'Scripts', 'python.exe'),
            px.join(root, 'venv', 'Scripts', 'python.exe'),
            px.join(root, '..', 'python_embeded', 'python.exe'),
        ]
        : [px.join(root, '.venv', 'bin', 'python'), px.join(root, 'venv', 'bin', 'python')];
    return candidates.find(p => { try { return fs.existsSync(p); } catch { return false; } }) ?? null;
}

interface ServerProbe {
    apiBase: string;
    version: string | null;
    gpu: ComfyGpu | null;
    argv: string[];
}

async function getJson(fetchImpl: typeof fetch, url: string, timeoutMs: number): Promise<unknown | null> {
    try {
        const res = await fetchImpl(url, { cache: 'no-store', signal: AbortSignal.timeout(timeoutMs) });
        if (!res.ok) return null;
        return await res.json();
    } catch {
        return null;
    }
}

async function probeServer(fetchImpl: typeof fetch, apiBase: string, timeoutMs: number): Promise<ServerProbe | null> {
    const stats = await getJson(fetchImpl, `${apiBase}/system_stats`, timeoutMs) as {
        system?: { comfyui_version?: unknown; argv?: unknown };
        devices?: { name?: unknown; vram_total?: unknown }[];
    } | null;
    // Something else may own the port (8000 is popular): require ComfyUI's response shape.
    if (!stats || typeof stats !== 'object' || !stats.system || !Array.isArray(stats.devices)) return null;
    const device = stats.devices[0];
    const vramBytes = typeof device?.vram_total === 'number' ? device.vram_total : 0;
    return {
        apiBase,
        version: typeof stats.system.comfyui_version === 'string' ? stats.system.comfyui_version : null,
        gpu: device ? { name: String(device.name ?? 'GPU'), vramBytes, tier: tierForVram(vramBytes) } : null,
        argv: Array.isArray(stats.system.argv) ? stats.system.argv.map(String) : [],
    };
}

/** The install directory of a running server, from its own answers. */
async function pathFromServer(fetchImpl: typeof fetch, probe: ServerProbe, timeoutMs: number, fs: DetectFs, px: PathApi): Promise<string | null> {
    const flag = probe.argv.indexOf('--base-directory');
    if (flag >= 0 && isComfyRoot(probe.argv[flag + 1], fs, px)) return probe.argv[flag + 1];

    const folders = await getJson(fetchImpl, `${probe.apiBase}/internal/folder_paths`, timeoutMs) as Record<string, unknown> | null;
    const nodeDirs = folders && Array.isArray(folders.custom_nodes) ? folders.custom_nodes.map(String) : [];
    for (const dir of nodeDirs) {
        const root = px.dirname(dir);
        if (isComfyRoot(root, fs, px)) return root;
    }

    const script = probe.argv[0];
    if (script && px.isAbsolute(script) && isComfyRoot(px.dirname(script), fs, px)) return px.dirname(script);
    return null;
}

function uniq<T>(items: (T | null | undefined | '')[]): T[] {
    return [...new Set(items.filter((x): x is T => !!x))];
}

function normalizeBase(url: string | null | undefined): string | null {
    if (!url) return null;
    try {
        const u = new URL(url);
        return `${u.protocol}//${u.host}`;
    } catch {
        return null;
    }
}

export async function detectComfyUI(opts: DetectOptions = {}): Promise<ComfyDetection> {
    const notes: string[] = [];
    try {
        const fs = opts.fs ?? nodeFs;
        const env = opts.env ?? process.env;
        const platform = opts.platform ?? process.platform;
        const home = opts.homedir ?? os.homedir();
        const px: PathApi = platform === 'win32' ? path.win32 : path.posix;
        const fetchImpl = opts.fetchImpl ?? fetch;
        const timeoutMs = opts.timeoutMs ?? 2_500;

        // ── 1. A running server ────────────────────────────────────────────
        const bases = uniq<string>([
            normalizeBase(env.COMFYUI_URL),
            normalizeBase(opts.savedApiBase),
            ...DEFAULT_COMFY_PORTS.map(p => `http://127.0.0.1:${p}`),
        ]);
        const probes = await Promise.all(bases.map(b => probeServer(fetchImpl, b, timeoutMs)));
        const server = probes.find((p): p is ServerProbe => !!p) ?? null;
        if (!server) notes.push(`No ComfyUI server answered on ${bases.join(', ')}`);

        let managerAvailable = false;
        if (server) {
            // /object_info proves the node API is up (a server can answer /system_stats while still loading).
            const info = await getJson(fetchImpl, `${server.apiBase}/object_info/KSampler`, timeoutMs * 2);
            if (!info) notes.push('ComfyUI answered but its node list is not ready yet');
            // Plain-text endpoint, so only the status matters.
            managerAvailable = await fetchImpl(`${server.apiBase}/manager/version`, { cache: 'no-store', signal: AbortSignal.timeout(timeoutMs) })
                .then(r => r.ok, () => false);
        }

        // ── 2. The install on disk ─────────────────────────────────────────
        const configDir = desktopConfigDir(platform, home, env, px);
        const desktopBase = readDesktopBasePath(fs, configDir, px);
        const desktopAppInstalled = isDir(fs, configDir) || desktopAppPaths(platform, home, env, px).some(p => fs.existsSync(p));

        let found: { path: string; source: NonNullable<ComfyDetection['source']> } | null = null;
        const envPath = env.FLYPIC_COMFYUI_PATH || env.COMFYUI_PATH;
        if (isComfyRoot(envPath, fs, px)) found = { path: envPath, source: 'env' };
        if (!found && server) {
            const fromServer = await pathFromServer(fetchImpl, server, timeoutMs, fs, px);
            if (fromServer) found = { path: fromServer, source: 'server' };
        }
        if (!found && isComfyRoot(opts.savedPath, fs, px)) found = { path: opts.savedPath, source: 'saved' };
        if (!found && isComfyRoot(desktopBase, fs, px)) found = { path: desktopBase, source: 'desktop-config' };
        if (!found) {
            const hit = candidateDirs(platform, home, env, px).find(p => isComfyRoot(p, fs, px));
            if (hit) found = { path: hit, source: 'scan' };
        }
        if (!found) notes.push('No ComfyUI folder (with models/ and custom_nodes/) was found in the usual places');

        const desktop = !!found && !!desktopBase && px.resolve(found.path) === px.resolve(desktopBase);
        return {
            found: !!server || !!found,
            path: found?.path ?? null,
            version: server?.version ?? (found ? readVersionFromDisk(fs, found.path, px) : null),
            running: !!server,
            apiBase: server?.apiBase ?? null,
            source: found?.source ?? null,
            desktop,
            desktopNeedsFirstRun: !found && !server && desktopAppInstalled,
            gpu: server?.gpu ?? null,
            pythonPath: found ? findComfyPython(found.path, platform, fs, px) : null,
            managerAvailable,
            notes,
        };
    } catch (err) {
        return { ...NOT_FOUND, notes: [...notes, `Detection failed: ${err instanceof Error ? err.message : String(err)}`] };
    }
}

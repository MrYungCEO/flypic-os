/**
 * Installer engine (Node-only) — puts everything in the requirements manifest
 * into the user's ComfyUI:
 *
 *   1. models       resumable download → sha256 verify → atomic move into place
 *   2. custom nodes ComfyUI-Manager, else `git clone`, else a GitHub tarball; then pip deps
 *   3. workflows    written from FlyPic's own graph builders
 *   4. verify       restart ComfyUI if nodes changed, re-read /object_info
 *
 * Idempotent (a present file whose checksum is known-good is skipped), retried
 * with backoff, cancellable through an AbortSignal, and it reports everything
 * through `onEvent`. All I/O goes through `InstallerIO`, so tests run it against
 * an in-memory filesystem and a fake fetch — nothing here downloads on its own.
 */

import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import nodeFs from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import {
    FEATURES,
    REQUIREMENTS,
    isModelRequirement,
    requirementRelPath,
    requirementsFor,
    type CustomNodeRequirement,
    type FeatureId,
    type ModelRequirement,
    type Requirement,
    type RequirementKind,
    type WorkflowRequirement,
} from './requirements';
import type { VerifiedFile } from './setup-state';

// ── I/O seam ────────────────────────────────────────────────────────────────

export interface FileStat {
    size: number;
    mtimeMs: number;
    isDirectory: boolean;
}

export interface ExecResult {
    code: number | null;
    stdout: string;
    stderr: string;
    /** The program itself isn't installed (ENOENT). */
    notFound?: boolean;
}

export interface InstallerIO {
    stat(p: string): Promise<FileStat | null>;
    mkdirp(p: string): Promise<void>;
    rename(from: string, to: string): Promise<void>;
    /** rm -rf; a missing path is fine. */
    remove(p: string): Promise<void>;
    readFile(p: string): Promise<Uint8Array>;
    writeFile(p: string, data: Uint8Array | string): Promise<void>;
    openAppend(p: string): Promise<{ write(chunk: Uint8Array): Promise<void>; close(): Promise<void> }>;
    read(p: string): AsyncIterable<Uint8Array>;
    /** Free space on the volume holding `dir`; null when it can't be told. */
    freeBytes(dir: string): Promise<number | null>;
    fetch: typeof fetch;
    exec(cmd: string, args: string[], opts?: { cwd?: string; signal?: AbortSignal; timeoutMs?: number }): Promise<ExecResult>;
    sleep(ms: number, signal?: AbortSignal): Promise<void>;
    now(): number;
}

export function nodeIO(): InstallerIO {
    const fsp = nodeFs.promises;
    return {
        async stat(p) {
            try {
                const s = await fsp.stat(p);
                return { size: s.size, mtimeMs: s.mtimeMs, isDirectory: s.isDirectory() };
            } catch {
                return null;
            }
        },
        async mkdirp(p) { await fsp.mkdir(p, { recursive: true }); },
        async rename(from, to) { await fsp.rename(from, to); },
        async remove(p) { await fsp.rm(p, { recursive: true, force: true }); },
        async readFile(p) { return fsp.readFile(p); },
        async writeFile(p, data) { await fsp.writeFile(p, data); },
        async openAppend(p) {
            const handle = await fsp.open(p, 'a');
            return {
                async write(chunk) { await handle.write(chunk); },
                async close() { await handle.close(); },
            };
        },
        read(p) { return nodeFs.createReadStream(p, { highWaterMark: 4 * 1024 * 1024 }) as AsyncIterable<Uint8Array>; },
        async freeBytes(dir) {
            try {
                const s = await fsp.statfs(dir);
                return Number(s.bavail) * Number(s.bsize);
            } catch {
                return null;
            }
        },
        fetch: (...args) => fetch(...args),
        exec(cmd, args, opts = {}) {
            return new Promise((resolve) => {
                let stdout = '';
                let stderr = '';
                const tail = (s: string) => (s.length > 20_000 ? s.slice(-20_000) : s);
                const child = spawn(cmd, args, { cwd: opts.cwd, signal: opts.signal, timeout: opts.timeoutMs, windowsHide: true });
                child.stdout?.on('data', (d) => { stdout = tail(stdout + String(d)); });
                child.stderr?.on('data', (d) => { stderr = tail(stderr + String(d)); });
                child.on('error', (err: NodeJS.ErrnoException) => resolve({ code: null, stdout, stderr: stderr || err.message, notFound: err.code === 'ENOENT' }));
                child.on('close', (code) => resolve({ code, stdout, stderr }));
            });
        },
        sleep(ms, signal) {
            return new Promise((resolve) => {
                const timer = setTimeout(resolve, ms);
                signal?.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true });
            });
        },
        now: () => Date.now(),
    };
}

// ── Errors ──────────────────────────────────────────────────────────────────

export type InstallErrorCode =
    | 'cancelled' | 'disk_full' | 'auth_required' | 'not_found' | 'no_source' | 'checksum_mismatch'
    | 'network' | 'io' | 'node_install_failed' | 'deps_failed';

export class InstallError extends Error {
    constructor(public code: InstallErrorCode, message: string) {
        super(message);
        this.name = 'InstallError';
    }
}

/** Plain-language explanation of a failure, for the wizard. */
export function friendlyInstallError(code: InstallErrorCode, label: string, auth?: 'huggingface' | 'civitai'): string {
    switch (code) {
        case 'cancelled': return 'Setup was stopped. Your progress is saved — press the button again to pick up where it left off.';
        case 'disk_full': return `There isn't enough free disk space for “${label}”. Free up some space and try again.`;
        case 'auth_required': return auth === 'civitai'
            ? `“${label}” needs a free Civitai account. Add your Civitai API key below and try again.`
            : `“${label}” needs a free Hugging Face account. Accept the model's licence on huggingface.co, add your access token below and try again.`;
        case 'not_found': return `The download for “${label}” has moved. Please update FlyPic or contact support.`;
        case 'no_source': return `“${label}” can't be downloaded automatically yet.`;
        case 'checksum_mismatch': return `“${label}” arrived damaged. Try again — FlyPic will download it afresh.`;
        case 'network': return `The download of “${label}” kept dropping. Check your internet connection and try again — it will resume where it stopped.`;
        case 'node_install_failed': return `FlyPic couldn't add “${label}” to ComfyUI.`;
        case 'deps_failed': return `“${label}” was added, but its extra components didn't install.`;
        default: return `Something went wrong with “${label}”.`;
    }
}

function isAbort(err: unknown, signal?: AbortSignal): boolean {
    return !!signal?.aborted || (err instanceof Error && err.name === 'AbortError');
}

function toInstallError(err: unknown, signal?: AbortSignal): InstallError {
    if (err instanceof InstallError) return err;
    if (isAbort(err, signal)) return new InstallError('cancelled', 'Cancelled');
    const e = err as NodeJS.ErrnoException;
    if (e?.code === 'ENOSPC') return new InstallError('disk_full', 'No space left on the disk');
    if (e?.code && /^E[A-Z]+$/.test(e.code) && !['ECONNRESET', 'ETIMEDOUT', 'ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'EPIPE'].includes(e.code)) {
        return new InstallError('io', e.message);
    }
    return new InstallError('network', err instanceof Error ? err.message : String(err));
}

// ── Plan ────────────────────────────────────────────────────────────────────

export type PlanItemStatus =
    /** On disk with the right size (models) / folder present (nodes) / identical file (workflows). */
    | 'present'
    | 'missing'
    /** A partial or wrong-sized file, or a node pack whose dependencies didn't finish. Will be redone. */
    | 'incomplete'
    /** Missing and there is no known download source. */
    | 'unavailable';

export interface PlanItem {
    id: string;
    kind: RequirementKind;
    label: string;
    filename: string;
    targetSubdir: string;
    features: FeatureId[];
    sizeBytes: number;
    status: PlanItemStatus;
    optional: boolean;
    /** Bytes still to download (0 when present). */
    downloadBytes: number;
    auth?: 'huggingface' | 'civitai';
}

export interface PlanFeature {
    id: FeatureId;
    label: string;
    description: string;
    gpuTier: string;
    minVramGb: number;
    selected: boolean;
    /** Every non-optional item is on disk. */
    installed: boolean;
    /** Size of everything this feature still needs. */
    downloadBytes: number;
    needsAccount?: 'huggingface' | 'civitai';
    /** A required file has no download source yet. */
    unavailable: boolean;
}

export interface SetupPlan {
    comfyPath: string;
    features: PlanFeature[];
    /** Items for the selected features. */
    items: PlanItem[];
    totals: { items: number; present: number; missing: number; downloadBytes: number; freeBytes: number | null };
}

const PART_SUFFIX = '.flypic-part';
const NODE_PENDING_MARKER = '.flypic-pending';

function targetPath(comfyPath: string, r: Requirement): string {
    return path.join(comfyPath, ...r.targetSubdir.split('/'), r.filename);
}

/**
 * Detect & reuse (`reuseIfPresent`): the user's own copy in the target folder or
 * any `alsoIn` folder, whatever its size. Partial downloads live in `*.flypic-part`,
 * so a file under the real name is a finished one. Null when there is none.
 */
async function existingCopy(io: Pick<InstallerIO, 'stat'>, comfyPath: string, r: ModelRequirement): Promise<string | null> {
    if (!r.reuseIfPresent) return null;
    for (const dir of [r.targetSubdir, ...(r.alsoIn ?? [])]) {
        const p = path.join(comfyPath, ...dir.split('/'), r.filename);
        const st = await io.stat(p);
        if (st && !st.isDirectory && st.size > 0) return p;
    }
    return null;
}

async function inspectItem(io: InstallerIO, comfyPath: string, r: Requirement, loaded: ReadonlySet<string> | undefined, buildWorkflow: BuildWorkflow | undefined): Promise<PlanItem> {
    const dest = targetPath(comfyPath, r);
    const st = await io.stat(dest);
    let status: PlanItemStatus;
    let downloadBytes = 0;

    if (r.kind === 'custom_node') {
        const pending = st?.isDirectory ? await io.stat(path.join(dest, NODE_PENDING_MARKER)) : null;
        if (st?.isDirectory) status = pending ? 'incomplete' : 'present';
        // Installed under another folder name (e.g. by ComfyUI-Manager) still counts.
        else status = loaded && r.provides.every(c => loaded.has(c)) ? 'present' : 'missing';
    } else if (r.kind === 'workflow') {
        status = 'missing';
        if (st && !st.isDirectory) {
            const want = buildWorkflow ? renderWorkflow(r, buildWorkflow) : null;
            const have = Buffer.from(await io.readFile(dest)).toString('utf8');
            status = want === null || want === have ? 'present' : 'incomplete';
        }
    } else if (isModelRequirement(r) && (await existingCopy(io, comfyPath, r))) {
        status = 'present';
    } else {
        if (st && !st.isDirectory && st.size === r.sizeBytes) status = 'present';
        else if (!r.source) status = 'unavailable';
        else status = st ? 'incomplete' : 'missing';
        if (status !== 'present' && r.source) {
            const part = await io.stat(dest + PART_SUFFIX);
            downloadBytes = Math.max(0, r.sizeBytes - Math.min(part?.size ?? 0, r.sizeBytes));
        }
    }
    return {
        id: r.id, kind: r.kind, label: r.label, filename: r.filename, targetSubdir: r.targetSubdir, features: r.features,
        sizeBytes: r.sizeBytes, status, optional: !!r.optional, downloadBytes,
        ...(isModelRequirement(r) && r.auth ? { auth: r.auth } : {}),
    };
}

export async function buildPlan(opts: {
    comfyPath: string;
    features: readonly FeatureId[];
    manifest?: readonly Requirement[];
    io?: InstallerIO;
    /** Node classes the running ComfyUI reports (lets a node pack count as present under any folder name). */
    loadedNodeClasses?: ReadonlySet<string>;
    buildWorkflow?: BuildWorkflow;
}): Promise<SetupPlan> {
    const io = opts.io ?? nodeIO();
    const manifest = opts.manifest ?? REQUIREMENTS;
    const selected = new Set(opts.features);
    const all = await Promise.all(manifest.map(r => inspectItem(io, opts.comfyPath, r, opts.loadedNodeClasses, opts.buildWorkflow)));
    const items = all.filter(i => i.features.some(f => selected.has(f)));

    const features = FEATURES.filter(f => manifest.some(r => r.features.includes(f.id))).map((f): PlanFeature => {
        const mine = all.filter(i => i.features.includes(f.id));
        const required = mine.filter(i => !i.optional);
        return {
            id: f.id, label: f.label, description: f.description, gpuTier: f.gpuTier, minVramGb: f.minVramGb,
            selected: selected.has(f.id),
            installed: required.every(i => i.status === 'present'),
            downloadBytes: mine.reduce((a, i) => a + i.downloadBytes, 0),
            ...(f.needsAccount ? { needsAccount: f.needsAccount } : {}),
            unavailable: required.some(i => i.status === 'unavailable'),
        };
    });

    const present = items.filter(i => i.status === 'present').length;
    return {
        comfyPath: opts.comfyPath,
        features,
        items,
        totals: {
            items: items.length,
            present,
            missing: items.length - present,
            downloadBytes: items.reduce((a, i) => a + i.downloadBytes, 0),
            freeBytes: await io.freeBytes(opts.comfyPath),
        },
    };
}

// ── Events ──────────────────────────────────────────────────────────────────

export type InstallStep = 'check' | 'models' | 'nodes' | 'workflows' | 'verify';
export type ItemRunStatus = 'queued' | 'checking' | 'downloading' | 'installing' | 'done' | 'skipped' | 'failed';

export type InstallEvent =
    | { type: 'step'; step: InstallStep; label: string }
    | {
        type: 'item'; id: string; status: ItemRunStatus;
        receivedBytes?: number; totalBytes?: number; bytesPerSec?: number; attempt?: number;
        code?: InstallErrorCode; message?: string;
    }
    | { type: 'overall'; receivedBytes: number; totalBytes: number; percent: number; bytesPerSec: number; etaSec: number | null }
    | { type: 'log'; level: 'info' | 'warn' | 'error'; message: string };

export interface InstallFailure {
    id: string;
    label: string;
    code: InstallErrorCode;
    message: string;
    optional: boolean;
}

export interface FeatureVerification {
    id: FeatureId;
    ready: boolean;
    /** Plain-language reasons it isn't ready. */
    problems: string[];
}

export interface InstallResult {
    /** Nothing required failed and the run wasn't cancelled. */
    ok: boolean;
    cancelled: boolean;
    installed: string[];
    skipped: string[];
    failed: InstallFailure[];
    /** New node packs were added and ComfyUI still has to be restarted by the user. */
    restartRequired: boolean;
    /** null = ComfyUI wasn't running, so nothing could be checked. */
    verification: FeatureVerification[] | null;
}

export type BuildWorkflow = (modelId: string) => unknown;

export interface InstallOptions {
    comfyPath: string;
    /** Running ComfyUI server, or null when it's closed (downloads still work). */
    apiBase: string | null;
    features: readonly FeatureId[];
    manifest?: readonly Requirement[];
    io?: InstallerIO;
    signal?: AbortSignal;
    onEvent?: (ev: InstallEvent) => void;
    tokens?: { huggingface?: string; civitai?: string };
    /** Checksum cache (path relative to comfyPath → verified size/mtime/hash). */
    verified?: Record<string, VerifiedFile>;
    onVerified?: (relPath: string, file: VerifiedFile) => void;
    buildWorkflow?: BuildWorkflow;
    /** ComfyUI's Python, for custom-node dependencies. */
    pythonPath?: string | null;
    managerAvailable?: boolean;
    /** Model-level readiness check against the running ComfyUI (registry-backed in production). */
    verifyFeatures?: (features: readonly FeatureId[]) => Promise<FeatureVerification[]>;
    /** Extra attempts after the first failure of a download. */
    retries?: number;
    backoffMs?: readonly number[];
    /** Abort a download that receives nothing for this long, then retry. */
    stallTimeoutMs?: number;
    /** How long to wait for ComfyUI to come back after a restart. */
    restartWaitMs?: number;
}

// ── Models ──────────────────────────────────────────────────────────────────

async function sha256File(io: InstallerIO, file: string, signal: AbortSignal | undefined, onBytes?: (n: number) => void): Promise<string> {
    const hash = createHash('sha256');
    let seen = 0;
    for await (const chunk of io.read(file)) {
        if (signal?.aborted) throw new InstallError('cancelled', 'Cancelled');
        hash.update(chunk);
        seen += chunk.byteLength;
        onBytes?.(seen);
    }
    return hash.digest('hex');
}

function authHeader(r: ModelRequirement, tokens: InstallOptions['tokens']): Record<string, string> {
    if (!r.source) return {};
    const host = new URL(r.source).hostname;
    if (host.endsWith('huggingface.co') && tokens?.huggingface) return { Authorization: `Bearer ${tokens.huggingface}` };
    if (host.endsWith('civitai.com') && tokens?.civitai) return { Authorization: `Bearer ${tokens.civitai}` };
    return {};
}

interface RunContext {
    io: InstallerIO;
    opts: InstallOptions;
    emit: (ev: InstallEvent) => void;
    /** Called with the bytes that just landed on disk (drives the overall bar). */
    onBytes: (delta: number) => void;
}

/** True when the file at `dest` is the right size and its checksum is (now) known to be good. */
async function presentAndVerified(ctx: RunContext, r: ModelRequirement, dest: string): Promise<boolean> {
    const { io, opts } = ctx;
    const st = await io.stat(dest);
    if (!st || st.isDirectory || st.size !== r.sizeBytes) return false;
    if (!r.sha256) return true;
    const rel = requirementRelPath(r);
    const cached = opts.verified?.[rel];
    if (cached && cached.sha256 === r.sha256 && cached.size === st.size && cached.mtimeMs === st.mtimeMs) return true;
    // First time we see this file: hash it once and remember the answer.
    ctx.emit({ type: 'item', id: r.id, status: 'checking', receivedBytes: 0, totalBytes: st.size });
    const actual = await sha256File(io, dest, opts.signal, (n) => ctx.emit({ type: 'item', id: r.id, status: 'checking', receivedBytes: n, totalBytes: st.size }));
    if (actual !== r.sha256) {
        ctx.emit({ type: 'log', level: 'warn', message: `${r.filename} is on disk but doesn't match its checksum — downloading it again` });
        return false;
    }
    opts.onVerified?.(rel, { size: st.size, mtimeMs: st.mtimeMs, sha256: actual });
    return true;
}

async function downloadOnce(ctx: RunContext, r: ModelRequirement, part: string, attempt: number): Promise<void> {
    const { io, opts } = ctx;
    const partStat = await io.stat(part);
    let offset = partStat && !partStat.isDirectory ? partStat.size : 0;
    if (offset > r.sizeBytes) {
        await io.remove(part);
        offset = 0;
    }
    if (offset === r.sizeBytes) return; // The part is complete; only the checksum is left.

    const free = await io.freeBytes(path.dirname(part));
    const needed = r.sizeBytes - offset;
    if (free !== null && free < needed) throw new InstallError('disk_full', `Need ${needed} bytes, ${free} free`);

    // One controller for user-cancel and stall detection.
    const controller = new AbortController();
    const onAbort = () => controller.abort();
    opts.signal?.addEventListener('abort', onAbort, { once: true });
    let stalled = false;
    let stallTimer: ReturnType<typeof setTimeout> | undefined;
    const armStall = () => {
        clearTimeout(stallTimer);
        stallTimer = setTimeout(() => { stalled = true; controller.abort(); }, opts.stallTimeoutMs ?? 60_000);
    };

    let handle: Awaited<ReturnType<InstallerIO['openAppend']>> | null = null;
    try {
        armStall();
        const res = await io.fetch(r.source!, {
            headers: { ...(offset > 0 ? { Range: `bytes=${offset}-` } : {}), ...authHeader(r, opts.tokens) },
            redirect: 'follow',
            signal: controller.signal,
        });
        if (res.status === 401 || res.status === 403) throw new InstallError('auth_required', `HTTP ${res.status}`);
        if (res.status === 404 || res.status === 410) throw new InstallError('not_found', `HTTP ${res.status}`);
        if (res.status === 416) {
            // Our partial no longer lines up with the remote file: start over.
            await io.remove(part);
            throw new InstallError('network', 'Range not satisfiable; restarting');
        }
        if (!res.ok || !res.body) throw new InstallError('network', `HTTP ${res.status}`);
        if (offset > 0 && res.status !== 206) {
            // Server ignored the Range header and is sending the whole file.
            await io.remove(part);
            offset = 0;
        }

        handle = await io.openAppend(part);
        let received = offset;
        let lastEmit = 0;
        let windowStart = io.now();
        let windowBytes = 0;
        let speed = 0;
        for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
            armStall();
            await handle.write(chunk);
            received += chunk.byteLength;
            windowBytes += chunk.byteLength;
            ctx.onBytes(chunk.byteLength);
            const now = io.now();
            if (now - windowStart >= 1_000) {
                speed = (windowBytes * 1000) / (now - windowStart);
                windowStart = now;
                windowBytes = 0;
            }
            if (now - lastEmit >= 250) {
                lastEmit = now;
                ctx.emit({ type: 'item', id: r.id, status: 'downloading', receivedBytes: received, totalBytes: r.sizeBytes, bytesPerSec: speed, attempt });
            }
        }
        ctx.emit({ type: 'item', id: r.id, status: 'downloading', receivedBytes: received, totalBytes: r.sizeBytes, bytesPerSec: speed, attempt });
        if (received < r.sizeBytes) throw new InstallError('network', `Connection closed after ${received} of ${r.sizeBytes} bytes`);
    } catch (err) {
        if (stalled && !opts.signal?.aborted) throw new InstallError('network', 'The download stalled');
        throw toInstallError(err, opts.signal);
    } finally {
        clearTimeout(stallTimer);
        opts.signal?.removeEventListener('abort', onAbort);
        await handle?.close().catch(() => {});
    }
}

async function installModel(ctx: RunContext, r: ModelRequirement): Promise<'skipped' | 'installed'> {
    const { io, opts } = ctx;
    const dest = targetPath(opts.comfyPath, r);
    const part = dest + PART_SUFFIX;

    const reused = await existingCopy(io, opts.comfyPath, r);
    if (reused) {
        ctx.emit({ type: 'log', level: 'info', message: `Using the ${r.filename} already in ${path.relative(opts.comfyPath, path.dirname(reused)) || '.'}` });
        return 'skipped';
    }
    if (await presentAndVerified(ctx, r, dest)) return 'skipped';
    if (!r.source) throw new InstallError('no_source', 'No download source');

    await io.mkdirp(path.dirname(dest));
    const attempts = 1 + (opts.retries ?? 3);
    const backoff = opts.backoffMs ?? [2_000, 5_000, 15_000];
    let lastError: InstallError = new InstallError('network', 'Download failed');

    for (let attempt = 1; attempt <= attempts; attempt++) {
        if (opts.signal?.aborted) throw new InstallError('cancelled', 'Cancelled');
        try {
            await downloadOnce(ctx, r, part, attempt);

            const st = await io.stat(part);
            if (!st || st.size !== r.sizeBytes) {
                await io.remove(part);
                throw new InstallError('checksum_mismatch', `Expected ${r.sizeBytes} bytes, got ${st?.size ?? 0}`);
            }
            let sha: string | undefined;
            if (r.sha256) {
                ctx.emit({ type: 'item', id: r.id, status: 'checking', receivedBytes: 0, totalBytes: r.sizeBytes });
                sha = await sha256File(io, part, opts.signal, (n) => ctx.emit({ type: 'item', id: r.id, status: 'checking', receivedBytes: n, totalBytes: r.sizeBytes }));
                if (sha !== r.sha256) {
                    // A bad partial can never be resumed into a good file.
                    await io.remove(part);
                    throw new InstallError('checksum_mismatch', `sha256 ${sha} ≠ ${r.sha256}`);
                }
            }
            await io.rename(part, dest);
            const done = await io.stat(dest);
            if (sha && done) opts.onVerified?.(requirementRelPath(r), { size: done.size, mtimeMs: done.mtimeMs, sha256: sha });
            return 'installed';
        } catch (err) {
            lastError = toInstallError(err, opts.signal);
            const retryable = lastError.code === 'network' || lastError.code === 'checksum_mismatch';
            if (!retryable || attempt === attempts) throw lastError;
            ctx.emit({ type: 'log', level: 'warn', message: `${r.filename}: ${lastError.message} — retrying (${attempt}/${attempts - 1})` });
            await io.sleep(backoff[Math.min(attempt - 1, backoff.length - 1)] ?? 0, opts.signal);
        }
    }
    throw lastError;
}

// ── Custom nodes ────────────────────────────────────────────────────────────

/** Minimal tar reader (ustar + pax/GNU long names) — enough for a GitHub source archive. */
export function untar(tar: Uint8Array): { path: string; data: Uint8Array | null }[] {
    const out: { path: string; data: Uint8Array | null }[] = [];
    const text = (from: number, len: number, block: Uint8Array) => {
        const slice = block.subarray(from, from + len);
        const end = slice.indexOf(0);
        return Buffer.from(end >= 0 ? slice.subarray(0, end) : slice).toString('utf8');
    };
    let longName: string | null = null;
    for (let pos = 0; pos + 512 <= tar.length;) {
        const header = tar.subarray(pos, pos + 512);
        if (header.every(b => b === 0)) break;
        const size = parseInt(text(124, 12, header).trim() || '0', 8) || 0;
        const type = String.fromCharCode(header[156] || 48);
        const body = tar.subarray(pos + 512, pos + 512 + size);
        pos += 512 + Math.ceil(size / 512) * 512;

        if (type === 'x') {
            // pax header: "<len> path=<name>\n"
            const m = /\d+ path=([^\n]*)\n/.exec(Buffer.from(body).toString('utf8'));
            if (m) longName = m[1];
            continue;
        }
        if (type === 'L') { longName = text(0, size, body); continue; }
        if (type === 'g') continue;

        const prefix = text(345, 155, header);
        const name = longName ?? (prefix ? `${prefix}/${text(0, 100, header)}` : text(0, 100, header));
        longName = null;
        if (type === '5') out.push({ path: name, data: null });
        else if (type === '0' || type === '\0') out.push({ path: name, data: body });
        // Links and device nodes are skipped on purpose.
    }
    return out;
}

function githubRepo(url: string): { owner: string; repo: string } | null {
    const m = /^https:\/\/github\.com\/([^/]+)\/([^/]+?)(?:\.git)?\/?$/.exec(url);
    return m ? { owner: m[1], repo: m[2] } : null;
}

async function fetchNodeTarball(ctx: RunContext, r: CustomNodeRequirement, dir: string): Promise<void> {
    const { io, opts } = ctx;
    const gh = githubRepo(r.source);
    if (!gh) throw new InstallError('node_install_failed', 'Not a GitHub repository');
    const res = await io.fetch(`https://github.com/${gh.owner}/${gh.repo}/archive/${encodeURIComponent(r.ref)}.tar.gz`, { redirect: 'follow', signal: opts.signal });
    if (!res.ok) throw new InstallError(res.status === 404 ? 'not_found' : 'network', `HTTP ${res.status}`);
    const entries = untar(gunzipSync(Buffer.from(await res.arrayBuffer())));
    await io.mkdirp(dir);
    for (const entry of entries) {
        // Archives wrap everything in "<repo>-<ref>/": drop that, and refuse anything escaping the folder.
        const rel = path.posix.normalize(entry.path.split('/').slice(1).join('/'));
        if (!rel || rel === '.' || rel.startsWith('..') || path.posix.isAbsolute(rel)) continue;
        const dest = path.join(dir, ...rel.split('/'));
        if (entry.data === null) await io.mkdirp(dest);
        else {
            await io.mkdirp(path.dirname(dest));
            await io.writeFile(dest, entry.data);
        }
    }
}

async function installNodeDeps(ctx: RunContext, r: CustomNodeRequirement, dir: string): Promise<void> {
    const { io, opts } = ctx;
    const requirements = path.join(dir, 'requirements.txt');
    if (!(await io.stat(requirements))) return;
    if (!opts.pythonPath) {
        ctx.emit({ type: 'log', level: 'warn', message: `${r.filename}: couldn't find ComfyUI's Python, so its extra components were not installed. ComfyUI may finish this itself on its next start.` });
        return;
    }
    const args = ['-m', 'pip', 'install', '--disable-pip-version-check', '-r', requirements];
    let res = await io.exec(opts.pythonPath, args, { cwd: dir, signal: opts.signal, timeoutMs: 20 * 60_000 });
    if (res.code !== 0 && /No module named pip/i.test(res.stderr)) {
        // ComfyUI Desktop builds its venv with uv, which has no pip module.
        res = await io.exec('uv', ['pip', 'install', '--python', opts.pythonPath, '-r', requirements], { cwd: dir, signal: opts.signal, timeoutMs: 20 * 60_000 });
    }
    if (opts.signal?.aborted) throw new InstallError('cancelled', 'Cancelled');
    if (res.code !== 0) throw new InstallError('deps_failed', (res.stderr || res.stdout).trim().split('\n').slice(-3).join(' ') || 'pip failed');
}

async function installCustomNode(ctx: RunContext, r: CustomNodeRequirement, loaded: ReadonlySet<string> | undefined): Promise<'skipped' | 'installed'> {
    const { io, opts } = ctx;
    const dir = targetPath(opts.comfyPath, r);
    const marker = path.join(dir, NODE_PENDING_MARKER);
    const st = await io.stat(dir);

    if (st?.isDirectory && !(await io.stat(marker))) return 'skipped';
    if (!st && loaded && r.provides.every(c => loaded.has(c))) return 'skipped';

    if (!st) {
        let placed = false;
        // 1. ComfyUI-Manager (installs the dependencies into the right Python by itself).
        if (opts.apiBase && opts.managerAvailable) {
            const res = await io.fetch(`${opts.apiBase}/customnode/install/git_url`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ url: r.source }),
                signal: opts.signal,
            }).catch(() => null);
            // Disabled by default in Manager's security settings (403) — fall through to git.
            if (res?.ok && (await io.stat(dir))?.isDirectory) return 'installed';
        }
        await io.mkdirp(path.dirname(dir));
        const tmp = `${dir}.flypic-tmp`;
        await io.remove(tmp);
        // 2. git
        const git = await io.exec('git', ['clone', '--depth', '1', '--branch', r.ref, r.source, tmp], { signal: opts.signal, timeoutMs: 10 * 60_000 });
        if (opts.signal?.aborted) throw new InstallError('cancelled', 'Cancelled');
        if (git.code === 0) placed = true;
        else {
            // 3. No git on this machine (common on Windows), or the clone failed: plain download.
            ctx.emit({ type: 'log', level: 'info', message: `${r.filename}: ${git.notFound ? 'git is not installed' : 'git clone failed'} — downloading the archive instead` });
            await io.remove(tmp);
            try {
                await fetchNodeTarball(ctx, r, tmp);
                placed = true;
            } catch (err) {
                await io.remove(tmp);
                const e = toInstallError(err, opts.signal);
                throw e.code === 'cancelled' ? e : new InstallError('node_install_failed', e.message);
            }
        }
        if (placed) {
            await io.writeFile(path.join(tmp, NODE_PENDING_MARKER), 'FlyPic is still installing this add-on\n');
            await io.rename(tmp, dir);
        }
    }

    // Reached for a fresh install and for a re-run after dependencies failed.
    await installNodeDeps(ctx, r, dir);
    await io.remove(marker);
    return 'installed';
}

// ── Workflows ───────────────────────────────────────────────────────────────

function renderWorkflow(r: WorkflowRequirement, build: BuildWorkflow): string {
    const modelId = r.source.replace(/^flypic:workflow\//, '');
    return `${JSON.stringify(build(modelId), null, 2)}\n`;
}

async function installWorkflow(ctx: RunContext, r: WorkflowRequirement): Promise<'skipped' | 'installed'> {
    const { io, opts } = ctx;
    if (!opts.buildWorkflow) return 'skipped';
    const dest = targetPath(opts.comfyPath, r);
    const want = renderWorkflow(r, opts.buildWorkflow);
    const st = await io.stat(dest);
    if (st && !st.isDirectory && Buffer.from(await io.readFile(dest)).toString('utf8') === want) return 'skipped';
    await io.mkdirp(path.dirname(dest));
    await io.writeFile(dest, want);
    return 'installed';
}

// ── ComfyUI refresh ─────────────────────────────────────────────────────────

/** Node classes the running ComfyUI has loaded; null when it can't be reached. */
export async function fetchLoadedNodeClasses(io: Pick<InstallerIO, 'fetch'>, apiBase: string, signal?: AbortSignal): Promise<Set<string> | null> {
    try {
        const res = await io.fetch(`${apiBase}/object_info`, { cache: 'no-store', signal: signal ?? AbortSignal.timeout(30_000) });
        if (!res.ok) return null;
        return new Set(Object.keys((await res.json()) as Record<string, unknown>));
    } catch {
        return null;
    }
}

async function comfyIsUp(io: InstallerIO, apiBase: string): Promise<boolean> {
    return io.fetch(`${apiBase}/system_stats`, { cache: 'no-store', signal: AbortSignal.timeout(3_000) }).then(r => r.ok, () => false);
}

/** Ask ComfyUI-Manager to restart ComfyUI and wait for it to come back. */
async function restartComfy(ctx: RunContext, apiBase: string): Promise<boolean> {
    const { io, opts } = ctx;
    const res = await io.fetch(`${apiBase}/manager/reboot`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(10_000),
    }).catch(() => null); // The connection usually drops mid-response — that's the restart happening.
    if (res && !res.ok) return false; // 403: Manager's security level forbids it.

    const deadline = io.now() + (opts.restartWaitMs ?? 180_000);
    await io.sleep(3_000, opts.signal);
    while (io.now() < deadline && !opts.signal?.aborted) {
        if (await comfyIsUp(io, apiBase)) return true;
        await io.sleep(2_000, opts.signal);
    }
    return false;
}

// ── Run ─────────────────────────────────────────────────────────────────────

export async function runInstall(opts: InstallOptions): Promise<InstallResult> {
    const io = opts.io ?? nodeIO();
    const emit = (ev: InstallEvent) => { try { opts.onEvent?.(ev); } catch { /* a listener must never break the install */ } };
    const items = requirementsFor(opts.features, opts.manifest ?? REQUIREMENTS);
    const result: InstallResult = { ok: false, cancelled: false, installed: [], skipped: [], failed: [], restartRequired: false, verification: null };

    emit({ type: 'step', step: 'check', label: 'Checking what’s already there' });
    let loaded = opts.apiBase ? await fetchLoadedNodeClasses(io, opts.apiBase, opts.signal) : null;
    const plan = await buildPlan({ comfyPath: opts.comfyPath, features: opts.features, manifest: opts.manifest, io, loadedNodeClasses: loaded ?? undefined, buildWorkflow: opts.buildWorkflow });
    for (const item of items) emit({ type: 'item', id: item.id, status: 'queued' });

    // Overall bar = bytes still to download for this run.
    const totalBytes = plan.totals.downloadBytes;
    let receivedBytes = 0;
    let lastOverall = 0;
    const startedAt = io.now();
    const emitOverall = (force = false) => {
        const now = io.now();
        if (!force && now - lastOverall < 500) return;
        lastOverall = now;
        const elapsed = Math.max(1, now - startedAt) / 1000;
        const bytesPerSec = receivedBytes / elapsed;
        const left = Math.max(0, totalBytes - receivedBytes);
        emit({
            type: 'overall', receivedBytes, totalBytes,
            percent: totalBytes > 0 ? Math.min(100, (receivedBytes / totalBytes) * 100) : 100,
            bytesPerSec,
            etaSec: bytesPerSec > 0 && left > 0 ? Math.round(left / bytesPerSec) : left === 0 ? 0 : null,
        });
    };
    const ctx: RunContext = { io, opts, emit, onBytes: (d) => { receivedBytes += d; emitOverall(); } };

    let nodesChanged = false;
    const run = async (r: Requirement, fn: () => Promise<'skipped' | 'installed'>) => {
        if (opts.signal?.aborted) throw new InstallError('cancelled', 'Cancelled');
        emit({ type: 'item', id: r.id, status: r.kind === 'custom_node' || r.kind === 'workflow' ? 'installing' : 'checking' });
        try {
            const outcome = await fn();
            (outcome === 'installed' ? result.installed : result.skipped).push(r.id);
            if (outcome === 'installed' && r.kind === 'custom_node') nodesChanged = true;
            emit({ type: 'item', id: r.id, status: outcome === 'installed' ? 'done' : 'skipped' });
        } catch (err) {
            const e = toInstallError(err, opts.signal);
            if (e.code === 'cancelled') throw e;
            const message = friendlyInstallError(e.code, r.label, isModelRequirement(r) ? r.auth : undefined);
            result.failed.push({ id: r.id, label: r.label, code: e.code, message, optional: !!r.optional });
            emit({ type: 'item', id: r.id, status: 'failed', code: e.code, message });
            emit({ type: 'log', level: 'error', message: `${r.id}: ${e.code} — ${e.message}` });
            // A full disk won't get better for the next file; stop instead of failing every item.
            if (e.code === 'disk_full') throw e;
        }
    };

    try {
        emit({ type: 'step', step: 'models', label: 'Downloading models' });
        emitOverall(true);
        for (const r of items) if (isModelRequirement(r)) await run(r, () => installModel(ctx, r));
        emitOverall(true);

        emit({ type: 'step', step: 'nodes', label: 'Adding ComfyUI add-ons' });
        for (const r of items) if (r.kind === 'custom_node') await run(r, () => installCustomNode(ctx, r, loaded ?? undefined));

        emit({ type: 'step', step: 'workflows', label: 'Adding FlyPic workflows' });
        for (const r of items) if (r.kind === 'workflow') await run(r, () => installWorkflow(ctx, r));

        emit({ type: 'step', step: 'verify', label: 'Making sure everything works' });
        if (opts.apiBase && (await comfyIsUp(io, opts.apiBase))) {
            if (nodesChanged) {
                // New node packs only load when ComfyUI starts.
                const restarted = opts.managerAvailable ? await restartComfy(ctx, opts.apiBase) : false;
                result.restartRequired = !restarted;
                emit({ type: 'log', level: 'info', message: restarted ? 'ComfyUI restarted to load the new add-ons' : 'ComfyUI must be restarted to load the new add-ons' });
            }
            // Re-reading /object_info also makes ComfyUI rescan its model folders.
            loaded = await fetchLoadedNodeClasses(io, opts.apiBase, opts.signal);
            if (loaded && !result.restartRequired) {
                for (const r of items) {
                    if (r.kind !== 'custom_node' || result.failed.some(f => f.id === r.id)) continue;
                    const missing = r.provides.filter(c => !loaded!.has(c));
                    if (!missing.length) continue;
                    const message = `“${r.label}” was added but ComfyUI didn't load it. Restart ComfyUI and press Re-check.`;
                    result.failed.push({ id: r.id, label: r.label, code: 'node_install_failed', message, optional: !!r.optional });
                    emit({ type: 'item', id: r.id, status: 'failed', code: 'node_install_failed', message });
                }
            }
            if (opts.verifyFeatures && !result.restartRequired) result.verification = await opts.verifyFeatures(opts.features).catch(() => null);
        } else {
            if (nodesChanged) result.restartRequired = false; // It isn't running: the next start loads them.
            emit({ type: 'log', level: 'info', message: 'ComfyUI is not running, so the final check was skipped' });
        }
    } catch (err) {
        const e = toInstallError(err, opts.signal);
        if (e.code === 'cancelled') {
            result.cancelled = true;
            emit({ type: 'log', level: 'info', message: 'Setup cancelled' });
        } else if (e.code !== 'disk_full') {
            throw err;
        }
    }

    result.ok = !result.cancelled && !result.failed.some(f => !f.optional);
    return result;
}

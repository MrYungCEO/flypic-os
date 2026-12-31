/**
 * Server-side video trim: download the source, cut it with ffmpeg, store the
 * MP4 in the user's object storage and add it to their library (a `video`
 * Generation row, model "video-trim", 0 credits, no provider key).
 *
 * Needs an `ffmpeg` binary: `FFMPEG_PATH` if set, else `ffmpeg` on PATH. The
 * production image installs it (see Dockerfile, runtime stage).
 *
 * Every side effect goes through `TrimDeps`, so tests drive the whole flow
 * with fakes and never spawn a real encode.
 */

import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
    buildProbeArgs,
    buildTrimArgs,
    clampToSource,
    copyResultAcceptable,
    formatClock,
    isTrustedStorageUrl,
    parseFfmpegDuration,
    roundSec,
    trimOutputPath,
    TRIM_MAX_SOURCE_BYTES,
    type TrimMode,
    type TrimRequest,
} from './video-trim';

export interface FfmpegRun {
    code: number | null;
    stderr: string;
    /** spawn failed because the binary is missing. */
    missing?: boolean;
}

export interface SourceGeneration {
    id: string;
    imageUrl: string;
    prompt: string;
    projectId: string | null;
}

export interface TrimDeps {
    runFfmpeg: (args: string[]) => Promise<FfmpegRun>;
    /** Download `url` into `dest`; throws a TrimError on HTTP / size problems. */
    download: (url: string, dest: string) => Promise<void>;
    putObject: (pathname: string, body: Buffer) => Promise<{ url: string }>;
    findGenerationById: (userId: string, id: string) => Promise<SourceGeneration | null>;
    findGenerationByUrl: (userId: string, url: string) => Promise<SourceGeneration | null>;
    createGeneration: (data: {
        userId: string;
        prompt: string;
        imageUrl: string;
        projectId: string | null;
        processingMs: number;
    }) => Promise<{ id: string; createdAt: Date }>;
    makeTempDir: () => Promise<string>;
    readFile: (p: string) => Promise<Buffer>;
    removeDir: (p: string) => Promise<void>;
    now: () => number;
    env: Record<string, string | undefined>;
}

export interface TrimmedItem {
    id: string;
    url: string;
    type: 'video';
    prompt: string;
    /** Length of the new clip (seconds, probed from the output when possible). */
    durationSec: number;
    startSec: number;
    endSec: number;
    sourceDurationSec: number | null;
    sourceId: string | null;
    /** `copy` = stream copy (no quality loss); `reencode` = frame-accurate H.264. */
    mode: TrimMode;
    createdAt: string;
}

export type TrimOutcome =
    | { ok: true; item: TrimmedItem }
    | { ok: false; status: number; code: string; error: string };

export class TrimError extends Error {
    constructor(public status: number, public code: string, message: string) {
        super(message);
        this.name = 'TrimError';
    }
}

function fail(status: number, code: string, error: string): TrimOutcome {
    return { ok: false, status, code, error };
}

async function probeDuration(deps: TrimDeps, file: string): Promise<number | null> {
    // `ffmpeg -i x` with no output always exits 1; the duration is on stderr.
    const r = await deps.runFfmpeg(buildProbeArgs(file));
    if (r.missing) throw new TrimError(503, 'ffmpeg_unavailable', 'Video trimming is not available on this server (ffmpeg missing).');
    return parseFfmpegDuration(r.stderr);
}

async function runPass(deps: TrimDeps, input: string, output: string, startSec: number, endSec: number, mode: TrimMode): Promise<boolean> {
    const r = await deps.runFfmpeg(buildTrimArgs({ input, output, startSec, endSec, mode }));
    if (r.missing) throw new TrimError(503, 'ffmpeg_unavailable', 'Video trimming is not available on this server (ffmpeg missing).');
    if (r.code !== 0) {
        console.warn(`[video-trim] ffmpeg ${mode} pass failed (code ${r.code}): ${r.stderr.slice(-400)}`);
        return false;
    }
    return true;
}

export async function trimVideo(userId: string, req: TrimRequest, deps: TrimDeps = defaultTrimDeps()): Promise<TrimOutcome> {
    const started = deps.now();

    // 1. Resolve the source to a URL we are allowed to fetch.
    let source: SourceGeneration | null = null;
    let sourceUrl: string;
    if (req.source.kind === 'library') {
        source = await deps.findGenerationById(userId, req.source.id);
        if (!source) return fail(404, 'not_found', 'That video is not in your library.');
        sourceUrl = source.imageUrl;
    } else {
        sourceUrl = req.source.url;
        source = await deps.findGenerationByUrl(userId, sourceUrl);
        if (!source && !isTrustedStorageUrl(sourceUrl, deps.env)) {
            return fail(400, 'source_not_allowed', 'Only videos from your FlyPic library or uploads can be trimmed. Upload the video first.');
        }
    }

    let dir: string | null = null;
    try {
        dir = await deps.makeTempDir();
        const input = path.join(dir, 'source');
        await deps.download(sourceUrl, input);

        // 2. Clamp the range to the real length.
        const sourceDurationSec = await probeDuration(deps, input);
        const range = clampToSource(req.startSec, req.endSec, sourceDurationSec);
        if (!range.ok) return fail(400, 'bad_range', range.error);
        const requested = roundSec(range.endSec - range.startSec);

        // 3. Fast stream copy first; fall back to a frame-accurate re-encode
        //    when the copy fails or keyframe snapping changed the length.
        let mode: TrimMode = 'reencode';
        let outFile = path.join(dir, 'out-reencode.mp4');
        let outDuration: number | null = null;
        if (!req.precise) {
            const copyFile = path.join(dir, 'out-copy.mp4');
            if (await runPass(deps, input, copyFile, range.startSec, range.endSec, 'copy')) {
                const d = await probeDuration(deps, copyFile);
                if (copyResultAcceptable(requested, d)) {
                    mode = 'copy';
                    outFile = copyFile;
                    outDuration = d;
                }
            }
        }
        if (mode === 'reencode') {
            if (!(await runPass(deps, input, outFile, range.startSec, range.endSec, 'reencode'))) {
                return fail(422, 'trim_failed', "Couldn't trim this video — the file may be damaged or in an unsupported format.");
            }
            outDuration = await probeDuration(deps, outFile);
        }

        // 4. Store + add to the library.
        const body = await deps.readFile(outFile);
        if (!body.length) return fail(422, 'trim_failed', "Couldn't trim this video — ffmpeg produced an empty file.");
        const stored = await deps.putObject(trimOutputPath(userId, deps.now()), body);
        const durationSec = outDuration ?? requested;
        const label = `Trimmed ${formatClock(range.startSec)}–${formatClock(range.endSec)} (${durationSec.toFixed(1)}s)`;
        const basePrompt = source?.prompt?.trim();
        const prompt = (basePrompt ? `${label} · ${basePrompt}` : label).slice(0, 1000);
        const row = await deps.createGeneration({
            userId,
            prompt,
            imageUrl: stored.url,
            projectId: source?.projectId ?? null,
            processingMs: deps.now() - started,
        });

        return {
            ok: true,
            item: {
                id: row.id,
                url: stored.url,
                type: 'video',
                prompt,
                durationSec,
                startSec: range.startSec,
                endSec: range.endSec,
                sourceDurationSec,
                sourceId: source?.id ?? null,
                mode,
                createdAt: row.createdAt.toISOString(),
            },
        };
    } catch (err) {
        if (err instanceof TrimError) return fail(err.status, err.code, err.message);
        console.error('[video-trim] failed:', err);
        return fail(500, 'trim_failed', 'Trimming failed — please try again.');
    } finally {
        if (dir) await deps.removeDir(dir).catch(() => {});
    }
}

// ─── Real dependencies ───────────────────────────────────────────

export function ffmpegBinary(env: Record<string, string | undefined> = process.env): string {
    return env.FFMPEG_PATH?.trim() || 'ffmpeg';
}

const FFMPEG_TIMEOUT_MS = 180_000;
const STDERR_CAP = 64 * 1024;

export function spawnFfmpeg(args: string[], bin = ffmpegBinary()): Promise<FfmpegRun> {
    return new Promise((resolve) => {
        let stderr = '';
        let settled = false;
        const done = (r: FfmpegRun) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            resolve(r);
        };
        const child = spawn(bin, args, { stdio: ['ignore', 'ignore', 'pipe'] });
        const timer = setTimeout(() => {
            child.kill('SIGKILL');
            done({ code: null, stderr: `${stderr}\n[timeout after ${FFMPEG_TIMEOUT_MS}ms]` });
        }, FFMPEG_TIMEOUT_MS);
        child.stderr?.on('data', (chunk: Buffer) => {
            if (stderr.length < STDERR_CAP) stderr += chunk.toString('utf8');
        });
        child.on('error', (err: NodeJS.ErrnoException) => done({ code: null, stderr: String(err?.message ?? err), missing: err?.code === 'ENOENT' }));
        child.on('close', (code) => done({ code, stderr }));
    });
}

async function downloadToFile(url: string, dest: string): Promise<void> {
    const res = await fetch(url, { redirect: 'follow' });
    if (!res.ok || !res.body) throw new TrimError(422, 'source_unreachable', `Couldn't download the video (HTTP ${res.status}).`);
    const declared = Number(res.headers.get('content-length'));
    if (Number.isFinite(declared) && declared > TRIM_MAX_SOURCE_BYTES) {
        throw new TrimError(413, 'source_too_large', `The video is too large to trim (limit ${TRIM_MAX_SOURCE_BYTES / 1024 / 1024} MB).`);
    }
    const chunks: Buffer[] = [];
    let total = 0;
    const reader = res.body.getReader();
    for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > TRIM_MAX_SOURCE_BYTES) {
            await reader.cancel().catch(() => {});
            throw new TrimError(413, 'source_too_large', `The video is too large to trim (limit ${TRIM_MAX_SOURCE_BYTES / 1024 / 1024} MB).`);
        }
        chunks.push(Buffer.from(value));
    }
    await writeFile(dest, Buffer.concat(chunks));
}

const GEN_SELECT = { id: true, imageUrl: true, prompt: true, projectId: true } as const;

export function defaultTrimDeps(): TrimDeps {
    return {
        runFfmpeg: (args) => spawnFfmpeg(args),
        download: downloadToFile,
        putObject: async (pathname, body) => {
            const { put } = await import('@/lib/storage');
            return put(pathname, body, { access: 'public', contentType: 'video/mp4' });
        },
        findGenerationById: async (userId, id) => {
            const { prisma } = await import('@/lib/db');
            return prisma.generation.findFirst({ where: { id, userId, type: 'video' }, select: GEN_SELECT });
        },
        findGenerationByUrl: async (userId, url) => {
            const { prisma } = await import('@/lib/db');
            return prisma.generation.findFirst({
                where: { userId, type: 'video', OR: [{ imageUrl: url }, { originalUrl: url }] },
                select: GEN_SELECT,
            });
        },
        createGeneration: async (d) => {
            const { prisma } = await import('@/lib/db');
            return prisma.generation.create({
                data: {
                    userId: d.userId,
                    prompt: d.prompt,
                    imageUrl: d.imageUrl,
                    type: 'video',
                    model: 'video-trim',
                    creditsUsed: 0,
                    // Generation.duration is processing time in ms (not playback length).
                    duration: d.processingMs,
                    projectId: d.projectId,
                    isPublic: false,
                },
                select: { id: true, createdAt: true },
            });
        },
        makeTempDir: () => mkdtemp(path.join(tmpdir(), 'flypic-trim-')),
        readFile: (p) => readFile(p),
        removeDir: (p) => rm(p, { recursive: true, force: true }),
        now: () => Date.now(),
        env: process.env,
    };
}

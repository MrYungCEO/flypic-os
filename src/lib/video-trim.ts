/**
 * Video trim — pure, side-effect-free core shared by POST /api/video/trim,
 * the `trim_video` MCP tool and their tests.
 *
 * Trimming is plain ffmpeg on the app server (no AI provider, no BYOK key,
 * no credits). The flow that uses this lives in `video-trim-service.ts`:
 *   1. parseTrimRequest()   → validated { source, startSec, endSec, precise }
 *   2. buildTrimArgs('copy') → fast stream copy (cuts snap to keyframes)
 *   3. if the copy drifted from the requested length, failed, or the caller
 *      asked for `precise`, buildTrimArgs('reencode') → frame-accurate H.264.
 */

/** Shortest clip we will produce (seconds). */
export const TRIM_MIN_LENGTH_SEC = 0.5;
/** Longest clip we will produce (seconds) — generous; the source is capped by size anyway. */
export const TRIM_MAX_LENGTH_SEC = 600;
/** Largest source we download for trimming. */
export const TRIM_MAX_SOURCE_BYTES = 200 * 1024 * 1024;
/**
 * How far a stream-copied clip may be off the requested length before we
 * redo it as a frame-accurate re-encode. Keyframe snapping usually adds a
 * little at the front; >0.25s would break a tight model duration limit.
 */
export const TRIM_COPY_TOLERANCE_SEC = 0.25;

export type TrimSource = { kind: 'url'; url: string } | { kind: 'library'; id: string };

export interface TrimRequest {
    source: TrimSource;
    startSec: number;
    endSec: number;
    /** Force a frame-accurate re-encode (skip the stream-copy attempt). */
    precise: boolean;
}

export type TrimParseResult = { ok: true; value: TrimRequest } | { ok: false; error: string };

function num(v: unknown): number | null {
    if (typeof v === 'number') return Number.isFinite(v) ? v : null;
    if (typeof v === 'string' && v.trim() !== '') {
        const n = Number(v);
        return Number.isFinite(n) ? n : null;
    }
    return null;
}

/** Round to milliseconds so float noise never leaks into the ffmpeg command. */
export function roundSec(n: number): number {
    return Math.round(n * 1000) / 1000;
}

/**
 * Validate a trim request body. Accepts `sourceUrl` or `libraryId`
 * (aliases: `url`, `generationId`, `id`), plus `startSec` / `endSec`
 * (aliases: `start` / `end`). Returns a user-facing error on bad input.
 */
export function parseTrimRequest(body: unknown): TrimParseResult {
    if (!body || typeof body !== 'object') return { ok: false, error: 'Send a JSON body with sourceUrl (or libraryId), startSec and endSec.' };
    const b = body as Record<string, unknown>;
    const rawUrl = b.sourceUrl ?? b.url;
    const rawId = b.libraryId ?? b.generationId ?? b.id;
    const url = typeof rawUrl === 'string' ? rawUrl.trim() : '';
    const id = typeof rawId === 'string' ? rawId.trim() : '';

    if (url && id) return { ok: false, error: 'Pass either sourceUrl or libraryId, not both.' };
    if (!url && !id) return { ok: false, error: 'Pick a video to trim (sourceUrl or libraryId).' };

    let source: TrimSource;
    if (url) {
        let parsed: URL;
        try {
            parsed = new URL(url);
        } catch {
            return { ok: false, error: 'sourceUrl is not a valid URL.' };
        }
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
            return { ok: false, error: 'sourceUrl must be an http(s) URL.' };
        }
        source = { kind: 'url', url: parsed.toString() };
    } else {
        if (id.length > 128 || !/^[A-Za-z0-9_-]+$/.test(id)) return { ok: false, error: 'libraryId is not valid.' };
        source = { kind: 'library', id };
    }

    const start = num(b.startSec ?? b.start);
    const end = num(b.endSec ?? b.end);
    if (start == null) return { ok: false, error: 'startSec must be a number of seconds.' };
    if (end == null) return { ok: false, error: 'endSec must be a number of seconds.' };
    if (start < 0) return { ok: false, error: 'startSec cannot be negative.' };
    if (end <= start) return { ok: false, error: 'endSec must be after startSec.' };
    const length = end - start;
    if (length < TRIM_MIN_LENGTH_SEC) return { ok: false, error: `The trimmed clip must be at least ${TRIM_MIN_LENGTH_SEC}s long.` };
    if (length > TRIM_MAX_LENGTH_SEC) return { ok: false, error: `The trimmed clip can be at most ${TRIM_MAX_LENGTH_SEC}s long.` };

    return {
        ok: true,
        value: { source, startSec: roundSec(start), endSec: roundSec(end), precise: b.precise === true },
    };
}

/**
 * Clamp a parsed range to the real source length (when known). Returns an
 * error when the start is past the end of the video.
 */
export function clampToSource(
    startSec: number,
    endSec: number,
    sourceDurationSec: number | null,
): { ok: true; startSec: number; endSec: number } | { ok: false; error: string } {
    if (sourceDurationSec == null || !Number.isFinite(sourceDurationSec) || sourceDurationSec <= 0) {
        return { ok: true, startSec, endSec };
    }
    if (startSec >= sourceDurationSec - TRIM_MIN_LENGTH_SEC / 2) {
        return { ok: false, error: `Start is past the end of the video (it is ${sourceDurationSec.toFixed(1)}s long).` };
    }
    const end = Math.min(endSec, sourceDurationSec);
    if (end - startSec < TRIM_MIN_LENGTH_SEC) {
        return { ok: false, error: `The trimmed clip must be at least ${TRIM_MIN_LENGTH_SEC}s long.` };
    }
    return { ok: true, startSec, endSec: roundSec(end) };
}

export type TrimMode = 'copy' | 'reencode';

/**
 * ffmpeg argv for one trim pass. `-ss` before `-i` (input seek: fast), then
 * `-t <length>` so the output length is explicit in both modes.
 *   copy     — no re-encode; cut snaps to the keyframe at/before start.
 *   reencode — H.264/AAC, yuv420p, frame-accurate; what providers accept.
 * Both write a +faststart MP4 (moov up front, so it streams in <video>).
 */
export function buildTrimArgs(opts: { input: string; output: string; startSec: number; endSec: number; mode: TrimMode }): string[] {
    const start = roundSec(opts.startSec);
    const length = roundSec(opts.endSec - opts.startSec);
    const head = ['-hide_banner', '-nostdin', '-loglevel', 'error', '-y', '-ss', String(start), '-i', opts.input, '-t', String(length)];
    // First video stream + first audio stream if there is one ("?" = optional).
    const maps = ['-map', '0:v:0', '-map', '0:a:0?'];
    const codecs =
        opts.mode === 'copy'
            ? ['-c', 'copy', '-avoid_negative_ts', 'make_zero']
            : ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k'];
    return [...head, ...maps, ...codecs, '-movflags', '+faststart', '-f', 'mp4', opts.output];
}

/** argv that makes ffmpeg print the container duration of `input` (to stderr) and exit. */
export function buildProbeArgs(input: string): string[] {
    return ['-hide_banner', '-nostdin', '-i', input];
}

/** "Duration: 00:01:02.50," from ffmpeg's stderr → 62.5 (null when absent / N/A). */
export function parseFfmpegDuration(stderr: string): number | null {
    const m = stderr.match(/Duration:\s*(\d+):(\d{2}):(\d{2}(?:\.\d+)?)/);
    if (!m) return null;
    const total = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
    return Number.isFinite(total) && total > 0 ? roundSec(total) : null;
}

/** True when a stream-copied clip is close enough to the requested length to keep. */
export function copyResultAcceptable(requestedSec: number, actualSec: number | null): boolean {
    if (actualSec == null) return false;
    return Math.abs(actualSec - requestedSec) <= TRIM_COPY_TOLERANCE_SEC;
}

const PRIVATE_HOST = /^(localhost|0\.0\.0\.0|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|\[?::1\]?$|.*\.local$|.*\.internal$)/i;

function hostOf(u: string | undefined | null): string | null {
    if (!u) return null;
    try {
        return new URL(u).hostname.toLowerCase();
    } catch {
        return null;
    }
}

/**
 * Whether the server may download `url` for trimming without it being one of
 * the user's own library rows: our own object storage (public base, S3
 * endpoint or its bucket subdomain, Tigris) or legacy Vercel Blob. Never a
 * private / LAN host.
 */
export function isTrustedStorageUrl(url: string, env: Record<string, string | undefined> = process.env): boolean {
    let u: URL;
    try {
        u = new URL(url);
    } catch {
        return false;
    }
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    const host = u.hostname.toLowerCase();
    if (!host || PRIVATE_HOST.test(host)) return false;
    if (host.endsWith('.public.blob.vercel-storage.com')) return true;
    if (host === 'fly.storage.tigris.dev' || host.endsWith('.fly.storage.tigris.dev') || host.endsWith('.t3.storage.dev')) return true;
    for (const base of [env.S3_PUBLIC_BASE_URL, env.S3_ENDPOINT, env.AWS_ENDPOINT_URL_S3]) {
        const h = hostOf(base);
        if (h && (host === h || host.endsWith(`.${h}`))) return true;
    }
    return false;
}

/** Storage key for a trimmed clip. */
export function trimOutputPath(userId: string, now = Date.now(), rand = Math.random().toString(36).slice(2, 8)): string {
    const safeUser = userId.replace(/[^A-Za-z0-9_-]/g, '_');
    return `uploads/${safeUser}/trims/${now}-${rand}.mp4`;
}

/** "0:07.5" style label used in the library prompt and UI. */
export function formatClock(sec: number): string {
    const s = Math.max(0, sec);
    const m = Math.floor(s / 60);
    const rest = s - m * 60;
    const secStr = rest.toFixed(1).padStart(4, '0');
    return `${m}:${secStr}`;
}

/**
 * Longest reference clip that fits a model. `combinedMaxSec` is a limit on
 * reference length + generated output length (Wan 3.0 rejects
 * "reference + output duration exceeds limit"); `maxDurationSec` limits the
 * reference alone. Returns null when nothing is known.
 */
export function referenceFitSec(cap: { maxDurationSec?: number; combinedMaxSec?: number } | null | undefined, outputSec?: number | null): number | null {
    if (!cap) return null;
    const limits: number[] = [];
    if (cap.maxDurationSec != null) limits.push(cap.maxDurationSec);
    if (cap.combinedMaxSec != null) {
        const out = outputSec != null && Number.isFinite(outputSec) && outputSec > 0 ? outputSec : 0;
        limits.push(cap.combinedMaxSec - out);
    }
    if (!limits.length) return null;
    const fit = Math.min(...limits);
    return fit > 0 ? roundSec(fit) : null;
}

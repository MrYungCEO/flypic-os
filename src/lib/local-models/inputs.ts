/**
 * Getting user inputs into ComfyUI's input folder (server-only).
 *
 * Every file is renamed to flypic_<uuid>.<ext> — the only shape the graph
 * builders accept — so a request can never point a loader at arbitrary files.
 * Videos/audio are ffprobe'd so the UI knows whether a clip has a soundtrack
 * (VHS_LoadVideo's audio output throws on silent files).
 */

import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { comfy } from './comfyui/client';
import type { LocalAssetRef } from './minimax-h3/spec';
import { isValidMediaName, localMediaPath } from './storage';

const execFileAsync = promisify(execFile);

const EXT_BY_MIME: Record<string, string> = {
    'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/bmp': 'bmp',
    'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov', 'video/x-matroska': 'mkv',
    'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/wave': 'wav',
    'audio/flac': 'flac', 'audio/x-flac': 'flac', 'audio/ogg': 'ogg', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/aac': 'aac',
};
const KIND_BY_EXT: Record<string, LocalAssetRef['kind']> = {
    png: 'image', jpg: 'image', jpeg: 'image', webp: 'image', gif: 'image', bmp: 'image',
    mp4: 'video', webm: 'video', mov: 'video', mkv: 'video',
    mp3: 'audio', wav: 'audio', flac: 'audio', ogg: 'audio', m4a: 'audio', aac: 'audio',
};
const MAX_BYTES: Record<LocalAssetRef['kind'], number> = {
    image: 30 * 1024 * 1024,
    audio: 80 * 1024 * 1024,
    video: 400 * 1024 * 1024,
};
// Remote inputs (e.g. picking a past generation as a start frame).
const ALLOWED_REMOTE_HOSTS = [/\.public\.blob\.vercel-storage\.com$/i, /^replicate\.delivery$/i, /\.replicate\.delivery$/i];

export class InputError extends Error {}

export function detectKind(filename: string, mime: string): { kind: LocalAssetRef['kind']; ext: string } {
    const fromName = filename.split('.').pop()?.toLowerCase() ?? '';
    const ext = KIND_BY_EXT[fromName] ? (fromName === 'jpeg' ? 'jpg' : fromName) : EXT_BY_MIME[mime.split(';')[0].trim().toLowerCase()];
    if (!ext || !KIND_BY_EXT[ext]) throw new InputError(`Unsupported file type (${mime || filename})`);
    return { kind: KIND_BY_EXT[ext], ext };
}

async function probe(filePath: string): Promise<{ hasAudio: boolean; duration?: number; width?: number; height?: number } | null> {
    try {
        const { stdout } = await execFileAsync('ffprobe', [
            '-v', 'error', '-show_entries', 'stream=codec_type,width,height:format=duration', '-of', 'json', filePath,
        ], { timeout: 20_000 });
        const info = JSON.parse(stdout) as { streams?: { codec_type?: string; width?: number; height?: number }[]; format?: { duration?: string } };
        const duration = Number(info.format?.duration);
        const video = (info.streams ?? []).find(s => s.codec_type === 'video' && s.width && s.height);
        return {
            ...(video ? { width: video.width, height: video.height } : {}),
            hasAudio: (info.streams ?? []).some(s => s.codec_type === 'audio'),
            duration: Number.isFinite(duration) ? Math.round(duration * 100) / 100 : undefined,
        };
    } catch {
        return null; // ffprobe missing or unreadable file — the UI falls back to defaults
    }
}

/**
 * Give a silent video a silent audio track (video stream copied, into .mkv so
 * any codec fits). VHS_LoadVideo can evaluate its lazy audio output even when
 * it's unconnected, and on a track-less file that ffmpeg failure escapes the
 * node and kills ComfyUI's prompt worker thread.
 */
async function addSilentTrack(src: string): Promise<Buffer | null> {
    const out = `${src}.silent.mkv`;
    try {
        await execFileAsync('ffmpeg', [
            '-v', 'error', '-y', '-i', src, '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo',
            '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-c:a', 'aac', '-shortest', out,
        ], { timeout: 120_000 });
        return await fs.readFile(out);
    } catch (err) {
        console.warn('[local-models] could not add a silent track:', err instanceof Error ? err.message : err);
        return null;
    } finally {
        await fs.unlink(out).catch(() => {});
    }
}

export async function ingestInput(data: Buffer, originalName: string, mime: string): Promise<LocalAssetRef> {
    const detected = detectKind(originalName, mime);
    const { kind } = detected;
    let { ext } = detected;
    if (data.byteLength === 0) throw new InputError('The file is empty');
    if (data.byteLength > MAX_BYTES[kind]) {
        throw new InputError(`That ${kind} is too large (max ${Math.round(MAX_BYTES[kind] / 1024 / 1024)} MB)`);
    }
    const id = randomUUID().replace(/-/g, '');

    let meta: { hasAudio: boolean; duration?: number; width?: number; height?: number } | null = null;
    if (kind !== 'image') {
        const tmp = path.join(os.tmpdir(), `flypic_${id}.${ext}`);
        await fs.writeFile(tmp, data);
        try {
            meta = await probe(tmp);
            if (kind === 'video' && meta?.hasAudio === false) {
                const remuxed = await addSilentTrack(tmp);
                if (remuxed) {
                    data = remuxed;
                    ext = 'mkv';
                    mime = 'video/x-matroska';
                }
            }
        } finally {
            await fs.unlink(tmp).catch(() => {});
        }
    }
    const name = `flypic_${id}.${ext}`;

    const uploaded = await comfy.uploadInput(new Blob([new Uint8Array(data)], { type: mime || 'application/octet-stream' }), name);
    // /upload/image can rename on collision; uuids make that practically impossible, but trust the server.
    const finalName = uploaded.subfolder ? `${uploaded.subfolder}/${uploaded.name}` : uploaded.name;
    return {
        name: finalName,
        kind,
        hasAudio: kind === 'video' ? meta?.hasAudio : kind === 'audio' ? true : undefined,
        duration: meta?.duration,
        ...(kind === 'video' && meta?.width && meta?.height ? { width: meta.width, height: meta.height } : {}),
        originalName: originalName.slice(0, 200),
    };
}

// ── Chunked uploads ──────────────────────────────────────────────────────────
// Next's proxy (middleware) buffers at most 10 MB of a request body, so large
// inputs (reference videos) arrive as sequential raw chunks and are assembled
// in a temp file. The offset check makes a resent chunk a no-op.

const UPLOAD_ID_RE = /^[a-z0-9-]{8,64}$/i;
const PART_PREFIX = 'flypic-upload-';
const PART_TTL_MS = 60 * 60 * 1000;

function partPath(uploadId: string): string {
    if (!UPLOAD_ID_RE.test(uploadId)) throw new InputError('Invalid upload id');
    return path.join(os.tmpdir(), `${PART_PREFIX}${uploadId}.part`);
}

async function sweepStaleParts() {
    const dir = os.tmpdir();
    const names = await fs.readdir(dir).catch(() => [] as string[]);
    await Promise.all(names.filter(n => n.startsWith(PART_PREFIX)).map(async (n) => {
        const p = path.join(dir, n);
        const st = await fs.stat(p).catch(() => null);
        if (st && Date.now() - st.mtimeMs > PART_TTL_MS) await fs.unlink(p).catch(() => {});
    }));
}

/**
 * Append one chunk at `offset`. Returns the assembled asset after the final
 * chunk, otherwise null.
 */
export async function appendUploadChunk(params: {
    uploadId: string;
    offset: number;
    total: number;
    chunk: Buffer;
    name: string;
    mime: string;
}): Promise<LocalAssetRef | null> {
    const { uploadId, offset, total, chunk } = params;
    const { kind } = detectKind(params.name, params.mime);
    if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(total) || offset < 0 || total <= 0 || offset + chunk.byteLength > total) {
        throw new InputError('Invalid chunk range');
    }
    if (total > MAX_BYTES[kind]) {
        throw new InputError(`That ${kind} is too large (max ${Math.round(MAX_BYTES[kind] / 1024 / 1024)} MB)`);
    }
    const file = partPath(uploadId);
    if (offset === 0) {
        void sweepStaleParts();
        await fs.writeFile(file, chunk);
    } else {
        const size = (await fs.stat(file).catch(() => null))?.size;
        if (size === undefined) throw new InputError('Upload expired — try again');
        if (size === offset) await fs.appendFile(file, chunk);
        else if (size !== offset + chunk.byteLength) throw new InputError('Upload chunks arrived out of order — try again');
        // size === offset + chunk: this chunk was already applied (a resend).
    }
    if (offset + chunk.byteLength < total) return null;

    try {
        return await ingestInput(await fs.readFile(file), params.name, params.mime);
    } finally {
        await fs.unlink(file).catch(() => {});
    }
}

/** Resolve a data: URL, an allow-listed https URL, or a local /api/local/media path into bytes. */
export async function readRemoteInput(source: string): Promise<{ data: Buffer; name: string; mime: string }> {
    const dataUrl = /^data:([^;,]+)(;base64)?,([\s\S]*)$/.exec(source);
    if (dataUrl) {
        const [, mime, b64, payload] = dataUrl;
        const data = b64 ? Buffer.from(payload, 'base64') : Buffer.from(decodeURIComponent(payload));
        return { data, name: `upload.${EXT_BY_MIME[mime] ?? 'bin'}`, mime };
    }

    const localMedia = /^\/api\/local\/media\/([^/?#]+)$/.exec(source);
    if (localMedia && isValidMediaName(localMedia[1])) {
        const data = await fs.readFile(localMediaPath(localMedia[1]));
        const ext = localMedia[1].split('.').pop()!.toLowerCase();
        return { data, name: localMedia[1], mime: ext === 'mp4' ? 'video/mp4' : `image/${ext}` };
    }

    let url: URL;
    try { url = new URL(source); } catch { throw new InputError('Unsupported input URL'); }
    if (url.protocol !== 'https:' || !ALLOWED_REMOTE_HOSTS.some(re => re.test(url.hostname))) {
        throw new InputError('Only uploaded files or Flypic library items can be used as inputs');
    }
    const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
    if (!res.ok) throw new InputError(`Could not fetch the input (${res.status})`);
    const data = Buffer.from(await res.arrayBuffer());
    return { data, name: path.basename(url.pathname) || 'input', mime: res.headers.get('content-type') || '' };
}

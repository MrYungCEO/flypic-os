/**
 * Browser-side helpers for local (ComfyUI) generation: upload inputs, submit a
 * job, and follow it over SSE (falling back to polling if the stream drops).
 */

import type { LocalAssetRef } from './minimax-h3/spec';

export type LocalJobStatus = 'queued' | 'running' | 'saving' | 'completed' | 'failed' | 'cancelled';

/** Mirror of the server's LocalJobSnapshot (kept structural to stay client-safe). */
export interface LocalJobView {
    id: string;
    modelId: string;
    status: LocalJobStatus;
    stage: string;
    progress: number;
    step?: { value: number; max: number };
    queuePosition?: number;
    createdAt: number;
    startedAt?: number;
    finishedAt?: number;
    samplingStartedAt?: number;
    firstStepAt?: number;
    stepAt?: number;
    /** Finished jobs: GPU time, finishedAt − startedAt. */
    renderMs?: number;
    summary: {
        prompt: string; mode: string; width: number; height: number; frames: number; aspectRatio: string;
        /** Final size when the output is upscaled. */
        upscale?: { width: number; height: number; method: string };
    };
    seed: number;
    result?: {
        url: string; generationId?: string; storage: 'blob' | 'disk'; width: number; height: number; frames: number; seed: number;
        /** Image models: every image of the batch (`url` is the first). */
        images?: { url: string; generationId?: string }[];
    };
    error?: string;
}

export class LocalGenerationError extends Error {
    readonly local = true;
    constructor(message: string, public job?: LocalJobView) {
        super(message);
        this.name = 'LocalGenerationError';
    }
}

const TERMINAL: LocalJobStatus[] = ['completed', 'failed', 'cancelled'];

function newRequestId(): string {
    return typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

async function readError(res: Response, fallback: string): Promise<string> {
    const body = await res.json().catch(() => null);
    return (body && (body.error as string)) || fallback;
}

// Next's proxy truncates request bodies over 10 MB; bigger files go up in raw chunks.
const CHUNK_BYTES = 8 * 1024 * 1024;

async function uploadInChunks(file: File): Promise<LocalAssetRef> {
    const uploadId = newRequestId();
    for (let offset = 0; offset < file.size; offset += CHUNK_BYTES) {
        const chunk = file.slice(offset, offset + CHUNK_BYTES);
        let res: Response | null = null;
        // A resent chunk is a no-op server-side, so transient network drops are safe to retry.
        for (let attempt = 0; attempt < 3 && !res; attempt++) {
            try {
                res = await fetch('/api/local/upload/chunk', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/octet-stream',
                        'x-upload-id': uploadId,
                        'x-chunk-offset': String(offset),
                        'x-upload-total': String(file.size),
                        'x-file-name': encodeURIComponent(file.name || 'upload'),
                        'x-file-type': file.type,
                    },
                    body: chunk,
                });
            } catch (err) {
                if (attempt === 2) throw err;
                await new Promise(r => setTimeout(r, 1000 * (attempt + 1)));
            }
        }
        if (!res!.ok) throw new LocalGenerationError(await readError(res!, 'Upload failed'));
        const body = await res!.json() as { done: boolean; asset?: LocalAssetRef };
        if (body.done && body.asset) return body.asset;
    }
    throw new LocalGenerationError('Upload failed');
}

export async function uploadLocalFile(file: File): Promise<LocalAssetRef> {
    if (file.size > CHUNK_BYTES) return uploadInChunks(file);
    const form = new FormData();
    form.append('file', file, file.name);
    const res = await fetch('/api/local/upload', { method: 'POST', body: form });
    if (!res.ok) throw new LocalGenerationError(await readError(res, 'Upload failed'));
    return (await res.json()).asset as LocalAssetRef;
}

/** data: URLs, Flypic library URLs, or /api/local/media paths. */
export async function uploadLocalUrl(url: string, name?: string): Promise<LocalAssetRef> {
    if (url.startsWith('data:')) {
        // Send bytes, not base64 JSON: smaller, and large frames get chunked.
        const blob = await (await fetch(url)).blob();
        const ext = blob.type.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
        return uploadLocalFile(new File([blob], name || `frame.${ext}`, { type: blob.type }));
    }
    const res = await fetch('/api/local/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, name }),
    });
    if (!res.ok) throw new LocalGenerationError(await readError(res, 'Could not use that image'));
    return (await res.json()).asset as LocalAssetRef;
}

export async function cancelLocalJob(jobId: string): Promise<void> {
    await fetch(`/api/generate/local/${jobId}`, { method: 'DELETE' }).catch(() => {});
}

/**
 * Stop a local generation via POST /api/local/cancel. Without a jobId (the submit
 * hasn't returned yet) the server stops whatever local job is active.
 */
export async function stopLocalGeneration(jobId?: string | null): Promise<LocalJobView | null> {
    try {
        const res = await fetch('/api/local/cancel', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(jobId ? { jobId } : {}),
        });
        return res.ok ? ((await res.json()).job as LocalJobView | null) : null;
    } catch {
        return null;
    }
}

function followJob(jobId: string, onUpdate: (job: LocalJobView) => void, signal?: AbortSignal): Promise<LocalJobView> {
    return new Promise((resolve, reject) => {
        let settled = false;
        let pollTimer: ReturnType<typeof setInterval> | null = null;
        let source: EventSource | null = null;

        const done = (job: LocalJobView) => {
            if (settled) return;
            settled = true;
            source?.close();
            if (pollTimer) clearInterval(pollTimer);
            resolve(job);
        };
        const handle = (job: LocalJobView) => {
            if (settled) return;
            onUpdate(job);
            if (TERMINAL.includes(job.status)) done(job);
        };
        const poll = async () => {
            try {
                const res = await fetch(`/api/generate/local/${jobId}`, { cache: 'no-store' });
                if (res.status === 404) {
                    settled = true;
                    if (pollTimer) clearInterval(pollTimer);
                    reject(new LocalGenerationError('The local job was lost (was the server restarted?)'));
                    return;
                }
                if (res.ok) handle((await res.json()).job);
            } catch { /* transient */ }
        };
        const startPolling = () => {
            if (pollTimer || settled) return;
            pollTimer = setInterval(poll, 1500);
            void poll();
        };

        if (signal?.aborted) {
            settled = true;
            reject(new LocalGenerationError('Generation was cancelled'));
            return;
        }
        signal?.addEventListener('abort', () => {
            if (settled) return;
            settled = true;
            source?.close();
            if (pollTimer) clearInterval(pollTimer);
            reject(new LocalGenerationError('Generation was cancelled'));
        });

        if (typeof EventSource === 'undefined') {
            startPolling();
            return;
        }
        source = new EventSource(`/api/generate/local/${jobId}/events`);
        source.addEventListener('job', (ev) => {
            try { handle(JSON.parse((ev as MessageEvent).data)); } catch { /* ignore malformed */ }
        });
        source.onerror = () => {
            // Stream closed (normally after the terminal event) or dropped: poll from here.
            source?.close();
            if (!settled) startPolling();
        };
    });
}

/**
 * Re-attach to a job that is already running (e.g. after a page reload) and
 * resolve with the completed job. Throws like runLocalGeneration.
 */
export async function followLocalJob(jobId: string, onUpdate: (job: LocalJobView) => void, signal?: AbortSignal): Promise<LocalJobView> {
    const final = await followJob(jobId, onUpdate, signal);
    if (final.status !== 'completed' || !final.result) {
        throw new LocalGenerationError(final.error || `Generation ${final.status}`, final);
    }
    return final;
}

/**
 * Submit a local generation and resolve with the completed job.
 * Throws LocalGenerationError on validation, failure or cancellation.
 */
export async function runLocalGeneration(params: {
    modelId: string;
    request: unknown;
    onUpdate: (job: LocalJobView) => void;
    signal?: AbortSignal;
}): Promise<LocalJobView> {
    const res = await fetch('/api/generate/local', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // Idempotency key: a browser-level resend of this POST must not queue a second render.
        body: JSON.stringify({ modelId: params.modelId, request: params.request, clientRequestId: newRequestId() }),
    });
    if (!res.ok) throw new LocalGenerationError(await readError(res, 'Local generation failed to start'));
    const { job } = (await res.json()) as { job: LocalJobView };
    // Stopped while the submit was in flight: make sure the render doesn't keep going.
    if (params.signal?.aborted) {
        await cancelLocalJob(job.id);
        throw new LocalGenerationError('Generation was cancelled', job);
    }
    params.onUpdate(job);

    const final = await followJob(job.id, params.onUpdate, params.signal);
    if (final.status !== 'completed' || !final.result) {
        throw new LocalGenerationError(final.error || `Generation ${final.status}`, final);
    }
    return final;
}

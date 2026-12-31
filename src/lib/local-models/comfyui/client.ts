/**
 * Minimal ComfyUI HTTP client (server-only).
 *
 * Generic over models: queue an API-format graph, upload inputs, read history,
 * fetch outputs, cancel. Model-specific graph building lives beside each model.
 */

import { comfyUrl } from '../config';

export class ComfyUIError extends Error {
    constructor(message: string, public status?: number, public details?: unknown) {
        super(message);
        this.name = 'ComfyUIError';
    }
}

async function comfyFetch(pathname: string, init?: RequestInit & { timeoutMs?: number }): Promise<Response> {
    const { timeoutMs = 30_000, ...rest } = init ?? {};
    try {
        return await fetch(`${comfyUrl()}${pathname}`, {
            ...rest,
            cache: 'no-store',
            signal: rest.signal ?? AbortSignal.timeout(timeoutMs),
        });
    } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        throw new ComfyUIError(`ComfyUI is unreachable at ${comfyUrl()} (${reason})`, 503);
    }
}

async function comfyJson<T>(pathname: string, init?: RequestInit & { timeoutMs?: number }): Promise<T> {
    const res = await comfyFetch(pathname, init);
    const text = await res.text();
    let body: unknown = undefined;
    try { body = text ? JSON.parse(text) : undefined; } catch { /* non-JSON error page */ }
    if (!res.ok) {
        throw new ComfyUIError(`ComfyUI ${pathname} failed (${res.status})`, res.status, body ?? text.slice(0, 500));
    }
    return body as T;
}

export type ObjectInfo = Record<string, {
    input?: { required?: Record<string, unknown[]>; optional?: Record<string, unknown[]> };
    output?: string[];
}>;

export interface ComfyOutputFile {
    filename: string;
    subfolder: string;
    type: string;
    format?: string;
    fullpath?: string;
}

export interface ComfyHistoryEntry {
    prompt?: unknown[];
    outputs?: Record<string, { gifs?: ComfyOutputFile[]; images?: ComfyOutputFile[]; videos?: ComfyOutputFile[]; audio?: ComfyOutputFile[] }>;
    status?: {
        status_str?: 'success' | 'error' | string;
        completed?: boolean;
        messages?: [string, Record<string, unknown>][];
    };
}

export interface QueueResult {
    prompt_id: string;
    number: number;
    node_errors?: Record<string, unknown>;
}

export const comfy = {
    async systemStats(timeoutMs = 3_000) {
        return comfyJson<{ system: Record<string, unknown>; devices: { name: string; vram_total: number; vram_free: number }[] }>(
            '/system_stats', { timeoutMs });
    },

    async objectInfo(nodeClass?: string, timeoutMs = 15_000): Promise<ObjectInfo> {
        return comfyJson<ObjectInfo>(nodeClass ? `/object_info/${encodeURIComponent(nodeClass)}` : '/object_info', { timeoutMs });
    },

    async queuePrompt(graph: unknown, clientId: string, extra?: Record<string, unknown>): Promise<QueueResult> {
        const res = await comfyFetch('/prompt', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ prompt: graph, client_id: clientId, ...(extra ? { extra_data: extra } : {}) }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok || !body?.prompt_id) {
            // ComfyUI returns {error:{message,details}, node_errors:{id:{errors:[...]}}} on validation failure.
            throw new ComfyUIError(describeQueueError(body) || `ComfyUI rejected the workflow (${res.status})`, res.status, body);
        }
        return body as QueueResult;
    },

    async history(promptId: string): Promise<ComfyHistoryEntry | null> {
        const body = await comfyJson<Record<string, ComfyHistoryEntry>>(`/history/${encodeURIComponent(promptId)}`);
        return body?.[promptId] ?? null;
    },

    async queue(): Promise<{ queue_running: unknown[][]; queue_pending: unknown[][] }> {
        return comfyJson('/queue', { timeoutMs: 5_000 });
    },

    /** Cancel a prompt whether it's running or still pending. */
    async cancel(promptId: string): Promise<void> {
        const res = await comfyFetch(`/api/jobs/${encodeURIComponent(promptId)}/cancel`, { method: 'POST' });
        if (res.ok) return;
        // Older ComfyUI: dequeue + interrupt.
        await comfyFetch('/queue', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ delete: [promptId] }),
        });
        await comfyFetch('/interrupt', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ prompt_id: promptId }),
        });
    },

    /** Upload a file into ComfyUI's input folder (works for images, video and audio). */
    async uploadInput(data: Blob, filename: string): Promise<{ name: string; subfolder: string; type: string }> {
        const form = new FormData();
        form.append('image', data, filename);
        form.append('type', 'input');
        form.append('overwrite', 'true');
        return comfyJson('/upload/image', { method: 'POST', body: form, timeoutMs: 120_000 });
    },

    async fetchOutput(file: ComfyOutputFile): Promise<Response> {
        const qs = new URLSearchParams({ filename: file.filename, subfolder: file.subfolder || '', type: file.type || 'output' });
        const res = await comfyFetch(`/view?${qs}`, { timeoutMs: 120_000 });
        if (!res.ok) throw new ComfyUIError(`ComfyUI /view failed for ${file.filename} (${res.status})`, res.status);
        return res;
    },
};

function describeQueueError(body: unknown): string | undefined {
    if (!body || typeof body !== 'object') return undefined;
    const b = body as { error?: { message?: string; details?: string }; node_errors?: Record<string, { class_type?: string; errors?: { message?: string; details?: string }[] }> };
    const parts: string[] = [];
    if (b.error?.message) parts.push(b.error.message + (b.error.details ? `: ${b.error.details}` : ''));
    for (const [id, ne] of Object.entries(b.node_errors ?? {})) {
        for (const e of ne.errors ?? []) parts.push(`${ne.class_type ?? 'node'} #${id}: ${e.message}${e.details ? ` (${e.details})` : ''}`);
    }
    return parts.length ? parts.join('; ') : undefined;
}

/** Pick the primary media output of a finished prompt (prefers the muxed -audio mp4). */
export function pickOutputFile(entry: ComfyHistoryEntry, preferNodeId?: string): ComfyOutputFile | null {
    const outputs = entry.outputs ?? {};
    const ordered = preferNodeId && outputs[preferNodeId]
        ? [outputs[preferNodeId], ...Object.entries(outputs).filter(([k]) => k !== preferNodeId).map(([, v]) => v)]
        : Object.values(outputs);
    for (const out of ordered) {
        const files = [...(out.gifs ?? []), ...(out.videos ?? []), ...(out.images ?? [])];
        if (!files.length) continue;
        const videos = files.filter(f => /\.(mp4|webm|mov|mkv)$/i.test(f.filename));
        const muxed = videos.find(f => /-audio\.(mp4|webm|mov|mkv)$/i.test(f.filename));
        return muxed ?? videos[videos.length - 1] ?? files[files.length - 1];
    }
    return null;
}

/** Every image a SaveImage node wrote, in batch order (a batch of N = N files). */
export function pickImageOutputs(entry: ComfyHistoryEntry, nodeId: string): ComfyOutputFile[] {
    return (entry.outputs?.[nodeId]?.images ?? []).filter(f => (f.type || 'output') === 'output' && /\.(png|jpe?g|webp)$/i.test(f.filename));
}

/** Extract the error text ComfyUI recorded for a failed prompt. */
export function historyError(entry: ComfyHistoryEntry): string | undefined {
    for (const [type, data] of entry.status?.messages ?? []) {
        if (type === 'execution_error') {
            const d = data as { exception_message?: string; node_type?: string };
            return `${d.node_type ? `${d.node_type}: ` : ''}${(d.exception_message || 'execution error').trim()}`;
        }
        if (type === 'execution_interrupted') return 'Generation was cancelled';
    }
    return undefined;
}

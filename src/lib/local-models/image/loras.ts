/**
 * Which allowlisted LoRAs this ComfyUI can actually load (server-only).
 *
 * ComfyUI lists every file in models/loras, including half-downloaded ones, and
 * only fails when a graph tries to read the missing tensors. The experimental
 * model listing reports file sizes, so a LoRA counts as installed only when its
 * size matches the size its safetensors header declares (`LocalImageLora.bytes`).
 */

import { comfyUrl } from '../config';
import { LOCAL_IMAGE_MODEL_SPECS } from './catalog';
import { findLora, type LocalImageModelSpec, type LocalImageRequest } from './spec';

export interface LocalLoraStatus {
    id: string;
    label: string;
    hint: string;
    trigger?: string;
    defaultStrength: number;
    installed: boolean;
    /** Plain-language reason when not installed. */
    problem?: string;
}

let cache: { at: number; sizes: Map<string, number> } | null = null;
const CACHE_MS = 30_000;

async function loraSizes(fresh = false): Promise<Map<string, number>> {
    if (!fresh && cache && Date.now() - cache.at < CACHE_MS) return cache.sizes;
    const res = await fetch(`${comfyUrl()}/experiment/models/loras`, { cache: 'no-store', signal: AbortSignal.timeout(5_000) });
    if (!res.ok) throw new Error(`ComfyUI model listing failed (${res.status})`);
    const rows = (await res.json()) as { name?: unknown; size?: unknown }[];
    const sizes = new Map<string, number>();
    for (const r of rows) {
        if (typeof r.name === 'string' && typeof r.size === 'number') sizes.set(r.name, r.size);
    }
    cache = { at: Date.now(), sizes };
    return sizes;
}

function statusFor(spec: LocalImageModelSpec, sizes: Map<string, number>): LocalLoraStatus[] {
    return spec.loras.map((l) => {
        const size = sizes.get(l.file);
        const problem = size === undefined
            ? 'Not installed on this machine'
            : size < l.bytes
                ? `Incomplete download (${Math.round(size / 1e6)} of ${Math.round(l.bytes / 1e6)} MB) — re-download ${l.file}`
                : undefined;
        return {
            id: l.id, label: l.label, hint: l.hint, trigger: l.trigger, defaultStrength: l.defaultStrength,
            installed: !problem, problem,
        };
    });
}

/** Per model: every allowlisted LoRA with whether it can be used right now. */
export async function localImageLoraStatus(opts: { fresh?: boolean } = {}): Promise<Record<string, LocalLoraStatus[]>> {
    const sizes = await loraSizes(opts.fresh);
    return Object.fromEntries(LOCAL_IMAGE_MODEL_SPECS.map(spec => [spec.modelId, statusFor(spec, sizes)]));
}

/**
 * Async check run before queueing: a request naming a broken LoRA gets a clear
 * 400 instead of a ComfyUI "tensor extends past the end of the file" failure.
 */
export async function preflightLocalImageRequest(spec: LocalImageModelSpec, req: LocalImageRequest): Promise<string[]> {
    const lora = findLora(spec, req.lora?.id);
    if (!lora || (req.lora?.strength ?? 0) <= 0) return [];
    let sizes: Map<string, number>;
    try {
        sizes = await loraSizes();
    } catch {
        return []; // Listing unavailable: let ComfyUI be the judge.
    }
    const status = statusFor(spec, sizes).find(s => s.id === lora.id);
    return status?.installed ? [] : [`Style “${lora.label}” can’t be used: ${status?.problem ?? 'not installed'}`];
}

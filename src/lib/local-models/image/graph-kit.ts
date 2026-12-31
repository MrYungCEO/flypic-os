/**
 * Shared pieces of the local image graph builders (pure, no I/O).
 *
 * Every image graph ends the same way — SamplerCustomAdvanced → VAEDecode →
 * SaveImage — so the job manager's progress mapping (which follows
 * SamplerCustomAdvanced steps) works for all of them, and a batch comes back as
 * several PNGs on the one SaveImage node.
 */

import type { BuiltGraph, ComfyGraph, ComfyLink, StageSpec } from '../minimax-h3/graph';
import { addImageUpscale } from '../upscale/graph';
import type { ImageUpscaleRequest } from '../upscale/spec';
import { LOCAL_IMAGE_BASIC_SCHEDULERS, type LocalImageModelSpec, type LocalImageRequest } from './spec';

export type { BuiltGraph, ComfyGraph, ComfyLink, StageSpec };

export function createGraph() {
    const graph: ComfyGraph = {};
    /** Per-node progress labels for the job manager (filled by the upscale helpers). */
    const stages: Record<string, StageSpec> = {};
    let nextId = 1;
    const add = (class_type: string, inputs: Record<string, unknown>, title?: string): string => {
        const id = String(nextId++);
        graph[id] = { class_type, inputs, ...(title ? { _meta: { title } } : {}) };
        return id;
    };
    return { graph, add, stages };
}

export type AddNode = ReturnType<typeof createGraph>['add'];

export function randomImageSeed(): number {
    // RandomNoise accepts up to 2^64; stay inside JS's safe-integer range.
    return Math.floor(Math.random() * 2 ** 48);
}

/** The request's seed, or a fresh one for -1. */
export function resolveSeed(req: LocalImageRequest): number {
    return req.seed >= 0 ? req.seed : randomImageSeed();
}

/** Only ever the allowlisted file for the request's LoRA id (never a request string). */
export function loraFile(spec: LocalImageModelSpec, req: LocalImageRequest): { file: string; strength: number } | null {
    if (!req.lora || req.lora.strength <= 0) return null;
    const lora = spec.loras.find(l => l.id === req.lora!.id);
    return lora ? { file: lora.file, strength: req.lora.strength } : null;
}

/** Validated names only; unknown ones fall back rather than reaching ComfyUI. */
export function samplingNames(spec: LocalImageModelSpec, req: LocalImageRequest): { sampler: string; scheduler: string } {
    return {
        sampler: spec.samplers.includes(req.sampler) ? req.sampler : spec.presets.standard.sampler,
        scheduler: spec.schedulers.includes(req.scheduler) ? req.scheduler : spec.presets.standard.scheduler,
    };
}

/** What an upscaling image graph needs besides the sampling pieces. */
export interface ImageUpscaleContext {
    upscale: ImageUpscaleRequest;
    stages: Record<string, StageSpec>;
    width: number;
    height: number;
    /** The (LoRA-patched) model — "Add real detail" re-samples with it. */
    model: ComfyLink;
    scheduler: string;
    baseSteps: number;
    /** Flow-matching model (Krea 2, FLUX.2) — see ImageDetailContext.flow. */
    flow: boolean;
    /** Builds the tile guider from DETAIL_TILE_PROMPT (subject-free); falls back to the main guider. */
    detailGuider?: () => string;
}

/** RandomNoise + KSamplerSelect + SamplerCustomAdvanced → VAEDecode → [upscale] → SaveImage. */
export function sampleDecodeSave(add: AddNode, p: {
    guider: string;
    sigmas: string;
    latent: ComfyLink;
    vae: ComfyLink;
    sampler: string;
    seed: number;
    filenamePrefix: string;
    upscale?: ImageUpscaleContext;
}): string {
    const noise = add('RandomNoise', { noise_seed: p.seed });
    const sampler = add('KSamplerSelect', { sampler_name: p.sampler });
    const sampled = add('SamplerCustomAdvanced', {
        noise: [noise, 0],
        guider: [p.guider, 0],
        sampler: [sampler, 0],
        sigmas: [p.sigmas, 0],
        latent_image: p.latent,
    });
    const decoded = add('VAEDecode', { samples: [sampled, 0], vae: p.vae });
    let images: ComfyLink = [decoded, 0];
    const u = p.upscale;
    if (u) {
        images = addImageUpscale(add, u.stages, {
            images,
            srcW: u.width,
            srcH: u.height,
            upscale: u.upscale,
            detail: {
                guider: u.upscale.method === 'detail' && u.detailGuider ? u.detailGuider() : p.guider,
                model: u.model,
                vae: p.vae,
                sampler: p.sampler,
                // Size-aware schedulers (Flux2Scheduler) have no denoise input: the re-draw uses BasicScheduler.
                scheduler: (LOCAL_IMAGE_BASIC_SCHEDULERS as readonly string[]).includes(u.scheduler) ? u.scheduler : 'simple',
                baseSteps: u.baseSteps,
                seed: p.seed,
                flow: u.flow,
            },
        });
    }
    return add('SaveImage', { images, filename_prefix: p.filenamePrefix });
}

/** Human label for a node class, used for live progress text. */
export function describeImageNode(spec: LocalImageModelSpec, classType: string | undefined): string {
    switch (classType) {
        case 'UNETLoader':
        case 'CheckpointLoaderSimple':
            return `Loading ${spec.short}`;
        case 'LoraLoaderModelOnly':
            return 'Applying style';
        case 'CLIPLoader':
            return 'Loading text encoder';
        case 'VAELoader':
            return 'Loading VAE';
        case 'LoadImage':
        case 'ImageScale':
        case 'ImageScaleToTotalPixels':
            return 'Reading your image';
        case 'VAEEncode':
        case 'ReferenceLatent':
        case 'RepeatLatentBatch':
            return 'Encoding your image';
        case 'CLIPTextEncode':
        case 'Krea2EditRebalance':
            return 'Reading the prompt';
        case 'EmptyLatentImage':
        case 'EmptyFlux2LatentImage':
        case 'RandomNoise':
        case 'BasicGuider':
        case 'CFGGuider':
        case 'KSamplerSelect':
        case 'BasicScheduler':
        case 'Flux2Scheduler':
            return 'Preparing sampler';
        case 'SamplerCustomAdvanced':
            return 'Generating';
        case 'VAEDecode':
            return 'Decoding image';
        case 'SaveImage':
            return 'Saving image';
        case 'UpscaleModelLoader':
            return 'Loading upscaler';
        case 'ImageUpscaleWithModel':
            return 'Upscaling';
        default:
            return 'Working';
    }
}

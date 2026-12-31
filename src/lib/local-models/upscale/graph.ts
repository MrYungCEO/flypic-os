/**
 * Upscale graph pieces (pure, no I/O).
 *
 *  Images (inside the image model's own graph, after VAEDecode):
 *    sharpen: UpscaleModelLoader(4× ESRGAN) → ImageUpscaleWithModel → ImageScale(target, centre crop)
 *    detail:  … the same, then SplitImageToTileList(1024, overlap 128) → VAEEncode → low-denoise
 *             SamplerCustomAdvanced with the image's own model + guider → VAEDecode → ImageMergeTileList
 *
 *  Video segments (queued one after another by the job manager, see jobs.ts):
 *    VHS_LoadVideo(slice) → RTXVideoSuperResolution(≤4×) → ImageScale(target)          (Fast)
 *    VHS_LoadVideo(slice) → ImageScale(target) → SeedVR2Preprocess → VAEEncodeTiled
 *      → SeedVR2TemporalChunk(auto) → SeedVR2Conditioning → KSampler(1 step)
 *      → SeedVR2TemporalMerge → VAEDecodeTiled → SeedVR2PostProcessing(lab)            (Best)
 *    → ImageFromBatch (drop the context frames) → VHS_VideoCombine (h264, no audio, temp)
 *
 * Only filenames from the spec's allowlists ever reach a loader.
 */

import type { ComfyGraph, ComfyLink, StageSpec } from '../minimax-h3/graph';
import {
    detailPasses,
    detailTileCount,
    SEEDVR2_FILES,
    UPSCALE_LIMITS,
    upscaleModelFile,
    upscaleTargetSize,
    type ImageUpscaleRequest,
    type VideoUpscaleRequest,
} from './spec';

type AddNode = (class_type: string, inputs: Record<string, unknown>, title?: string) => string;

export const IMAGE_UPSCALE_NODES = [
    'UpscaleModelLoader', 'ImageUpscaleWithModel', 'ImageScale', 'SplitImageToTileList', 'ImageMergeTileList', 'VAEEncode',
] as const;
export const SEEDVR2_NODES = [
    'SeedVR2Preprocess', 'SeedVR2Conditioning', 'SeedVR2TemporalChunk', 'SeedVR2TemporalMerge', 'SeedVR2PostProcessing',
    'VAEEncodeTiled', 'VAEDecodeTiled', 'KSampler', 'UNETLoader', 'VAELoader',
] as const;
export const RTX_VSR_NODE = 'RTXVideoSuperResolution';

/** Everything the "Add real detail" pass reuses from the image model's graph. */
export interface ImageDetailContext {
    guider: string;
    model: ComfyLink;
    vae: ComfyLink;
    sampler: string;
    /** A BasicScheduler name (size-aware schedulers fall back to 'simple'). */
    scheduler: string;
    baseSteps: number;
    seed: number;
    /**
     * Flow-matching model (Krea 2, FLUX.2): its sigma shift makes BasicScheduler's
     * `denoise` start far noisier than the number says (0.3 → ~0.55), which lets
     * every tile repaint the prompt's subject. These get an explicit ManualSigmas
     * ramp from the strength down to 0 instead.
     */
    flow: boolean;
}

/**
 * Enlarge decoded images to the upscale target (and, for "detail", re-draw
 * them tile by tile). Registers progress stages; returns the final IMAGE link.
 */
export function addImageUpscale(add: AddNode, stages: Record<string, StageSpec>, p: {
    images: ComfyLink;
    srcW: number;
    srcH: number;
    upscale: ImageUpscaleRequest;
    detail?: ImageDetailContext;
}): ComfyLink {
    const size = upscaleTargetSize(p.srcW, p.srcH, p.upscale.target, 'image');
    const loader = add('UpscaleModelLoader', { model_name: upscaleModelFile(p.upscale.model) });
    const enlarged = add('ImageUpscaleWithModel', { upscale_model: [loader, 0], image: p.images });
    const scaled = add('ImageScale', { image: [enlarged, 0], upscale_method: 'lanczos', width: size.width, height: size.height, crop: 'center' });
    const detailing = p.upscale.method === 'detail' && !!p.detail;
    stages[loader] = { label: 'Loading upscaler', from: 0.86, to: 0.86 };
    stages[enlarged] = { label: 'Upscaling', unit: 'percent', from: 0.86, to: detailing ? 0.88 : 0.93 };
    stages[scaled] = { label: `Upscaling · resizing to ${size.width}×${size.height}`, from: detailing ? 0.88 : 0.93, to: detailing ? 0.88 : 0.93 };
    if (!detailing || !p.detail) return [scaled, 0];

    const d = p.detail;
    const T = UPSCALE_LIMITS.tileSize;
    const O = UPSCALE_LIMITS.tileOverlap;
    const tileW = Math.min(T, size.width - (size.width % 16));
    const tileH = Math.min(T, size.height - (size.height % 16));
    const tiles = add('SplitImageToTileList', { image: [scaled, 0], tile_width: tileW, tile_height: tileH, overlap: O });
    const latent = add('VAEEncode', { pixels: [tiles, 0], vae: d.vae });
    const noise = add('RandomNoise', { noise_seed: d.seed });
    const sampler = add('KSamplerSelect', { sampler_name: d.sampler });
    const strength = p.upscale.detail ?? UPSCALE_LIMITS.defaultDetail;
    const passes = detailPasses(d.baseSteps, strength);
    const sigmas = d.flow
        ? add('ManualSigmas', { sigmas: flowDetailSigmas(strength, passes) })
        : add('BasicScheduler', { model: d.model, scheduler: d.scheduler, steps: passes, denoise: strength });
    const sampled = add('SamplerCustomAdvanced', {
        noise: [noise, 0],
        guider: [d.guider, 0],
        sampler: [sampler, 0],
        sigmas: [sigmas, 0],
        latent_image: [latent, 0],
    });
    const decoded = add('VAEDecode', { samples: [sampled, 0], vae: d.vae });
    const merged = add('ImageMergeTileList', { image_list: [decoded, 0], final_width: size.width, final_height: size.height, overlap: O });
    stages[sampled] = { label: 'Adding detail', unit: 'tile', total: detailTileCount(size.width, size.height), from: 0.88, to: 0.95 };
    stages[tiles] = { label: 'Adding detail · preparing tiles', from: 0.88, to: 0.88 };
    stages[latent] = { label: 'Adding detail · preparing tiles', from: 0.88, to: 0.88 };
    stages[decoded] = { label: 'Adding detail · decoding tiles', from: 0.95, to: 0.95 };
    stages[merged] = { label: 'Adding detail · blending tiles', from: 0.95, to: 0.95 };
    return [merged, 0];
}

/** "0.3, 0.2, 0.1, 0" — a linear ramp from the detail strength to clean, `passes` steps long. */
export function flowDetailSigmas(strength: number, passes: number): string {
    return Array.from({ length: passes + 1 }, (_, i) => (strength * (1 - i / passes)).toFixed(4)).join(', ');
}

export interface VideoSegment {
    /** First frame of the slice loaded (including leading context). */
    loadStart: number;
    /** Frames loaded (context + core + context). */
    loadCount: number;
    /** Context frames to drop at the start of the slice. */
    trimStart: number;
    /** Frames kept for the output. */
    keep: number;
}

/**
 * Split `frames` into segments of ≤ `core` kept frames with `context` extra
 * frames on each side (SeedVR2 sees its neighbours, so segment joins don't pop).
 */
export function planVideoSegments(frames: number, core: number, context: number): VideoSegment[] {
    const segments: VideoSegment[] = [];
    for (let start = 0; start < frames; start += core) {
        const keep = Math.min(core, frames - start);
        const loadStart = Math.max(0, start - context);
        const loadEnd = Math.min(frames, start + keep + context);
        segments.push({ loadStart, loadCount: loadEnd - loadStart, trimStart: start - loadStart, keep });
    }
    return segments;
}

/**
 * One segment of a video upscale: `source` is a file in ComfyUI's input
 * folder (always with an audio track, see ingestInput — VHS_LoadVideo can
 * crash on track-less files). Output: a silent h264 mp4 in ComfyUI's temp.
 */
export function buildVideoUpscaleSegmentGraph(p: {
    source: string;
    fps: number;
    srcW: number;
    srcH: number;
    upscale: VideoUpscaleRequest;
    segment: VideoSegment;
    seed: number;
    filenamePrefix: string;
    crf: number;
}): { graph: ComfyGraph; outputNodeId: string; stages: Record<string, StageSpec> } {
    const graph: ComfyGraph = {};
    let nextId = 1;
    const add: AddNode = (class_type, inputs, title) => {
        const id = String(nextId++);
        graph[id] = { class_type, inputs, ...(title ? { _meta: { title } } : {}) };
        return id;
    };
    const stages: Record<string, StageSpec> = {};
    const size = upscaleTargetSize(p.srcW, p.srcH, p.upscale.target, 'video');
    const s = p.segment;

    const load = add('VHS_LoadVideo', {
        video: p.source,
        force_rate: p.fps,
        custom_width: 0,
        custom_height: 0,
        frame_load_cap: s.loadCount,
        skip_first_frames: s.loadStart,
        select_every_nth: 1,
        format: 'None',
    });
    let frames: ComfyLink = [load, 0];

    if (p.upscale.method === 'rtx') {
        // The SDK tops out at 4×; lanczos covers the rest (and the centre crop to the exact frame).
        const cover = Math.max(size.width / p.srcW, size.height / p.srcH);
        const rtx = add('RTXVideoSuperResolution', { images: frames, scale: Math.min(4, Math.max(1, Math.round(cover * 100) / 100)), quality: 'ULTRA', deblur: 'OFF' });
        stages[rtx] = { label: 'Upscaling (RTX)', from: 0, to: 0 };
        frames = [add('ImageScale', { image: [rtx, 0], upscale_method: 'lanczos', width: size.width, height: size.height, crop: 'center' }), 0];
    } else {
        const unet = add('UNETLoader', { unet_name: SEEDVR2_FILES.unet.file, weight_dtype: 'default' });
        const vae = add('VAELoader', { vae_name: SEEDVR2_FILES.vae.file });
        const resized = add('ImageScale', { image: frames, upscale_method: 'lanczos', width: size.width, height: size.height, crop: 'center' });
        const pre = add('SeedVR2Preprocess', { resized_images: [resized, 0] });
        const latent = add('VAEEncodeTiled', { pixels: [pre, 0], vae: [vae, 0], tile_size: 512, overlap: 128, temporal_size: 64, temporal_overlap: 8 });
        const chunk = add('SeedVR2TemporalChunk', { latent: [latent, 0], temporal_overlap: 1, chunking_mode: 'auto' });
        const cond = add('SeedVR2Conditioning', { model: [unet, 0], vae_conditioning: [chunk, 0] });
        const sampled = add('KSampler', {
            model: [unet, 0], seed: p.seed % 2 ** 48, steps: 1, cfg: 1, sampler_name: 'euler', scheduler: 'simple',
            positive: [cond, 0], negative: [cond, 1], latent_image: [chunk, 0], denoise: 1,
        });
        const merged = add('SeedVR2TemporalMerge', { latents: [sampled, 0], temporal_overlap: [chunk, 1] });
        const decoded = add('VAEDecodeTiled', { samples: [merged, 0], vae: [vae, 0], tile_size: 512, overlap: 128, temporal_size: 64, temporal_overlap: 8 });
        frames = [add('SeedVR2PostProcessing', { images: [decoded, 0], original_resized_images: [resized, 0], color_correction_method: 'lab' }), 0];
        stages[latent] = { label: 'Upscaling (SeedVR2) · encoding', from: 0, to: 0 };
        stages[sampled] = { label: 'Upscaling (SeedVR2)', unit: 'chunk', from: 0, to: 0 };
        stages[decoded] = { label: 'Upscaling (SeedVR2) · decoding', from: 0, to: 0 };
    }

    const kept = add('ImageFromBatch', { image: frames, batch_index: s.trimStart, length: s.keep });
    const outputNodeId = add('VHS_VideoCombine', {
        images: [kept, 0],
        frame_rate: p.fps,
        loop_count: 0,
        filename_prefix: p.filenamePrefix,
        format: 'video/h264-mp4',
        pix_fmt: 'yuv420p',
        crf: p.crf,
        save_metadata: false,
        pingpong: false,
        save_output: false,
    });
    return { graph, outputNodeId, stages };
}

/** Standalone image upscale ("Upscale to 4K" on an existing image): LoadImage → sharpen chain → SaveImage. */
export function buildImageUpscaleOnlyGraph(p: {
    source: string;
    srcW: number;
    srcH: number;
    upscale: ImageUpscaleRequest;
    filenamePrefix: string;
}): { graph: ComfyGraph; outputNodeId: string; stages: Record<string, StageSpec> } {
    const graph: ComfyGraph = {};
    let nextId = 1;
    const add: AddNode = (class_type, inputs, title) => {
        const id = String(nextId++);
        graph[id] = { class_type, inputs, ...(title ? { _meta: { title } } : {}) };
        return id;
    };
    const stages: Record<string, StageSpec> = {};
    const loaded = add('LoadImage', { image: p.source });
    const out = addImageUpscale(add, stages, {
        images: [loaded, 0],
        srcW: p.srcW,
        srcH: p.srcH,
        upscale: { ...p.upscale, method: 'sharpen', detail: undefined },
    });
    const outputNodeId = add('SaveImage', { images: out, filename_prefix: p.filenamePrefix });
    return { graph, outputNodeId, stages };
}

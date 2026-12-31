/**
 * MiniMax H3 → ComfyUI API-format graph builder.
 *
 * Pure function of a validated request: no I/O, so it can be unit-checked and
 * dry-run against /object_info. The backbone is the proven t2v template
 * (int8 ref2va DiT + fl2v turbo LoRA + MiniMaxH3SigmaShift, KSamplerSelect +
 * BasicScheduler, BasicGuider/CFG off); the request's quality settings fill in
 * its knobs (defaults: LoRA 0.75, shift 12/6, res_multistep, simple). Modes only
 * swap the conditioning node and the guide chain feeding the sampler.
 *
 * CFG is deliberately absent: H3's official workflows run BasicGuider on both
 * the turbo and the 20-step path, and a CFGGuider A/B (cfg 3, zeroed negative)
 * burned colours and sprouted artifacts while doubling the per-step cost.
 */

import {
    alignFrameCount,
    effectivePrompt,
    effectiveReferences,
    isMiniMaxH3Sampler,
    isMiniMaxH3Scheduler,
    MINIMAX_H3_DEFAULTS,
    MINIMAX_H3_LIMITS,
    type LocalAssetRef,
    type MiniMaxH3Request,
} from './spec';
import type { VideoUpscaleRequest } from '../upscale/spec';

export type ComfyLink = [string, number];
export type ComfyGraph = Record<string, { class_type: string; inputs: Record<string, unknown>; _meta?: { title: string } }>;

export const MINIMAX_H3_MODEL_FILES = {
    unet: 'minimax_h3_ref2va_pruned_int8_convrot.safetensors',
    lora: 'minimax_h3_fl2v_turbo_8step_v1.0_comfyui_bf16.safetensors',
    clip: 'qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors',
    videoVae: 'minimax_h3_video_vae_fp16.safetensors',
    audioVae: 'minimax_h3_audio_vae_fp32.safetensors',
} as const;

/** Node classes every H3 graph depends on — checked against /object_info. */
export const MINIMAX_H3_REQUIRED_NODES = [
    'UNETLoader', 'LoraLoaderModelOnly', 'MiniMaxH3SigmaShift', 'CLIPLoader', 'VAELoader',
    'MiniMaxH3ReferenceToVideo', 'MiniMaxH3ImageToVideo', 'MiniMaxH3AddGuide',
    'RandomNoise', 'BasicGuider', 'KSamplerSelect', 'BasicScheduler', 'SamplerCustomAdvanced',
    'VAEDecode', 'VAEDecodeTiled', 'VAEDecodeAudio', 'VHS_VideoCombine', 'LoadImage', 'LoadAudio', 'VHS_LoadVideo',
] as const;

/**
 * Progress label for one node (by id). `unit` turns the node's ComfyUI
 * progress events into "· tile 3/15" (a completion per list item), "· chunk 2"
 * or "· 40%"; progress moves from `from` to `to` as it goes.
 */
export interface StageSpec {
    label: string;
    unit?: 'percent' | 'tile' | 'chunk' | 'step';
    total?: number;
    from: number;
    to: number;
}

/** Post-render video upscale, run by the job manager as streamed segments (jobs.ts). */
export interface VideoUpscalePlan {
    upscale: VideoUpscaleRequest;
    srcW: number;
    srcH: number;
    frames: number;
    fps: number;
    seed: number;
    /** Upscale-only jobs: the source already sits in ComfyUI's input folder. */
    source?: LocalAssetRef;
}

export interface BuiltGraph {
    graph: ComfyGraph;
    /** Id of the VHS_VideoCombine node whose output is the result. */
    outputNodeId: string;
    seed: number;
    frames: number;
    /** Per-node progress labels (upscale / detail passes). */
    stages?: Record<string, StageSpec>;
    /** Upscale the finished video afterwards (or, with `source`, instead of rendering). */
    videoUpscale?: VideoUpscalePlan;
    /** Shown with the job while it runs (e.g. "heavy for this GPU — low-VRAM sampling enabled"). */
    notice?: string;
    /** Replaces a raw CUDA out-of-memory error for this job. */
    oomHint?: string;
}

export function randomSeed(): number {
    // RandomNoise accepts up to 2^64; stay inside JS's safe-integer range.
    return Math.floor(Math.random() * 2 ** 48);
}

export function buildMiniMaxH3Graph(req: MiniMaxH3Request, opts: { filenamePrefix: string }): BuiltGraph {
    const graph: ComfyGraph = {};
    let nextId = 1;
    const add = (class_type: string, inputs: Record<string, unknown>, title?: string): string => {
        const id = String(nextId++);
        graph[id] = { class_type, inputs, ...(title ? { _meta: { title } } : {}) };
        return id;
    };

    const frames = alignFrameCount(req.length);
    const seed = req.seed >= 0 ? req.seed : randomSeed();
    const d = MINIMAX_H3_DEFAULTS;
    // Requests are validated before they get here; unknown names still fall back
    // rather than reaching ComfyUI.
    const samplerName = isMiniMaxH3Sampler(req.sampler) ? req.sampler : d.sampler;
    const schedulerName = isMiniMaxH3Scheduler(req.scheduler) ? req.scheduler : d.scheduler;
    const crf = Math.min(MINIMAX_H3_LIMITS.maxCrf, Math.max(MINIMAX_H3_LIMITS.minCrf, Math.round(req.videoCrf ?? d.videoCrf)));

    // ── Fixed backbone ────────────────────────────────────────────────────────
    const unet = add('UNETLoader', { unet_name: MINIMAX_H3_MODEL_FILES.unet, weight_dtype: 'default' });
    const lora = add('LoraLoaderModelOnly', {
        model: [unet, 0],
        lora_name: MINIMAX_H3_MODEL_FILES.lora,
        strength_model: req.loraStrength ?? d.loraStrength,
    });
    const model = add('MiniMaxH3SigmaShift', {
        model: [lora, 0],
        shift_video: req.shiftVideo ?? d.shiftVideo,
        shift_audio: req.shiftAudio ?? d.shiftAudio,
    });
    const clip = add('CLIPLoader', { clip_name: MINIMAX_H3_MODEL_FILES.clip, type: 'minimax', device: 'default' });
    const vae = add('VAELoader', { vae_name: MINIMAX_H3_MODEL_FILES.videoVae });
    const audioVae = add('VAELoader', { vae_name: MINIMAX_H3_MODEL_FILES.audioVae });

    // ── Input loaders (one node per distinct upload) ─────────────────────────
    const loaded = new Map<string, string>();
    const loadImage = (a: LocalAssetRef): ComfyLink => {
        const key = `image:${a.name}`;
        if (!loaded.has(key)) loaded.set(key, add('LoadImage', { image: a.name }, a.originalName));
        return [loaded.get(key)!, 0];
    };
    const loadAudio = (a: LocalAssetRef): ComfyLink => {
        const key = `audio:${a.name}`;
        if (!loaded.has(key)) loaded.set(key, add('LoadAudio', { audio: a.name }, a.originalName));
        return [loaded.get(key)!, 0];
    };
    const loadVideo = (a: LocalAssetRef): string => {
        const key = `video:${a.name}`;
        if (!loaded.has(key)) {
            loaded.set(key, add('VHS_LoadVideo', {
                video: a.name,
                force_rate: 24,
                custom_width: 0,
                custom_height: 0,
                // The conditioning node crops to the output length anyway.
                frame_load_cap: frames,
                skip_first_frames: 0,
                select_every_nth: 1,
                format: 'None',
            }, a.originalName));
        }
        return loaded.get(key)!;
    };

    // ── Conditioning ──────────────────────────────────────────────────────────
    const prompt = effectivePrompt(req);
    let cond: string;
    if (req.mode === 'i2v' || req.mode === 'fl2v') {
        const inputs: Record<string, unknown> = {
            clip: [clip, 0],
            vae: [vae, 0],
            prompt,
            width: req.width,
            height: req.height,
            length: frames,
        };
        if (req.firstFrame) inputs.first_frame = loadImage(req.firstFrame);
        if (req.mode === 'fl2v' && req.lastFrame) inputs.last_frame = loadImage(req.lastFrame);
        cond = add('MiniMaxH3ImageToVideo', inputs);
    } else {
        const refs = effectiveReferences(req);
        const inputs: Record<string, unknown> = {
            clip: [clip, 0],
            vae: [vae, 0],
            audio_vae: [audioVae, 0],
            prompt,
            width: req.width,
            height: req.height,
            length: frames,
            ref_image_size: req.refImageSize,
        };
        // Autogrow slots are 0-based and flattened as "<group>.<prefix><i>".
        refs.refImages.forEach((a, i) => { inputs[`ref_images.ref_image_${i}`] = loadImage(a); });
        refs.refVideos.forEach((v, i) => {
            const node = loadVideo(v.video);
            inputs[`ref_videos.ref_video_${i}`] = [node, 0];
            if (v.useSoundtrack) inputs[`ref_video_audios.ref_video_audio_${i}`] = [node, 2];
        });
        refs.refAudios.forEach((a, i) => { inputs[`ref_audios.ref_audio_${i}`] = loadAudio(a); });
        cond = add('MiniMaxH3ReferenceToVideo', inputs);
    }

    // ── Guide chain (keyframes / anchored audio) ─────────────────────────────
    let positive: ComfyLink = [cond, 0];
    const latent: ComfyLink = [cond, 1];
    const addGuide = (frameIdx: number, image?: LocalAssetRef, audio?: LocalAssetRef) => {
        const inputs: Record<string, unknown> = {
            positive,
            latent,
            vae: [vae, 0],
            audio_vae: [audioVae, 0],
            frame_idx: frameIdx,
        };
        if (image) inputs.image = loadImage(image);
        if (audio) inputs.audio = loadAudio(audio);
        positive = [add('MiniMaxH3AddGuide', inputs), 0];
    };

    if (req.mode === 'fl2v') {
        for (const kf of req.keyframes ?? []) {
            if (kf.image || kf.audio) addGuide(kf.frameIdx, kf.image, kf.audio);
        }
    }
    if (req.mode === 'lipsync') {
        const anchorAudio = req.lipsyncAudioMode !== 'reference' ? req.lipsyncAudio : undefined;
        if (anchorAudio || req.portrait) addGuide(0, req.portrait, anchorAudio);
    }

    // ── Sampling ──────────────────────────────────────────────────────────────
    const noise = add('RandomNoise', { noise_seed: seed });
    const guider = add('BasicGuider', { model: [model, 0], conditioning: positive });
    const sampler = add('KSamplerSelect', { sampler_name: samplerName });
    const sigmas = add('BasicScheduler', { model: [model, 0], scheduler: schedulerName, steps: req.steps, denoise: 1.0 });
    const sampled = add('SamplerCustomAdvanced', {
        noise: [noise, 0],
        guider: [guider, 0],
        sampler: [sampler, 0],
        sigmas: [sigmas, 0],
        latent_image: latent,
    });

    // ── Decode + mux ──────────────────────────────────────────────────────────
    const images = req.tiledDecode
        // 512 px spatial tiles, 64-frame temporal windows: caps decode VRAM for big/long clips.
        ? add('VAEDecodeTiled', { samples: [sampled, 0], vae: [vae, 0], tile_size: 512, overlap: 64, temporal_size: 64, temporal_overlap: 8 })
        : add('VAEDecode', { samples: [sampled, 0], vae: [vae, 0] });
    const combineInputs: Record<string, unknown> = {
        images: [images, 0],
        frame_rate: 24,
        loop_count: 0,
        filename_prefix: opts.filenamePrefix,
        format: 'video/h264-mp4',
        // VHS format widgets (h264-mp4): 8-bit 4:2:0 so every browser can play it.
        pix_fmt: 'yuv420p',
        crf,
        save_metadata: true,
        pingpong: false,
        save_output: true,
    };
    if (req.generateAudio) {
        combineInputs.audio = [add('VAEDecodeAudio', { samples: [sampled, 0], vae: [audioVae, 0] }), 0];
    }
    const outputNodeId = add('VHS_VideoCombine', combineInputs);

    return {
        graph,
        outputNodeId,
        seed,
        frames,
        // Upscaling runs after the render, in RAM-bounded segments (see jobs.ts / upscale/graph.ts).
        ...(req.upscale ? { videoUpscale: { upscale: req.upscale, srcW: req.width, srcH: req.height, frames, fps: 24, seed } } : {}),
    };
}

/** Human label for a node class, used for live progress text. */
export function describeNode(classType: string | undefined): string {
    switch (classType) {
        case 'UNETLoader':
        case 'LoraLoaderModelOnly':
        case 'MiniMaxH3SigmaShift':
            return 'Loading MiniMax H3';
        case 'CLIPLoader':
            return 'Loading text encoder';
        case 'VAELoader':
            return 'Loading VAE';
        case 'LoadImage':
        case 'LoadAudio':
        case 'VHS_LoadVideo':
            return 'Reading inputs';
        case 'MiniMaxH3ReferenceToVideo':
        case 'MiniMaxH3ImageToVideo':
            return 'Encoding prompt & references';
        case 'MiniMaxH3AddGuide':
            return 'Pinning keyframes';
        case 'RandomNoise':
        case 'BasicGuider':
        case 'KSamplerSelect':
        case 'BasicScheduler':
            return 'Preparing sampler';
        case 'SamplerCustomAdvanced':
            return 'Generating';
        case 'VAEDecode':
        case 'VAEDecodeTiled':
            return 'Decoding frames';
        case 'VAEDecodeAudio':
            return 'Decoding audio';
        case 'VHS_VideoCombine':
            return 'Encoding mp4';
        default:
            return 'Working';
    }
}

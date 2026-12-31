/**
 * Motion Swap (MiniMax H3 Character Replacement) — request shape, defaults and
 * validation. Client-safe: pure data + pure helpers, no Node imports.
 *
 * Open-weights MiniMax H3 "Ref2VA" running in the user's local ComfyUI — the
 * SOTAI "MiniMax H3 Character Replacement" workflow (RunComfy sam3-ref2va):
 *
 *   driving video ─▶ Video Slice ─▶ GetVideoComponents ─▶ SAM3_Detect(subject) ─▶ mask
 *   (1–3 reference images + masked motion frames + source audio)
 *       ─▶ MiniMaxH3ReferenceToVideo ─▶ SamplerCustomAdvanced ─▶ VAEDecode
 *       ─▶ CreateVideo (original audio) ─▶ SaveVideo
 *
 * Only the performer changes; motion, camera timing and the scene come from the
 * driving clip. Values marked `// VERIFY:` have not been rendered with on the
 * owner's GPU yet.
 */

import { alignFrameCount, computeRefTags, type LocalAssetRef } from '../minimax-h3/spec';
import { motionSwapMaxSeconds, motionSwapBudgetGiB, motionSwapPeakGiB, motionSwapTokens, planMotionSwapMemory, type MotionSwapMemoryPlan } from './vram';

export const MOTION_SWAP_MODEL_ID = 'local/motion-swap';
/** Short key used by the cloud provider protocol (`motion-swap`). */
export const MOTION_SWAP_KEY = 'motion-swap';

/**
 * Weights the workflow loads. The four H3 files are the Comfy-Org MiniMax-H3
 * bundle the user already has (shared with "MiniMax H3 (Local)"); SAM 3.1 is the
 * only file Motion Swap adds.
 */
export const MOTION_SWAP_FILES = {
    // VERIFY: RunComfy's UNETLoader (#463) loads "H3 Ref2VA"; this is the int8 ref2va build
    // already on the reference machine. If SOTAI's graph uses a different precision
    // (e.g. a bf16/fp8 ref2va), only this name changes.
    unet: 'minimax_h3_ref2va_pruned_int8_convrot.safetensors',
    videoVae: 'minimax_h3_video_vae_fp16.safetensors',
    audioVae: 'minimax_h3_audio_vae_fp32.safetensors',
    /** Qwen3-VL 32B text encoder, loaded with CLIPLoader type "minimax". */
    textEncoder: 'qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors',
    /** SAM 3.1 Multiplex — a CheckpointLoaderSimple checkpoint (MODEL + CLIP for SAM3_Detect). */
    sam3: 'sam3.1_multiplex_fp16.safetensors',
} as const;

/** ResolutionSelector's aspect options, keyed by the short ratio FlyPic uses. */
export const MOTION_SWAP_ASPECT_OPTIONS = {
    '1:1': '1:1 (Square)',
    '2:3': '2:3 (Portrait Photo)',
    '3:2': '3:2 (Photo)',
    '3:4': '3:4 (Portrait Standard)',
    '4:3': '4:3 (Standard)',
    '9:16': '9:16 (Portrait Widescreen)',
    '16:9': '16:9 (Widescreen)',
    '21:9': '21:9 (Ultrawide)',
} as const;
export type MotionSwapFixedAspect = keyof typeof MOTION_SWAP_ASPECT_OPTIONS;
export const MOTION_SWAP_ASPECTS = ['auto', ...Object.keys(MOTION_SWAP_ASPECT_OPTIONS)] as ('auto' | MotionSwapFixedAspect)[];
export type MotionSwapAspect = 'auto' | MotionSwapFixedAspect;

/**
 * Output size presets → ResolutionSelector megapixels (1 MP = 1024² px; the node's step is 0.1).
 * 720p ≈ the model's trained canvas (1344×768 ≈ 0.98 MP).
 */
export const MOTION_SWAP_RESOLUTIONS = {
    '480p': 0.4,
    '576p': 0.5,
    // VERIFY: SOTAI's all-in-one H3 graph uses 0.9 MP; RunComfy's ResolutionSelector (#501) default unknown.
    '720p': 0.9,
} as const;
export type MotionSwapResolution = keyof typeof MOTION_SWAP_RESOLUTIONS;

export const MOTION_SWAP_SAMPLERS = ['res_multistep', 'euler', 'euler_ancestral', 'dpmpp_2m', 'uni_pc'] as const;
export const MOTION_SWAP_SCHEDULERS = ['simple', 'normal', 'beta', 'sgm_uniform', 'karras'] as const;

export const MOTION_SWAP_DEFAULTS = {
    subject: 'person',
    resolution: '720p' as MotionSwapResolution,
    aspectRatio: 'auto' as MotionSwapAspect,
    /** Seconds of the driving clip to replace (from its start). */
    durationSeconds: 5,
    // VERIFY: RunComfy #473/#468 values. ComfyUI's own H3 blueprint runs 20 steps of
    // res_multistep / simple without the turbo LoRA, which this workflow doesn't load.
    steps: 20,
    sampler: 'res_multistep',
    scheduler: 'simple',
    seed: -1,
    /** Feed the clip's soundtrack to H3 and mux it back into the result. */
    keepAudio: true,
    /** SAM3_Detect score threshold (node default). */
    threshold: 0.5,
};

export const MOTION_SWAP_LIMITS = {
    minReferences: 1,
    maxReferences: 3,
    /** H3 reference videos must be 2–15 s; the trained output range is ~5–15 s. */
    minDuration: 2,
    maxDuration: 15,
    fps: 24,
    /** ResolutionSelector `multiple`; H3 needs width/height in multiples of 32. */
    dimStep: 32,
    minSteps: 1,
    maxSteps: 50,
    /** SAM3's text encoder takes 32 tokens. */
    maxSubjectChars: 60,
    maxSeed: Number.MAX_SAFE_INTEGER,
};

export interface MotionSwapRequest {
    /** Driving video: motion, camera, timing, scene and (optionally) audio. */
    video?: LocalAssetRef;
    /** 1–3 images of the character to swap in. */
    referenceImages: LocalAssetRef[];
    /** Optional extra direction; the replacement instruction is added automatically. */
    prompt: string;
    /** What SAM3 should find and replace in the clip ("person", "woman in red", …). */
    subject: string;
    resolution: MotionSwapResolution;
    aspectRatio: MotionSwapAspect;
    /** Driving video size, when probed — used by aspectRatio "auto". */
    sourceWidth?: number;
    sourceHeight?: number;
    durationSeconds: number;
    steps: number;
    sampler: string;
    scheduler: string;
    seed: number;
    keepAudio: boolean;
    /**
     * Filled in server-side by the definition's preflight (never read from the
     * request body): the GPU's total VRAM and which optional low-VRAM nodes this
     * ComfyUI has. They drive the VRAM guard (./vram.ts).
     */
    gpuVramBytes?: number;
    lowVramNodes?: string[];
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const num = (v: unknown, fallback: number) => {
    const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
    return typeof n === 'number' && Number.isFinite(n) ? n : fallback;
};

function asset(v: unknown): LocalAssetRef | undefined {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
    const a = v as Record<string, unknown>;
    if (typeof a.name !== 'string' || typeof a.kind !== 'string') return undefined;
    return {
        name: a.name,
        kind: a.kind as LocalAssetRef['kind'],
        hasAudio: typeof a.hasAudio === 'boolean' ? a.hasAudio : undefined,
        duration: typeof a.duration === 'number' && Number.isFinite(a.duration) ? a.duration : undefined,
        width: typeof a.width === 'number' && a.width > 0 ? Math.round(a.width) : undefined,
        height: typeof a.height === 'number' && a.height > 0 ? Math.round(a.height) : undefined,
        originalName: typeof a.originalName === 'string' ? a.originalName.slice(0, 200) : undefined,
    };
}

/** "720", "720p", 720 → "720p"; anything else passes through for validate() to reject. */
function resolutionId(v: unknown): string {
    if (v === undefined || v === null || v === '') return MOTION_SWAP_DEFAULTS.resolution;
    const s = String(v).trim().toLowerCase();
    return /^\d+$/.test(s) ? `${s}p` : s;
}

export function normalizeMotionSwapRequest(raw: Record<string, unknown>): MotionSwapRequest {
    const d = MOTION_SWAP_DEFAULTS;
    const video = asset(raw.video);
    // `referenceImage` (single) and `reference_images` are accepted as aliases.
    const refsRaw = raw.referenceImages ?? raw.reference_images ?? raw.referenceImage ?? raw.reference_image;
    const referenceImages = (Array.isArray(refsRaw) ? refsRaw : refsRaw ? [refsRaw] : [])
        .map(asset)
        .filter((a): a is LocalAssetRef => !!a);
    const sourceWidth = num(raw.sourceWidth, video?.width ?? NaN);
    const sourceHeight = num(raw.sourceHeight, video?.height ?? NaN);
    const subject = typeof raw.subject === 'string' && raw.subject.trim() ? raw.subject.trim() : d.subject;
    return {
        video,
        referenceImages,
        prompt: typeof raw.prompt === 'string' ? raw.prompt.slice(0, 4000) : '',
        subject: subject.replace(/\s+/g, ' ').slice(0, 200),
        resolution: resolutionId(raw.resolution) as MotionSwapResolution,
        aspectRatio: (typeof raw.aspectRatio === 'string' ? raw.aspectRatio : typeof raw.aspect_ratio === 'string' ? raw.aspect_ratio : d.aspectRatio) as MotionSwapAspect,
        sourceWidth: Number.isFinite(sourceWidth) && sourceWidth > 0 ? Math.round(sourceWidth) : undefined,
        sourceHeight: Number.isFinite(sourceHeight) && sourceHeight > 0 ? Math.round(sourceHeight) : undefined,
        durationSeconds: Math.round(num(raw.durationSeconds ?? raw.duration, d.durationSeconds) * 1000) / 1000,
        steps: Math.round(num(raw.steps, d.steps)),
        sampler: typeof raw.sampler === 'string' ? raw.sampler : d.sampler,
        scheduler: typeof raw.scheduler === 'string' ? raw.scheduler : d.scheduler,
        seed: clamp(Math.round(num(raw.seed, d.seed)), -1, MOTION_SWAP_LIMITS.maxSeed),
        keepAudio: typeof raw.keepAudio === 'boolean' ? raw.keepAudio : d.keepAudio,
    };
}

const ASSET_NAME_RE = /^flypic_[a-z0-9_-]{6,80}\.[a-z0-9]{2,5}$/i;

export function validateMotionSwapRequest(req: MotionSwapRequest): string[] {
    const errors: string[] = [];
    const L = MOTION_SWAP_LIMITS;
    if (!req.video) errors.push('A driving video is required');
    else {
        if (req.video.kind !== 'video') errors.push('The driving video must be a video');
        if (!ASSET_NAME_RE.test(req.video.name)) errors.push('The driving video has an invalid upload reference');
        if (req.video.duration !== undefined && req.video.duration < L.minDuration) {
            errors.push(`The driving video must be at least ${L.minDuration} seconds long`);
        }
    }
    if (req.referenceImages.length < L.minReferences) errors.push('At least one reference image is required');
    if (req.referenceImages.length > L.maxReferences) errors.push(`Use at most ${L.maxReferences} reference images`);
    req.referenceImages.forEach((r, i) => {
        if (r.kind !== 'image') errors.push(`Reference ${i + 1} must be an image`);
        if (!ASSET_NAME_RE.test(r.name)) errors.push(`Reference ${i + 1} has an invalid upload reference`);
    });
    if (!req.subject.trim() || req.subject.length > L.maxSubjectChars) errors.push(`Subject must be 1–${L.maxSubjectChars} characters`);
    if (!(req.resolution in MOTION_SWAP_RESOLUTIONS)) errors.push(`Resolution must be one of ${Object.keys(MOTION_SWAP_RESOLUTIONS).join(', ')}`);
    if (!MOTION_SWAP_ASPECTS.includes(req.aspectRatio)) errors.push(`Unknown aspect ratio "${String(req.aspectRatio).slice(0, 20)}"`);
    if (!Number.isFinite(req.durationSeconds) || req.durationSeconds < L.minDuration || req.durationSeconds > L.maxDuration) {
        errors.push(`Duration must be ${L.minDuration}–${L.maxDuration} seconds`);
    }
    if (!Number.isInteger(req.steps) || req.steps < L.minSteps || req.steps > L.maxSteps) errors.push(`Steps must be ${L.minSteps}–${L.maxSteps}`);
    if (!(MOTION_SWAP_SAMPLERS as readonly string[]).includes(req.sampler)) errors.push(`Unknown sampler "${req.sampler.slice(0, 40)}"`);
    if (!(MOTION_SWAP_SCHEDULERS as readonly string[]).includes(req.scheduler)) errors.push(`Unknown scheduler "${req.scheduler.slice(0, 40)}"`);
    if (!Number.isSafeInteger(req.seed) || req.seed < -1) errors.push('Seed must be -1 (random) or a whole number ≥ 0');
    return errors;
}

/** Seconds actually rendered: the request, capped by the probed clip length. */
export function motionSwapDuration(req: Pick<MotionSwapRequest, 'durationSeconds' | 'video'>): number {
    const L = MOTION_SWAP_LIMITS;
    const cap = req.video?.duration && req.video.duration > 0 ? req.video.duration : L.maxDuration;
    return clamp(Math.min(req.durationSeconds, cap), L.minDuration, L.maxDuration);
}

/**
 * Output frame count, mirroring the workflow's ComfyMathExpression
 * `max(5, round(a * 24)) + (5 - (max(5, round(a * 24)) % 17)) % 17` (Python modulo),
 * i.e. seconds × 24 snapped UP to H3's 17k+5 grid.
 */
export function motionSwapFrames(seconds: number): number {
    return alignFrameCount(Math.max(5, Math.round(seconds * MOTION_SWAP_LIMITS.fps)));
}

/** The ResolutionSelector aspect for a request ("auto" → nearest to the probed clip, else 16:9). */
export function motionSwapAspect(req: Pick<MotionSwapRequest, 'aspectRatio' | 'sourceWidth' | 'sourceHeight'>): MotionSwapFixedAspect {
    if (req.aspectRatio !== 'auto') return req.aspectRatio;
    if (!req.sourceWidth || !req.sourceHeight) return '16:9';
    const ratio = Math.log(req.sourceWidth / req.sourceHeight);
    const keys = Object.keys(MOTION_SWAP_ASPECT_OPTIONS) as MotionSwapFixedAspect[];
    const dist = (a: MotionSwapFixedAspect) => {
        const [w, h] = a.split(':').map(Number);
        return Math.abs(ratio - Math.log(w / h));
    };
    return keys.reduce((best, a) => (dist(a) < dist(best) ? a : best));
}

/** Width/height exactly as ResolutionSelector computes them (multiple = 32). */
export function motionSwapSize(req: Pick<MotionSwapRequest, 'resolution' | 'aspectRatio' | 'sourceWidth' | 'sourceHeight'>): { width: number; height: number } {
    const [w, h] = motionSwapAspect(req).split(':').map(Number);
    const mp = MOTION_SWAP_RESOLUTIONS[req.resolution] ?? MOTION_SWAP_RESOLUTIONS[MOTION_SWAP_DEFAULTS.resolution];
    const scale = Math.sqrt((mp * 1024 * 1024) / (w * h));
    const m = MOTION_SWAP_LIMITS.dimStep;
    // Python's round() is banker's rounding; at these sizes a .5 tie never happens in practice.
    return { width: Math.round((w * scale) / m) * m, height: Math.round((h * scale) / m) * m };
}

/** Whether the clip's soundtrack is fed to H3 and muxed into the result. */
export function motionSwapUsesAudio(req: Pick<MotionSwapRequest, 'keepAudio' | 'video'>): boolean {
    return req.keepAudio && req.video?.hasAudio !== false;
}

/**
 * Prompt sent to MiniMaxH3ReferenceToVideo. The replacement instruction uses the
 * node's own tag numbering (<Picture i>, then the clip's soundtrack <Audio 1>
 * before <Video 1>). A user prompt that already names the tags is used as is.
 *
 * Replaces SOTAI's DapaoH3VideoPromptNode, which calls a paid cloud LLM
 * (api.dapaoai.com) — Motion Swap stays fully local.
 */
export function motionSwapPrompt(req: Pick<MotionSwapRequest, 'prompt' | 'subject' | 'referenceImages' | 'keepAudio' | 'video'>): string {
    const user = req.prompt.trim();
    if (/<(Picture|Video) \d+>/.test(user)) return user;
    const tags = computeRefTags(req.referenceImages.length, [{ useSoundtrack: motionSwapUsesAudio(req) }], 0);
    const pics = tags.images.length === 1 ? tags.images[0] : `${tags.images.slice(0, -1).join(', ')} and ${tags.images[tags.images.length - 1]}`;
    const video = tags.videos[0];
    const lines = [
        `Replace the ${req.subject} in ${video.video} with the character shown in ${pics}, matching their face, hair, body and outfit.`,
        `Keep everything else from ${video.video} exactly: the same motion and pose, camera movement, timing, framing, lighting and background.`,
    ];
    if (video.audio) lines.push(`The soundtrack is ${video.audio}; keep lip movement in sync with it.`);
    if (user) lines.push(user);
    return lines.join('\n');
}

/** The VRAM guard's plan for this request (see ./vram.ts). Too-heavy plans also name the resolution that fits the full length. */
export function motionSwapMemoryPlan(req: Pick<MotionSwapRequest, 'durationSeconds' | 'video' | 'resolution' | 'aspectRatio' | 'sourceWidth' | 'sourceHeight' | 'referenceImages' | 'keepAudio' | 'gpuVramBytes' | 'lowVramNodes'>): MotionSwapMemoryPlan {
    const L = MOTION_SWAP_LIMITS;
    const seconds = motionSwapDuration(req);
    const shape = { references: Math.max(1, Math.min(L.maxReferences, req.referenceImages.length)), audio: motionSwapUsesAudio(req) };
    const plan = planMotionSwapMemory({
        ...motionSwapSize(req),
        ...shape,
        seconds,
        resolutionLabel: req.resolution,
        vramTotalBytes: req.gpuVramBytes,
        availableNodes: req.lowVramNodes,
        minSeconds: L.minDuration,
        maxSeconds: L.maxDuration,
    });
    if (plan.mode === 'too-heavy' && req.gpuVramBytes) {
        const budget = motionSwapBudgetGiB(req.gpuVramBytes);
        const path = plan.lowVramSampling ? 'lowVram' : 'plain';
        const fitsFull = (Object.keys(MOTION_SWAP_RESOLUTIONS) as MotionSwapResolution[])
            .filter(r => motionSwapPeakGiB(motionSwapTokens({ ...motionSwapSize({ ...req, resolution: r }), ...shape, seconds }).total)[path] <= budget)
            .pop();
        if (fitsFull) plan.message = plan.message?.replace('a lower resolution for the full length', `${fitsFull} for the full ${seconds}s`);
    }
    return plan;
}

/**
 * Longest safe clip per resolution on a GPU with `vramTotalBytes` (16:9, one
 * reference, with audio) — what the desktop and cloud controls show as the max.
 * `lowVram` assumes ComfyUI-KJNodes is installed; `plain` is the stock graph.
 */
export function motionSwapSafeLimits(vramTotalBytes: number): Record<MotionSwapResolution, { plain: number; lowVram: number }> {
    const budget = motionSwapBudgetGiB(vramTotalBytes);
    const L = MOTION_SWAP_LIMITS;
    const out = {} as Record<MotionSwapResolution, { plain: number; lowVram: number }>;
    for (const r of Object.keys(MOTION_SWAP_RESOLUTIONS) as MotionSwapResolution[]) {
        const shape = { ...motionSwapSize({ resolution: r, aspectRatio: '16:9' }), references: 1, audio: true, minSeconds: L.minDuration, maxSeconds: L.maxDuration };
        out[r] = { plain: motionSwapMaxSeconds(shape, budget, 'plain'), lowVram: motionSwapMaxSeconds(shape, budget, 'lowVram') };
    }
    return out;
}

/** Friendly text for a CUDA OOM on this request (replaces ComfyUI's raw allocator message). */
export function motionSwapOomMessage(req: Parameters<typeof motionSwapMemoryPlan>[0]): string {
    const seconds = motionSwapDuration(req);
    const plan = motionSwapMemoryPlan(req);
    const max = plan.safeMaxSeconds ? (plan.lowVramSampling ? plan.safeMaxSeconds.lowVram : plan.safeMaxSeconds.plain) : 0;
    const tip = max >= MOTION_SWAP_LIMITS.minDuration && max < seconds
        ? `try ${max}s or less at ${req.resolution}, or 480p for longer clips`
        : 'try a shorter clip or 480p, and close other apps using the GPU';
    const need = plan.lowVramSampling ? plan.estimateGiB.lowVram : plan.estimateGiB.plain;
    return `The GPU ran out of memory on Motion Swap (${seconds}s @ ${req.resolution} needs ~${need} GB) — ${tip}.`;
}


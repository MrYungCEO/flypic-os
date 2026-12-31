/**
 * MiniMax H3 (Local) — client-safe spec.
 *
 * Everything the UI and the server both need: modes, limits, presets, the
 * request shape, validation, and the <Picture i>/<Video k>/<Audio j> reference
 * tag numbering. No server imports — safe to use in client components.
 *
 * Node semantics mirror ComfyUI's comfy_extras/nodes_minimax_h3.py:
 *   - frame counts snap UP to the 17k+5 grid at 24 fps (124 ≈ 5s, trained ~124-362)
 *   - width/height are multiples of 32
 *   - references are presented images → videos (soundtrack label before its
 *     video) → standalone audio, numbered 1-based per type
 */

import { normalizeVideoUpscale, validateVideoUpscale, type VideoUpscaleRequest } from '../upscale/spec';

export const MINIMAX_H3_MODEL_ID = 'local/minimax-h3';

export type MiniMaxH3Mode = 't2v' | 'i2v' | 'fl2v' | 'ref2v' | 'lipsync' | 'camera';

export interface MiniMaxH3ModeInfo {
    id: MiniMaxH3Mode;
    label: string;
    short: string;
    description: string;
}

export const MINIMAX_H3_MODES: MiniMaxH3ModeInfo[] = [
    { id: 't2v', label: 'Text → Video', short: 'Text', description: 'Prompt only. Generates video with a matching soundtrack.' },
    { id: 'i2v', label: 'Image → Video', short: 'Image', description: 'Animate a start frame.' },
    { id: 'fl2v', label: 'First / Last Frame', short: 'Frames', description: 'Pin the first and/or last frame, plus optional keyframes at any frame index.' },
    { id: 'ref2v', label: 'Reference → Video', short: 'Reference', description: 'Up to 9 images, 3 videos and 3 audio clips as references. Mention them in the prompt as <Picture 1>, <Video 1>, <Audio 1>.' },
    { id: 'lipsync', label: 'Lip-sync / Singing', short: 'Lip-sync', description: 'Drive vocals and mouth motion from an audio track, with an optional portrait and character references.' },
    { id: 'camera', label: 'Camera Motion', short: 'Camera', description: 'A reference video drives the camera movement.' },
];

export const MINIMAX_H3_LIMITS = {
    maxRefImages: 9,
    maxRefVideos: 3,
    maxRefAudios: 3,
    maxKeyframes: 6,
    minLength: 5,
    maxLength: 362,
    lengthStep: 17,
    dimStep: 32,
    minDim: 256,
    maxDim: 1920,
    minSteps: 1,
    maxSteps: 40,
    fps: 24,
    minLoraStrength: 0,
    maxLoraStrength: 1.5,
    minShift: 1,
    maxShift: 30,
    /** x264 CRF (0 = lossless, 51 = worst). */
    minCrf: 0,
    maxCrf: 51,
    /** RandomNoise takes u64; keep seeds exact in JS. */
    maxSeed: Number.MAX_SAFE_INTEGER,
    /** The model's trained canvas is 768 short edge, capped at 768×1344 px. */
    trainedPixels: 1344 * 768,
} as const;

/** Snap a frame count up to the model's 17k+5 grid (mirrors align_frame_count). */
export function alignFrameCount(n: number): number {
    let frames = Math.max(MINIMAX_H3_LIMITS.minLength, Math.round(n));
    while (frames % 17 !== 5) frames += 1;
    return frames;
}

export function framesToSeconds(frames: number): number {
    return alignFrameCount(frames) / MINIMAX_H3_LIMITS.fps;
}

/** A frame count on the 17k+5 grid that stays within [minLength, maxLength] (snaps DOWN past the max). */
export function clampFrameCount(n: number): number {
    const L = MINIMAX_H3_LIMITS;
    if (!Number.isFinite(n)) return MINIMAX_H3_DEFAULTS.length;
    return Math.min(L.maxLength, alignFrameCount(Math.min(n, L.maxLength)));
}

/**
 * Requested seconds → H3 frames: the grid point (17k+5 @ 24 fps) NEAREST to
 * seconds × 24, inside [minLength, maxLength]. Matches the picker table
 * (1s→22, 3s→73, 5s→124, 8s→192, 10s→243, 15s→362).
 */
export function secondsToFrames(seconds: number): number {
    const L = MINIMAX_H3_LIMITS;
    const target = Math.max(L.minLength, Math.min(L.maxLength, seconds * L.fps));
    const k = Math.round((target - 5) / L.lengthStep);
    return clampFrameCount(5 + Math.max(0, k) * L.lengthStep);
}

export const MINIMAX_H3_DURATIONS: { frames: number; label: string }[] = [
    { frames: 22, label: '1s' },
    { frames: 73, label: '3s' },
    { frames: 124, label: '5s' },
    { frames: 192, label: '8s' },
    { frames: 243, label: '10s' },
    { frames: 362, label: '15s' },
];

export type MiniMaxH3Aspect = '16:9' | '9:16' | '1:1' | '4:3' | '3:4' | '21:9';
export type MiniMaxH3Quality = 'draft' | 'balanced' | 'full';

export const MINIMAX_H3_ASPECTS: MiniMaxH3Aspect[] = ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'];

/** Closest supported aspect to a width/height ratio (compared in log space). */
export function nearestMiniMaxH3Aspect(ratio: number): MiniMaxH3Aspect {
    const dist = (a: MiniMaxH3Aspect) => {
        const [w, h] = a.split(':').map(Number);
        return Math.abs(Math.log(ratio) - Math.log(w / h));
    };
    return MINIMAX_H3_ASPECTS.reduce((best, a) => (dist(a) < dist(best) ? a : best));
}

export const MINIMAX_H3_QUALITIES: { id: MiniMaxH3Quality; label: string; hint: string; pixels: number }[] = [
    { id: 'draft', label: 'Draft', hint: 'fastest', pixels: 512 * 512 },
    { id: 'balanced', label: 'Balanced', hint: '~2× draft', pixels: 960 * 544 },
    { id: 'full', label: 'Full', hint: 'trained res', pixels: 1344 * 768 },
];

/** Width/height for an aspect + pixel budget, each axis rounded to 32. */
export function resolveDimensions(aspect: MiniMaxH3Aspect, quality: MiniMaxH3Quality): { width: number; height: number } {
    const [aw, ah] = aspect.split(':').map(Number);
    const pixels = MINIMAX_H3_QUALITIES.find(q => q.id === quality)?.pixels ?? 512 * 512;
    const h = Math.sqrt(pixels * ah / aw);
    const w = h * aw / ah;
    const step = MINIMAX_H3_LIMITS.dimStep;
    return {
        width: Math.max(step, Math.round(w / step) * step),
        height: Math.max(step, Math.round(h / step) * step),
    };
}

/** A file that has already been placed in ComfyUI's input folder. */
export interface LocalAssetRef {
    name: string;
    kind: 'image' | 'video' | 'audio';
    /** Videos only: whether the file carries an audio stream. */
    hasAudio?: boolean;
    /** Seconds, when probed (video/audio). */
    duration?: number;
    /** Pixel size, when probed (video). */
    width?: number;
    height?: number;
    /** Original filename, for display. */
    originalName?: string;
}

export interface MiniMaxH3Keyframe {
    image?: LocalAssetRef;
    audio?: LocalAssetRef;
    /** Pixel frame index; negative counts from the end. */
    frameIdx: number;
}

export interface MiniMaxH3RefVideo {
    video: LocalAssetRef;
    /** Feed the clip's soundtrack as its paired <Audio j> reference. */
    useSoundtrack: boolean;
}

export interface MiniMaxH3Request {
    mode: MiniMaxH3Mode;
    prompt: string;
    width: number;
    height: number;
    length: number;
    steps: number;
    /** -1 → random. */
    seed: number;
    /** Decode the generated soundtrack into the mp4. */
    generateAudio: boolean;
    refImageSize: 'match' | 'max';

    // i2v / fl2v
    firstFrame?: LocalAssetRef;
    lastFrame?: LocalAssetRef;
    keyframes?: MiniMaxH3Keyframe[];

    // ref2v / lipsync / camera
    refImages?: LocalAssetRef[];
    refVideos?: MiniMaxH3RefVideo[];
    refAudios?: LocalAssetRef[];

    // lipsync
    lipsyncAudio?: LocalAssetRef;
    /** anchor = the audio IS the soundtrack (true lip-sync); reference = voice/style reference only. */
    lipsyncAudioMode?: 'anchor' | 'reference';
    /** Optional portrait pinned at frame 0 (talking-photo). */
    portrait?: LocalAssetRef;

    // camera
    cameraVideo?: LocalAssetRef;

    // advanced
    loraStrength?: number;
    shiftVideo?: number;
    shiftAudio?: number;
    /** KSamplerSelect sampler_name — must be in MINIMAX_H3_SAMPLERS. */
    sampler?: string;
    /** BasicScheduler scheduler — must be in MINIMAX_H3_SCHEDULERS. */
    scheduler?: string;
    /** Decode with VAEDecodeTiled (lower peak VRAM, slower decode). */
    tiledDecode?: boolean;
    /** x264 CRF of the output mp4 (lower = better quality, bigger file). */
    videoCrf?: number;
    /** Upscale the finished video (absent = keep the rendered size). */
    upscale?: VideoUpscaleRequest;
}

export const MINIMAX_H3_DEFAULTS = {
    mode: 't2v' as MiniMaxH3Mode,
    aspect: '16:9' as MiniMaxH3Aspect,
    quality: 'draft' as MiniMaxH3Quality,
    length: 124,
    steps: 8,
    seed: -1,
    generateAudio: true,
    refImageSize: 'match' as const,
    lipsyncAudioMode: 'anchor' as const,
    loraStrength: 0.75,
    shiftVideo: 12,
    shiftAudio: 6,
    sampler: 'res_multistep',
    scheduler: 'simple',
    tiledDecode: false,
    videoCrf: 19,
};

// ── Sampling vocab ──────────────────────────────────────────────────────────
// Names come from this ComfyUI's /object_info (KSamplerSelect.sampler_name,
// BasicScheduler.scheduler, ComfyUI 0.35). Anything not listed is rejected by
// validateMiniMaxH3Request, so an API caller can't smuggle arbitrary strings
// into the graph.

export interface MiniMaxH3Choice {
    id: string;
    label: string;
    hint: string;
}

/** Curated rendering methods — the ones that behave well on H3's flow schedule. */
export const MINIMAX_H3_SAMPLER_PICKS: MiniMaxH3Choice[] = [
    { id: 'res_multistep', label: 'Standard', hint: 'Recommended — what the turbo boost was tuned with' },
    { id: 'euler', label: 'Steady', hint: 'Simple and predictable, slightly softer' },
    { id: 'er_sde', label: 'Textured', hint: 'Adds fresh noise each pass — richer texture, more variation' },
    { id: 'dpmpp_2m', label: 'Crisp', hint: 'Sharper edges; best with 10+ passes' },
    { id: 'uni_pc', label: 'Fast-settling', hint: 'Settles quickly at low pass counts' },
];

/**
 * Every KSamplerSelect sampler this graph can use. Left out on purpose:
 * `*_cfg_pp` (needs CFG, which H3's BasicGuider doesn't run) and
 * `dpm_adaptive` (ignores the pass count, can run for a very long time).
 */
export const MINIMAX_H3_SAMPLERS = [
    'euler', 'euler_ancestral', 'heun', 'heunpp2', 'exp_heun_2_x0', 'exp_heun_2_x0_sde',
    'dpm_2', 'dpm_2_ancestral', 'lms', 'dpm_fast', 'dpmpp_2s_ancestral', 'dpmpp_sde', 'dpmpp_sde_gpu',
    'dpmpp_2m', 'dpmpp_2m_sde', 'dpmpp_2m_sde_gpu', 'dpmpp_2m_sde_heun', 'dpmpp_2m_sde_heun_gpu',
    'dpmpp_3m_sde', 'dpmpp_3m_sde_gpu', 'ddpm', 'lcm', 'ipndm', 'ipndm_v', 'deis',
    'res_multistep', 'res_multistep_ancestral', 'gradient_estimation', 'er_sde',
    'seeds_2', 'seeds_3', 'sa_solver', 'sa_solver_pece', 'ddim', 'uni_pc', 'uni_pc_bh2',
] as const;

export const MINIMAX_H3_SCHEDULER_PICKS: MiniMaxH3Choice[] = [
    { id: 'simple', label: 'Even', hint: 'Recommended — evenly spaced passes' },
    { id: 'beta', label: 'Smooth', hint: 'More passes at the start and end — smoother motion and finish' },
    { id: 'linear_quadratic', label: 'Layout-first', hint: 'Spends early passes on layout and motion' },
    { id: 'normal', label: 'Classic', hint: 'Classic spacing' },
];

export const MINIMAX_H3_SCHEDULERS = [
    'simple', 'sgm_uniform', 'karras', 'exponential', 'ddim_uniform', 'beta', 'normal', 'linear_quadratic', 'kl_optimal',
] as const;

export function isMiniMaxH3Sampler(v: unknown): v is string {
    return typeof v === 'string' && (MINIMAX_H3_SAMPLERS as readonly string[]).includes(v);
}

export function isMiniMaxH3Scheduler(v: unknown): v is string {
    return typeof v === 'string' && (MINIMAX_H3_SCHEDULERS as readonly string[]).includes(v);
}

/** Output file quality (x264 CRF). */
export const MINIMAX_H3_FILE_QUALITIES: { crf: number; label: string; hint: string }[] = [
    { crf: 24, label: 'Smaller', hint: 'Smaller file, slight compression blur' },
    { crf: 19, label: 'Standard', hint: 'Good quality, normal size' },
    { crf: 16, label: 'High', hint: 'Cleaner gradients and fine detail, ~1.5× the size' },
    { crf: 12, label: 'Near-lossless', hint: 'Practically no compression loss, ~3× the size' },
];

// ── Quality settings + presets ──────────────────────────────────────────────

/** Everything a Draft / Balanced / Full preset fills in. */
export interface MiniMaxH3QualitySettings {
    /** Pixel budget from a preset, or 'custom' → exact width/height below. */
    size: MiniMaxH3Quality | 'custom';
    /** Only used when size === 'custom'. */
    width: number;
    height: number;
    steps: number;
    sampler: string;
    scheduler: string;
    loraStrength: number;
    shiftVideo: number;
    shiftAudio: number;
    refImageSize: 'match' | 'max';
    tiledDecode: boolean;
    videoCrf: number;
}

const BACKBONE = {
    width: 1344,
    height: 768,
    sampler: MINIMAX_H3_DEFAULTS.sampler,
    scheduler: MINIMAX_H3_DEFAULTS.scheduler,
    loraStrength: MINIMAX_H3_DEFAULTS.loraStrength,
    shiftVideo: MINIMAX_H3_DEFAULTS.shiftVideo,
    shiftAudio: MINIMAX_H3_DEFAULTS.shiftAudio,
};

export const MINIMAX_H3_PRESETS: Record<MiniMaxH3Quality, MiniMaxH3QualitySettings> = {
    draft: { ...BACKBONE, size: 'draft', steps: 8, refImageSize: 'match', tiledDecode: false, videoCrf: 19 },
    balanced: { ...BACKBONE, size: 'balanced', steps: 8, refImageSize: 'match', tiledDecode: false, videoCrf: 19 },
    full: { ...BACKBONE, size: 'full', steps: 10, refImageSize: 'max', tiledDecode: true, videoCrf: 16 },
};

export function qualitySettingsEqual(a: MiniMaxH3QualitySettings, b: MiniMaxH3QualitySettings): boolean {
    if (a.size !== b.size) return false;
    if (a.size === 'custom' && (a.width !== b.width || a.height !== b.height)) return false;
    return a.steps === b.steps
        && a.sampler === b.sampler
        && a.scheduler === b.scheduler
        && Math.abs(a.loraStrength - b.loraStrength) < 1e-6
        && Math.abs(a.shiftVideo - b.shiftVideo) < 1e-6
        && Math.abs(a.shiftAudio - b.shiftAudio) < 1e-6
        && a.refImageSize === b.refImageSize
        && a.tiledDecode === b.tiledDecode
        && a.videoCrf === b.videoCrf;
}

/** The preset these settings match exactly, or null (= "Custom"). */
export function matchingPreset(s: MiniMaxH3QualitySettings): MiniMaxH3Quality | null {
    return (Object.keys(MINIMAX_H3_PRESETS) as MiniMaxH3Quality[]).find(q => qualitySettingsEqual(s, MINIMAX_H3_PRESETS[q])) ?? null;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Snap a dimension to the model's 32 px grid inside the supported range. */
export function snapDimension(v: number): number {
    const L = MINIMAX_H3_LIMITS;
    return clamp(Math.round(v / L.dimStep) * L.dimStep, L.minDim, L.maxDim);
}

/** Coerce stored/untrusted settings, falling back per field to `fallback`. */
export function sanitizeQualitySettings(raw: unknown, fallback: MiniMaxH3QualitySettings): MiniMaxH3QualitySettings {
    const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const L = MINIMAX_H3_LIMITS;
    const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
    const size = r.size === 'custom' || MINIMAX_H3_QUALITIES.some(q => q.id === r.size) ? (r.size as MiniMaxH3QualitySettings['size']) : fallback.size;
    return {
        size,
        width: snapDimension(num(r.width, fallback.width)),
        height: snapDimension(num(r.height, fallback.height)),
        steps: clamp(Math.round(num(r.steps, fallback.steps)), L.minSteps, L.maxSteps),
        sampler: isMiniMaxH3Sampler(r.sampler) ? r.sampler : fallback.sampler,
        scheduler: isMiniMaxH3Scheduler(r.scheduler) ? r.scheduler : fallback.scheduler,
        loraStrength: clamp(num(r.loraStrength, fallback.loraStrength), L.minLoraStrength, L.maxLoraStrength),
        shiftVideo: clamp(num(r.shiftVideo, fallback.shiftVideo), L.minShift, L.maxShift),
        shiftAudio: clamp(num(r.shiftAudio, fallback.shiftAudio), L.minShift, L.maxShift),
        refImageSize: r.refImageSize === 'max' || r.refImageSize === 'match' ? r.refImageSize : fallback.refImageSize,
        tiledDecode: typeof r.tiledDecode === 'boolean' ? r.tiledDecode : fallback.tiledDecode,
        videoCrf: clamp(Math.round(num(r.videoCrf, fallback.videoCrf)), L.minCrf, L.maxCrf),
    };
}

// ── Cost guardrails ─────────────────────────────────────────────────────────

/** Latent frames for a pixel frame count (mirrors video_latent_t). */
export function latentFrames(frames: number): number {
    const f = alignFrameCount(frames);
    return f <= 5 ? 2 : ((f - 5) / 17) * 5 + 2;
}

export interface MiniMaxH3CostEstimate {
    /** DiT video tokens per pass (2×2 patches of the /16 latent × latent frames). */
    tokens: number;
    /** Rough seconds on an RTX 5090, model already loaded. */
    seconds: number;
    speed: 'fast' | 'moderate' | 'slow' | 'very-slow';
    speedLabel: string;
    warnings: { level: 'info' | 'warn'; text: string }[];
}

/**
 * Rough speed / memory read-out for a render. Calibrated on an RTX 5090
 * (32 GB): a 672×384 × 124-frame, 8-pass render takes ~60–90 s end to end.
 * Per-pass cost grows faster than linearly with tokens (attention), so the
 * model is `tokens × (1 + tokens / 40k)`. It's a hint, not a promise.
 */
export function estimateMiniMaxH3Cost(p: {
    width: number;
    height: number;
    frames: number;
    steps: number;
    loraStrength: number;
    refImageSize: 'match' | 'max';
    tiledDecode: boolean;
    usesRefImages: boolean;
}): MiniMaxH3CostEstimate {
    const frames = alignFrameCount(p.frames);
    const tokens = Math.ceil(p.width / 32) * Math.ceil(p.height / 32) * latentFrames(frames);
    const perPass = tokens * (1 + tokens / 40_000) * 0.00054;
    const refFactor = p.usesRefImages && p.refImageSize === 'max' ? 2.5 : 1;
    // ~30 s fixed: prompt encode (Qwen3-VL 32B) + VAE decode + mp4 mux.
    const seconds = 30 + perPass * p.steps * refFactor + (frames * p.width * p.height) / 60e6;
    const speed = seconds < 90 ? 'fast' : seconds < 300 ? 'moderate' : seconds < 900 ? 'slow' : 'very-slow';
    const speedLabel = {
        fast: 'Quick · about a minute',
        moderate: `A few minutes · ~${Math.max(2, Math.round(seconds / 60))} min`,
        slow: `Slow · ~${Math.round(seconds / 60)} min`,
        'very-slow': `Very slow · ${Math.round(seconds / 60)}+ min`,
    }[speed];

    const warnings: MiniMaxH3CostEstimate['warnings'] = [];
    const pixels = p.width * p.height;
    if (tokens > 110_000) {
        warnings.push({ level: 'warn', text: 'May run out of GPU memory — lower the size or the length.' });
    } else if (tokens > 60_000) {
        warnings.push({ level: 'info', text: 'Heavy on GPU memory — close other GPU apps before starting.' });
    }
    if (pixels > MINIMAX_H3_LIMITS.trainedPixels * 1.05) {
        warnings.push({ level: 'warn', text: 'Bigger than the size the model was trained on (1344×768) — subjects may repeat or warp.' });
    }
    if (!p.tiledDecode && frames * pixels > 1344 * 768 * 200) {
        warnings.push({ level: 'info', text: 'Decoding this many frames at this size is memory-hungry — turn on Low-memory decoding.' });
    }
    if (p.loraStrength >= 0.5 && p.steps >= 14) {
        warnings.push({ level: 'warn', text: `Turbo is tuned for about 8 passes. At ${p.steps} passes, lower Speed boost to ~0.3 (or 0) for cleaner detail — full turbo plus many passes can over-sharpen.` });
    } else if (p.loraStrength < 0.25 && p.steps < 16) {
        warnings.push({ level: 'warn', text: `With Speed boost this low the model needs ~20 passes — ${p.steps} will look soft or noisy.` });
    }
    if (p.usesRefImages && p.refImageSize === 'max') {
        warnings.push({ level: 'info', text: 'Max reference detail can be several times slower.' });
    }
    return { tokens, seconds, speed, speedLabel, warnings };
}

export interface RefTagSet {
    images: string[];
    videos: { video: string; audio?: string }[];
    audios: string[];
}

/**
 * Reference tags exactly as MiniMaxH3ReferenceToVideo numbers them: images
 * 1..n, then each video (a used soundtrack takes the next <Audio j> label
 * before its video), then standalone audio continues the audio count.
 */
export function computeRefTags(refImages: number, refVideos: { useSoundtrack: boolean }[], refAudios: number): RefTagSet {
    const images = Array.from({ length: refImages }, (_, i) => `<Picture ${i + 1}>`);
    let audioN = 0;
    const videos = refVideos.map((v, i) => {
        const audio = v.useSoundtrack ? `<Audio ${++audioN}>` : undefined;
        return { video: `<Video ${i + 1}>`, audio };
    });
    const audios = Array.from({ length: refAudios }, () => `<Audio ${++audioN}>`);
    return { images, videos, audios };
}

/** References actually wired into MiniMaxH3ReferenceToVideo for a request. */
export function effectiveReferences(req: MiniMaxH3Request): {
    refImages: LocalAssetRef[];
    refVideos: MiniMaxH3RefVideo[];
    refAudios: LocalAssetRef[];
} {
    const refImages = (req.refImages ?? []).slice(0, MINIMAX_H3_LIMITS.maxRefImages);
    switch (req.mode) {
        case 'ref2v':
            return {
                refImages,
                refVideos: (req.refVideos ?? []).slice(0, MINIMAX_H3_LIMITS.maxRefVideos),
                refAudios: (req.refAudios ?? []).slice(0, MINIMAX_H3_LIMITS.maxRefAudios),
            };
        case 'lipsync':
            return {
                refImages,
                refVideos: [],
                refAudios: req.lipsyncAudioMode === 'reference' && req.lipsyncAudio ? [req.lipsyncAudio] : [],
            };
        case 'camera':
            return {
                refImages,
                refVideos: req.cameraVideo ? [{ video: req.cameraVideo, useSoundtrack: false }] : [],
                refAudios: [],
            };
        default:
            return { refImages: [], refVideos: [], refAudios: [] };
    }
}

/** Prompt actually sent to the model (camera mode gets its steering sentence). */
export function effectivePrompt(req: MiniMaxH3Request): string {
    const prompt = req.prompt.trim();
    if (req.mode === 'camera' && !/<Video 1>/.test(prompt)) {
        return `${prompt}\nThe camera movement follows <Video 1>.`.trim();
    }
    if (req.mode === 'lipsync' && req.lipsyncAudioMode === 'reference' && !/<Audio 1>/.test(prompt)) {
        return `${prompt}\nMatch the vocals and lip movement to <Audio 1>.`.trim();
    }
    return prompt;
}

const ASSET_NAME_RE = /^flypic_[a-z0-9_-]{6,80}\.[a-z0-9]{2,5}$/i;

export function isValidAssetName(name: unknown): name is string {
    return typeof name === 'string' && ASSET_NAME_RE.test(name);
}

function checkAsset(asset: LocalAssetRef | undefined, kind: LocalAssetRef['kind'], label: string, errors: string[]) {
    if (!asset) return;
    if (asset.kind !== kind) errors.push(`${label} must be ${kind === 'image' ? 'an' : 'a'} ${kind}`);
    if (!isValidAssetName(asset.name)) errors.push(`${label} has an invalid upload reference`);
}

/** Returns human-readable problems; empty array = valid. */
export function validateMiniMaxH3Request(req: MiniMaxH3Request): string[] {
    const errors: string[] = [];
    const L = MINIMAX_H3_LIMITS;
    if (!MINIMAX_H3_MODES.some(m => m.id === req.mode)) errors.push(`Unknown mode "${req.mode}"`);
    if (!req.prompt?.trim() && req.mode !== 'lipsync') errors.push('Prompt is required');
    for (const [label, v] of [['Width', req.width], ['Height', req.height]] as const) {
        if (!Number.isInteger(v) || v < L.minDim || v > L.maxDim || v % L.dimStep !== 0) {
            errors.push(`${label} must be a multiple of ${L.dimStep} between ${L.minDim} and ${L.maxDim}`);
        }
    }
    if (!Number.isInteger(req.length) || req.length < L.minLength || req.length > L.maxLength) {
        errors.push(`Length must be ${L.minLength}–${L.maxLength} frames`);
    }
    if (!Number.isInteger(req.steps) || req.steps < L.minSteps || req.steps > L.maxSteps) {
        errors.push(`Steps must be ${L.minSteps}–${L.maxSteps}`);
    }
    if (!Number.isSafeInteger(req.seed) || req.seed < -1 || req.seed > L.maxSeed) {
        errors.push('Seed must be -1 (random) or a whole number ≥ 0');
    }
    if (req.sampler !== undefined && !isMiniMaxH3Sampler(req.sampler)) {
        errors.push(`Unknown sampler "${String(req.sampler).slice(0, 40)}"`);
    }
    if (req.scheduler !== undefined && !isMiniMaxH3Scheduler(req.scheduler)) {
        errors.push(`Unknown scheduler "${String(req.scheduler).slice(0, 40)}"`);
    }
    const inRange = (v: number | undefined, lo: number, hi: number) => v === undefined || (Number.isFinite(v) && v >= lo && v <= hi);
    if (!inRange(req.loraStrength, L.minLoraStrength, L.maxLoraStrength)) {
        errors.push(`Turbo strength must be ${L.minLoraStrength}–${L.maxLoraStrength}`);
    }
    if (!inRange(req.shiftVideo, L.minShift, L.maxShift) || !inRange(req.shiftAudio, L.minShift, L.maxShift)) {
        errors.push(`Shift must be ${L.minShift}–${L.maxShift}`);
    }
    if (req.videoCrf !== undefined && (!Number.isInteger(req.videoCrf) || !inRange(req.videoCrf, L.minCrf, L.maxCrf))) {
        errors.push(`Video CRF must be ${L.minCrf}–${L.maxCrf}`);
    }
    if (req.tiledDecode !== undefined && typeof req.tiledDecode !== 'boolean') errors.push('tiledDecode must be true or false');
    errors.push(...validateVideoUpscale(req.upscale));
    if (req.refImageSize !== 'match' && req.refImageSize !== 'max') errors.push('Reference image size must be "match" or "max"');

    checkAsset(req.firstFrame, 'image', 'First frame', errors);
    checkAsset(req.lastFrame, 'image', 'Last frame', errors);
    checkAsset(req.portrait, 'image', 'Portrait', errors);
    checkAsset(req.lipsyncAudio, 'audio', 'Lip-sync audio', errors);
    checkAsset(req.cameraVideo, 'video', 'Camera video', errors);
    (req.refImages ?? []).forEach((a, i) => checkAsset(a, 'image', `Reference image ${i + 1}`, errors));
    (req.refVideos ?? []).forEach((v, i) => checkAsset(v.video, 'video', `Reference video ${i + 1}`, errors));
    (req.refAudios ?? []).forEach((a, i) => checkAsset(a, 'audio', `Reference audio ${i + 1}`, errors));
    (req.keyframes ?? []).forEach((k, i) => {
        checkAsset(k.image, 'image', `Keyframe ${i + 1} image`, errors);
        checkAsset(k.audio, 'audio', `Keyframe ${i + 1} audio`, errors);
        if (!k.image && !k.audio) errors.push(`Keyframe ${i + 1} needs an image or audio`);
        if (!Number.isInteger(k.frameIdx)) errors.push(`Keyframe ${i + 1} frame index must be an integer`);
        else {
            const frames = alignFrameCount(req.length);
            const resolved = k.frameIdx >= 0 ? k.frameIdx : frames + k.frameIdx;
            if (resolved < 0 || resolved >= frames) errors.push(`Keyframe ${i + 1} frame ${k.frameIdx} is outside the ${frames}-frame video`);
        }
    });
    if ((req.keyframes?.length ?? 0) > L.maxKeyframes) errors.push(`At most ${L.maxKeyframes} keyframes`);
    if ((req.refImages?.length ?? 0) > L.maxRefImages) errors.push(`At most ${L.maxRefImages} reference images`);
    if ((req.refVideos?.length ?? 0) > L.maxRefVideos) errors.push(`At most ${L.maxRefVideos} reference videos`);
    if ((req.refAudios?.length ?? 0) > L.maxRefAudios) errors.push(`At most ${L.maxRefAudios} reference audio clips`);
    (req.refVideos ?? []).forEach((v, i) => {
        if (v.useSoundtrack && v.video.hasAudio === false) errors.push(`Reference video ${i + 1} has no audio track`);
    });

    switch (req.mode) {
        case 'i2v':
            if (!req.firstFrame) errors.push('Image → Video needs a start image');
            break;
        case 'fl2v':
            if (!req.firstFrame && !req.lastFrame && !(req.keyframes?.length)) {
                errors.push('Add a first frame, a last frame, or a keyframe');
            }
            break;
        case 'ref2v':
            if (!req.refImages?.length && !req.refVideos?.length && !req.refAudios?.length) {
                errors.push('Add at least one reference image, video or audio');
            }
            break;
        case 'lipsync':
            if (!req.lipsyncAudio) errors.push('Lip-sync needs an audio track');
            break;
        case 'camera':
            if (!req.cameraVideo) errors.push('Camera Motion needs a reference video');
            break;
    }
    return errors;
}

/** Requested length in frames from `length` (frames) or `duration`/`durationSeconds` (seconds, "10" or "10s"). */
export function requestedFrames(raw: Record<string, unknown>): number | null {
    const n = (v: unknown) => {
        const x = typeof v === 'string' ? parseFloat(v) : v;
        return typeof x === 'number' && Number.isFinite(x) && x > 0 ? x : null;
    };
    const frames = n(raw.length);
    if (frames != null) return clampFrameCount(frames);
    const sec = n(raw.durationSeconds ?? raw.duration);
    return sec != null ? secondsToFrames(sec) : null;
}

/** Coerce an untrusted JSON body into a request (numbers clamped, unknown keys dropped). */
export function normalizeMiniMaxH3Request(raw: Record<string, unknown>): MiniMaxH3Request {
    const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
    const asset = (v: unknown): LocalAssetRef | undefined => {
        if (!v || typeof v !== 'object') return undefined;
        const a = v as Record<string, unknown>;
        if (typeof a.name !== 'string' || typeof a.kind !== 'string') return undefined;
        return {
            name: a.name,
            kind: a.kind as LocalAssetRef['kind'],
            hasAudio: typeof a.hasAudio === 'boolean' ? a.hasAudio : undefined,
            duration: typeof a.duration === 'number' ? a.duration : undefined,
            originalName: typeof a.originalName === 'string' ? a.originalName.slice(0, 200) : undefined,
        };
    };
    const assets = (v: unknown) => (Array.isArray(v) ? v.map(asset).filter((a): a is LocalAssetRef => !!a) : undefined);
    const d = MINIMAX_H3_DEFAULTS;
    const L = MINIMAX_H3_LIMITS;
    return {
        mode: (typeof raw.mode === 'string' ? raw.mode : d.mode) as MiniMaxH3Mode,
        prompt: typeof raw.prompt === 'string' ? raw.prompt.slice(0, 8000) : '',
        width: Math.round(num(raw.width, 512)),
        height: Math.round(num(raw.height, 512)),
        // Frames (`length`) win; otherwise a seconds `duration` / `durationSeconds`
        // (what /api/models advertises and the cloud's video dock sends) maps to frames.
        // Never silently falls back to the 5s default when a length was requested.
        length: requestedFrames(raw) ?? d.length,
        steps: Math.round(num(raw.steps, d.steps)),
        // Anything below 0 means "random"; above the safe-integer range can't round-trip JSON exactly.
        seed: clamp(Math.round(num(raw.seed, d.seed)), -1, L.maxSeed),
        generateAudio: typeof raw.generateAudio === 'boolean' ? raw.generateAudio : d.generateAudio,
        refImageSize: raw.refImageSize === 'max' ? 'max' : 'match',
        firstFrame: asset(raw.firstFrame),
        lastFrame: asset(raw.lastFrame),
        keyframes: Array.isArray(raw.keyframes)
            ? raw.keyframes.map((k) => {
                const kf = (k ?? {}) as Record<string, unknown>;
                return { image: asset(kf.image), audio: asset(kf.audio), frameIdx: Math.round(num(kf.frameIdx, 0)) };
            })
            : undefined,
        refImages: assets(raw.refImages),
        refVideos: Array.isArray(raw.refVideos)
            ? raw.refVideos
                .map((v) => {
                    const rv = (v ?? {}) as Record<string, unknown>;
                    const video = asset(rv.video);
                    return video ? { video, useSoundtrack: rv.useSoundtrack === true } : undefined;
                })
                .filter((v): v is MiniMaxH3RefVideo => !!v)
            : undefined,
        refAudios: assets(raw.refAudios),
        lipsyncAudio: asset(raw.lipsyncAudio),
        lipsyncAudioMode: raw.lipsyncAudioMode === 'reference' ? 'reference' : 'anchor',
        portrait: asset(raw.portrait),
        cameraVideo: asset(raw.cameraVideo),
        loraStrength: clamp(num(raw.loraStrength, d.loraStrength), L.minLoraStrength, L.maxLoraStrength),
        shiftVideo: clamp(num(raw.shiftVideo, d.shiftVideo), L.minShift, L.maxShift),
        shiftAudio: clamp(num(raw.shiftAudio, d.shiftAudio), L.minShift, L.maxShift),
        // Unknown names are kept (trimmed) so validate can reject them with a clear
        // message instead of silently rendering with a different sampler.
        sampler: typeof raw.sampler === 'string' ? raw.sampler.slice(0, 64) : d.sampler,
        scheduler: typeof raw.scheduler === 'string' ? raw.scheduler.slice(0, 64) : d.scheduler,
        tiledDecode: raw.tiledDecode === true,
        videoCrf: clamp(Math.round(num(raw.videoCrf, d.videoCrf)), L.minCrf, L.maxCrf),
        upscale: normalizeVideoUpscale(raw.upscale),
    };
}

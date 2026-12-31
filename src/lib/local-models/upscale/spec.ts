/**
 * Local upscaling — client-safe spec shared by the image models, MiniMax H3
 * video, and the upscale-only jobs ("Upscale to 4K" on a finished result).
 *
 * Models are an allowlist: requests carry short ids ('ultrasharp', 'seedvr2'…)
 * and the graph builders only ever put the filenames from these tables into
 * ComfyUI loaders. Sizes, targets and strengths are clamped by normalize*.
 *
 * No server imports — safe in client components.
 */

/** Upscale-only local jobs ("Upscale to 4K" on a finished result) — hidden from the model picker. */
export const UPSCALE_IMAGE_MODEL_ID = 'local/upscale-image';
export const UPSCALE_VIDEO_MODEL_ID = 'local/upscale-video';

export type UpscaleTarget = '2k' | '4k' | 'x2' | 'x3' | 'x4';
export type ImageUpscaleMethod = 'sharpen' | 'detail';
export type VideoUpscaleMethod = 'rtx' | 'seedvr2';
export type UpscaleModelId = 'ultrasharp' | 'realesrgan';

export interface UpscaleChoice<T extends string> {
    id: T;
    label: string;
    hint: string;
}

export const UPSCALE_TARGETS: (UpscaleChoice<UpscaleTarget> & { longSide?: number; factor?: number })[] = [
    { id: '2k', label: '2K', hint: '2560 px on the long side', longSide: 2560 },
    { id: '4k', label: '4K', hint: '3840 px on the long side', longSide: 3840 },
    { id: 'x2', label: '2×', hint: 'twice the size', factor: 2 },
    { id: 'x3', label: '3×', hint: 'three times the size', factor: 3 },
    { id: 'x4', label: '4×', hint: 'four times the size', factor: 4 },
];

/** 4× ESRGAN-family models in ComfyUI's models/upscale_models (sha256 = the Hugging Face LFS oid). */
export const UPSCALE_MODELS: (UpscaleChoice<UpscaleModelId> & { file: string; bytes: number; sha256: string; source: string; scale: 4 })[] = [
    {
        id: 'ultrasharp',
        label: 'Crisp',
        hint: 'Sharp edges and fine texture — great for illustration and product shots',
        file: '4x-UltraSharp.safetensors',
        bytes: 66_864_028,
        sha256: '36a340b5509b699d2c06cb445ddc1d3d39199ac734d889ed6d7915f60e05bcbc',
        source: 'https://huggingface.co/Kim2091/UltraSharp/resolve/main/4x-UltraSharp.safetensors',
        scale: 4,
    },
    {
        id: 'realesrgan',
        label: 'Natural',
        hint: 'Cleaner and smoother — good for photos and skin',
        file: 'RealESRGAN_x4plus.safetensors',
        bytes: 66_857_836,
        sha256: '37f9a931c215f040aa6d50f711f2cb115f713c46df1d0d6469a8bd7bfe9a60bb',
        source: 'https://huggingface.co/Comfy-Org/Real-ESRGAN/resolve/main/RealESRGAN_x4plus.safetensors',
        scale: 4,
    },
];

/** SeedVR2 3B (int8) — the official ComfyUI "Upscale Video (SeedVR2 3B Int8)" blueprint's weights. */
export const SEEDVR2_FILES = {
    unet: {
        file: 'seedvr2_3b_int8_convrot.safetensors',
        folder: 'diffusion_models',
        bytes: 3_458_259_704,
        sha256: 'c3dec8bcc5916843a8a858572970597462e1f2dc598d6dfd818f6cd40f53a157',
        source: 'https://huggingface.co/Comfy-Org/SeedVR2/resolve/main/diffusion_models/seedvr2_3b_int8_convrot.safetensors',
    },
    vae: {
        file: 'seedvr2_ema_vae_fp16.safetensors',
        folder: 'vae',
        bytes: 501_324_814,
        sha256: '20678548f420d98d26f11442d3528f8b8c94e57ee046ef93dbb7633da8612ca1',
        source: 'https://huggingface.co/Comfy-Org/SeedVR2/resolve/main/vae/seedvr2_ema_vae_fp16.safetensors',
    },
} as const;

export const IMAGE_UPSCALE_METHODS: UpscaleChoice<ImageUpscaleMethod>[] = [
    { id: 'sharpen', label: 'Fast sharpen', hint: 'An upscaling model enlarges the picture — a few seconds' },
    { id: 'detail', label: 'Add real detail', hint: 'Enlarges, then re-draws it tile by tile with the same model — slower, adds genuine detail' },
];

export const VIDEO_UPSCALE_METHODS: UpscaleChoice<VideoUpscaleMethod>[] = [
    { id: 'rtx', label: 'Fast', hint: 'NVIDIA RTX Video Super Resolution — seconds, clean and stable' },
    { id: 'seedvr2', label: 'Best', hint: 'SeedVR2 video restoration — much slower, restores real detail, no flicker' },
];

/**
 * Prompt for the "Add real detail" tiles. Subject-free on purpose: with the
 * user's prompt every tile — even an empty patch of sky — tries to paint the
 * subject ("lighthouse") and faint copies appear. No style words either, so an
 * illustration isn't pushed towards a photo.
 */
export const DETAIL_TILE_PROMPT = 'highly detailed, sharp focus, crisp fine texture, clean high resolution';

export const UPSCALE_LIMITS = {
    /** 4096×4096 — keeps a 4K square image possible. */
    imageMaxPixels: 4096 * 4096,
    imageMaxLongSide: 5120,
    /** UHD. */
    videoMaxPixels: 3840 * 2160,
    videoMaxLongSide: 3840,
    minDetail: 0.1,
    maxDetail: 0.6,
    defaultDetail: 0.3,
    /** "Add real detail" tiles: the image models' native ~1 MP, with a feathered overlap. */
    tileSize: 1024,
    tileOverlap: 128,
} as const;

export interface ImageUpscaleRequest {
    target: UpscaleTarget;
    method: ImageUpscaleMethod;
    /** The ESRGAN model used to enlarge (both methods start with it). */
    model: UpscaleModelId;
    /** "detail" only: denoise of the re-draw pass. */
    detail?: number;
}

export interface VideoUpscaleRequest {
    target: UpscaleTarget;
    method: VideoUpscaleMethod;
}

/** Panel state (persisted); `enabled: false` = no upscale field in the request. */
export interface ImageUpscaleSettings extends ImageUpscaleRequest {
    enabled: boolean;
    detail: number;
}

export interface VideoUpscaleSettings extends VideoUpscaleRequest {
    enabled: boolean;
}

export const DEFAULT_IMAGE_UPSCALE: ImageUpscaleSettings = {
    enabled: false, target: '4k', method: 'sharpen', model: 'ultrasharp', detail: UPSCALE_LIMITS.defaultDetail,
};
export const DEFAULT_VIDEO_UPSCALE: VideoUpscaleSettings = { enabled: false, target: '4k', method: 'seedvr2' };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** Multiples of 16: the image VAEs / tile grid need it; 3840×2160 and 2560×1440 already are. */
const m16 = (v: number) => Math.max(16, Math.round(v / 16) * 16);
const isTarget = (v: unknown): v is UpscaleTarget => UPSCALE_TARGETS.some(t => t.id === v);

export function upscaleModelFile(id: UpscaleModelId | string | undefined): string {
    return (UPSCALE_MODELS.find(m => m.id === id) ?? UPSCALE_MODELS[0]).file;
}

/** Standard frame shapes a 2K/4K target snaps to (so a ~16:9 render becomes exactly 3840×2160). */
const STANDARD_RATIOS = [16 / 9, 9 / 16, 1, 4 / 3, 3 / 4, 21 / 9, 9 / 21, 3 / 2, 2 / 3];

export interface UpscaleSize {
    width: number;
    height: number;
    /** The source aspect was snapped to a standard one: ImageScale crops the centre (≤ ~4%). */
    cropped: boolean;
    /** The request asked for more than the cap and was scaled down. */
    capped: boolean;
    /** Linear factor from the source. */
    scale: number;
}

/**
 * Output size for an upscale target. 2K/4K put 2560/3840 on the long side,
 * snapping a near-standard aspect (within 4%) to the standard frame; ×N
 * multiplies. Always a multiple of 16 and inside the kind's pixel cap.
 */
export function upscaleTargetSize(srcW: number, srcH: number, target: UpscaleTarget, kind: 'image' | 'video'): UpscaleSize {
    const t = UPSCALE_TARGETS.find(x => x.id === target) ?? UPSCALE_TARGETS[1];
    const srcRatio = srcW / srcH;
    let ratio = srcRatio;
    let w: number;
    let h: number;
    if (t.longSide) {
        const std = STANDARD_RATIOS.find(r => Math.abs(Math.log(r / srcRatio)) < 0.04);
        if (std) ratio = std;
        if (ratio >= 1) { w = t.longSide; h = t.longSide / ratio; } else { h = t.longSide; w = t.longSide * ratio; }
    } else {
        w = srcW * (t.factor ?? 2);
        h = srcH * (t.factor ?? 2);
    }
    const maxPixels = kind === 'video' ? UPSCALE_LIMITS.videoMaxPixels : UPSCALE_LIMITS.imageMaxPixels;
    const maxLong = kind === 'video' ? UPSCALE_LIMITS.videoMaxLongSide : UPSCALE_LIMITS.imageMaxLongSide;
    let capped = false;
    const shrink = Math.min(1, Math.sqrt(maxPixels / (w * h)), maxLong / Math.max(w, h));
    if (shrink < 0.999) { w *= shrink; h *= shrink; capped = true; }
    const width = m16(w);
    const height = m16(h);
    return {
        width,
        height,
        cropped: Math.abs(Math.log((width / height) / srcRatio)) > 0.005,
        capped,
        scale: width / srcW,
    };
}

/** Tiles the "Add real detail" pass samples (mirrors ComfyUI's SplitImageToTileList grid). */
export function detailTileCount(width: number, height: number): number {
    const T = UPSCALE_LIMITS.tileSize;
    const stride = Math.round(Math.max(T * 0.25, T - UPSCALE_LIMITS.tileOverlap));
    const axis = (len: number) => {
        let n = 0;
        for (let p = 0; ; p += stride) {
            n += 1;
            if (Math.min(p + T, len) >= len) break;
        }
        return n;
    };
    return axis(width) * axis(height);
}

/** Passes of the "Add real detail" re-draw: the base pass count scaled by the strength, at least 2. */
export function detailPasses(baseSteps: number, detail: number): number {
    return clamp(Math.round(baseSteps * detail), 2, 12);
}

// ── Request coercion (server input is untrusted) ────────────────────────────

export function normalizeImageUpscale(raw: unknown): ImageUpscaleRequest | undefined {
    if (!raw || typeof raw !== 'object') return undefined;
    const r = raw as Record<string, unknown>;
    const method: ImageUpscaleMethod = r.method === 'detail' ? 'detail' : 'sharpen';
    return {
        // Unknown targets/models are kept (trimmed) so validate can say so.
        target: (typeof r.target === 'string' ? r.target.slice(0, 8) : '4k') as UpscaleTarget,
        method,
        model: (typeof r.model === 'string' ? r.model.slice(0, 24) : 'ultrasharp') as UpscaleModelId,
        ...(method === 'detail'
            ? { detail: clamp(typeof r.detail === 'number' && Number.isFinite(r.detail) ? r.detail : UPSCALE_LIMITS.defaultDetail, UPSCALE_LIMITS.minDetail, UPSCALE_LIMITS.maxDetail) }
            : {}),
    };
}

export function validateImageUpscale(u: ImageUpscaleRequest | undefined): string[] {
    if (!u) return [];
    const errors: string[] = [];
    if (!isTarget(u.target)) errors.push(`Unknown upscale target "${String(u.target).slice(0, 8)}"`);
    if (u.method !== 'sharpen' && u.method !== 'detail') errors.push('Upscale method must be "sharpen" or "detail"');
    if (!UPSCALE_MODELS.some(m => m.id === u.model)) errors.push(`Unknown upscaler "${String(u.model).slice(0, 24)}"`);
    if (u.method === 'detail') {
        if (u.detail === undefined || !Number.isFinite(u.detail) || u.detail < UPSCALE_LIMITS.minDetail || u.detail > UPSCALE_LIMITS.maxDetail) {
            errors.push(`"How much new detail" must be ${UPSCALE_LIMITS.minDetail}–${UPSCALE_LIMITS.maxDetail}`);
        }
    } else if (u.detail !== undefined) {
        errors.push('"How much new detail" only applies to "Add real detail"');
    }
    return errors;
}

export function normalizeVideoUpscale(raw: unknown): VideoUpscaleRequest | undefined {
    if (!raw || typeof raw !== 'object') return undefined;
    const r = raw as Record<string, unknown>;
    return {
        target: (typeof r.target === 'string' ? r.target.slice(0, 8) : '4k') as UpscaleTarget,
        method: (typeof r.method === 'string' ? r.method.slice(0, 16) : 'seedvr2') as VideoUpscaleMethod,
    };
}

export function validateVideoUpscale(u: VideoUpscaleRequest | undefined): string[] {
    if (!u) return [];
    const errors: string[] = [];
    if (!isTarget(u.target)) errors.push(`Unknown upscale target "${String(u.target).slice(0, 8)}"`);
    if (!VIDEO_UPSCALE_METHODS.some(m => m.id === u.method)) errors.push(`Unknown video upscale method "${String(u.method).slice(0, 16)}"`);
    return errors;
}

/** Settings → request field (undefined when the upscale is off). */
export function imageUpscaleRequest(s: ImageUpscaleSettings): ImageUpscaleRequest | undefined {
    if (!s.enabled) return undefined;
    return s.method === 'detail'
        ? { target: s.target, method: s.method, model: s.model, detail: s.detail }
        : { target: s.target, method: s.method, model: s.model };
}

export function videoUpscaleRequest(s: VideoUpscaleSettings): VideoUpscaleRequest | undefined {
    return s.enabled ? { target: s.target, method: s.method } : undefined;
}

export function sanitizeImageUpscaleSettings(raw: unknown): ImageUpscaleSettings {
    const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const d = DEFAULT_IMAGE_UPSCALE;
    return {
        enabled: r.enabled === true,
        target: isTarget(r.target) ? r.target : d.target,
        method: r.method === 'detail' ? 'detail' : 'sharpen',
        model: UPSCALE_MODELS.some(m => m.id === r.model) ? (r.model as UpscaleModelId) : d.model,
        detail: clamp(typeof r.detail === 'number' && Number.isFinite(r.detail) ? r.detail : d.detail, UPSCALE_LIMITS.minDetail, UPSCALE_LIMITS.maxDetail),
    };
}

export function sanitizeVideoUpscaleSettings(raw: unknown): VideoUpscaleSettings {
    const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const d = DEFAULT_VIDEO_UPSCALE;
    return {
        enabled: r.enabled === true,
        target: isTarget(r.target) ? r.target : d.target,
        method: VIDEO_UPSCALE_METHODS.some(m => m.id === r.method) ? (r.method as VideoUpscaleMethod) : d.method,
    };
}

// ── Speed / memory read-out ─────────────────────────────────────────────────

export interface UpscaleEstimate {
    seconds: number;
    label: string;
    warnings: { level: 'info' | 'warn'; text: string }[];
}

function secondsLabel(s: number): string {
    if (s < 60) return `~${Math.max(2, Math.round(s))} s`;
    if (s < 3600) return `~${Math.round(s / 60)} min`;
    return `~${(s / 3600).toFixed(1)} h`;
}

/**
 * Rough RTX 5090 figures (other apps holding ~13 GB), measured on this box:
 * 4× ESRGAN of a 2.4 MP image ≈ 12 s; "Add real detail" at 4K ≈ 15 tiles ×
 * ~2.2 s (Krea 2); RTX VSR + h264 at 4K ≈ 0.7 s per frame (243 frames in
 * 2m47s); SeedVR2 3B at 4K ≈ 8–15 s per frame (22 frames: 353 s with context
 * frames, ~half without).
 */
export function estimateImageUpscale(p: {
    srcW: number;
    srcH: number;
    batch: number;
    upscale: ImageUpscaleRequest;
    baseSteps: number;
    secondsPerStepMp: number;
}): UpscaleEstimate {
    const size = upscaleTargetSize(p.srcW, p.srcH, p.upscale.target, 'image');
    const srcMp = (p.srcW * p.srcH) / 1e6;
    let seconds = 4 + 3.5 * srcMp * p.batch;
    const warnings: UpscaleEstimate['warnings'] = [];
    if (p.upscale.method === 'detail') {
        const tiles = detailTileCount(size.width, size.height);
        const passes = detailPasses(p.baseSteps, p.upscale.detail ?? UPSCALE_LIMITS.defaultDetail);
        seconds += p.batch * tiles * (passes * p.secondsPerStepMp * 1.05 + 1.2);
        if ((p.upscale.detail ?? 0) > 0.45) {
            warnings.push({ level: 'warn', text: 'This much new detail can change faces and small text — try 0.25–0.35 first.' });
        }
    }
    if (size.capped) warnings.push({ level: 'info', text: `Capped at ${size.width}×${size.height} (the local upscale limit).` });
    if (size.cropped) warnings.push({ level: 'info', text: 'The picture is trimmed very slightly at the edges to fit the standard frame.' });
    if (size.width * size.height * p.batch > 30e6) {
        warnings.push({ level: 'info', text: 'Upscaling a large batch holds a lot of memory — fewer images at once is gentler.' });
    }
    return { seconds, label: secondsLabel(seconds), warnings };
}

export function estimateVideoUpscale(p: {
    srcW: number;
    srcH: number;
    frames: number;
    upscale: VideoUpscaleRequest;
}): UpscaleEstimate & { width: number; height: number } {
    const size = upscaleTargetSize(p.srcW, p.srcH, p.upscale.target, 'video');
    const outMp = (size.width * size.height) / 1e6;
    const warnings: UpscaleEstimate['warnings'] = [];
    let seconds: number;
    if (p.upscale.method === 'rtx') {
        seconds = 10 + p.frames * 0.085 * outMp;
    } else {
        seconds = 40 + p.frames * 1.2 * outMp;
        if (p.frames * outMp > 800) {
            warnings.push({ level: 'warn', text: 'Long clip at this size — Best upscaling will take a long time. Fast is much quicker.' });
        }
        warnings.push({ level: 'info', text: 'Best upscaling works through the clip in chunks sized to the free GPU memory.' });
    }
    if (size.capped) warnings.push({ level: 'info', text: `Capped at ${size.width}×${size.height} (4K is the video limit).` });
    if (size.cropped) warnings.push({ level: 'info', text: 'The frame is trimmed very slightly at the edges to fit the standard shape.' });
    return { seconds, label: secondsLabel(seconds), warnings, width: size.width, height: size.height };
}

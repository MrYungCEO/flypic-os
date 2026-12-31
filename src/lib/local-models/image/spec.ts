/**
 * Local IMAGE models — shared, client-safe spec.
 *
 * Every local image model (Krea 2 Turbo, FLUX.2 Klein 9B, SDXL) is described
 * by a LocalImageModelSpec: its modes, limits, Draft / Standard / Best presets,
 * the sampler / scheduler vocabulary it accepts, whether it runs CFG, and a
 * fixed LoRA allowlist. The request normalizer + validator below are generic
 * over that spec, so the server clamps and rejects exactly what the UI offers.
 *
 * No server imports — safe in client components.
 */

import { isValidAssetName, type LocalAssetRef } from '../minimax-h3/spec';
import { normalizeImageUpscale, validateImageUpscale, type ImageUpscaleRequest } from '../upscale/spec';

export type { LocalAssetRef };

export type LocalImageMode = 't2i' | 'edit';
export type LocalImagePreset = 'draft' | 'standard' | 'best';
/** The studio's image aspect buttons. */
export type LocalImageAspect = '1:1' | '16:9' | '9:16' | '4:3' | '3:4';

export const LOCAL_IMAGE_ASPECTS: LocalImageAspect[] = ['1:1', '16:9', '9:16', '4:3', '3:4'];
export const LOCAL_IMAGE_PRESETS: { id: LocalImagePreset; label: string; hint: string }[] = [
    { id: 'draft', label: 'Draft', hint: 'fastest' },
    { id: 'standard', label: 'Standard', hint: 'the model’s usual settings' },
    { id: 'best', label: 'Best', hint: 'more passes' },
];

export interface LocalImageChoice {
    id: string;
    label: string;
    hint: string;
}

export interface LocalImageModeInfo {
    id: LocalImageMode;
    label: string;
    short: string;
    description: string;
}

/**
 * One allowlisted LoRA. Clients send `id`; the graph builders only ever put
 * `file` (from this table) into LoraLoaderModelOnly, so a request can't point
 * the loader at an arbitrary file.
 */
export interface LocalImageLora {
    id: string;
    /** Plain-language name shown in the picker. */
    label: string;
    hint: string;
    /** Exact filename in ComfyUI's models/loras. */
    file: string;
    /** Size the safetensors header declares; a smaller file is an incomplete download. */
    bytes: number;
    /** Words the LoRA was trained on; added to the prompt automatically. */
    trigger?: string;
    triggerPlacement: 'prefix' | 'suffix';
    defaultStrength: number;
}

/** Everything a Draft / Standard / Best preset fills in. */
export interface LocalImageQualitySettings {
    /** Pixel budget from a preset, or 'custom' → exact width/height below. */
    size: LocalImagePreset | 'custom';
    /** Only used when size === 'custom'. */
    width: number;
    height: number;
    steps: number;
    sampler: string;
    scheduler: string;
    /** Ignored for models without CFG. */
    cfg: number;
}

export interface LocalImageModelSpec {
    modelId: string;
    name: string;
    /** Short model name for the local bar / progress text. */
    short: string;
    family: 'krea2' | 'flux2-klein' | 'sdxl';
    description: string;
    modes: LocalImageModeInfo[];
    edit: {
        /** reference = the model reads the images as references; img2img = the image is the starting canvas. */
        kind: 'reference' | 'img2img';
        maxImages: number;
    };
    limits: {
        minDim: number;
        maxDim: number;
        dimStep: number;
        minSteps: number;
        maxSteps: number;
        maxBatch: number;
        /** Pixel area the model is at home at; bigger renders get a warning. */
        nativePixels: number;
    };
    /** Absent = guidance-distilled model (CFG off, no negative prompt). */
    cfg?: { min: number; max: number; step: number; default: number };
    negativePrompt: boolean;
    samplers: readonly string[];
    samplerPicks: LocalImageChoice[];
    schedulers: readonly string[];
    schedulerPicks: LocalImageChoice[];
    loras: LocalImageLora[];
    presets: Record<LocalImagePreset, LocalImageQualitySettings & { pixels: number }>;
    /** img2img only: default "How much to change". */
    defaultDenoise?: number;
    /** Reference-token tiers (Krea 2 edit). */
    refDetails?: LocalImageChoice[];
    defaultRefDetail?: string;
    /** Rough RTX 5090 seconds per pass per megapixel, model loaded (speed read-out only). */
    secondsPerStepMp: number;
}

export interface LocalImageLoraChoice {
    id: string;
    strength: number;
}

export interface LocalImageRequest {
    mode: LocalImageMode;
    prompt: string;
    /** Models with CFG only. */
    negativePrompt?: string;
    width: number;
    height: number;
    batchSize: number;
    steps: number;
    sampler: string;
    scheduler: string;
    /** Models with CFG only. */
    cfg?: number;
    /** -1 → random. */
    seed: number;
    lora?: LocalImageLoraChoice;
    /** Edit mode: references (reference models) or the starting image (img2img). */
    images?: LocalAssetRef[];
    /** img2img only: 0.05–1, how far the result may move away from the input. */
    denoise?: number;
    /** Krea 2 edit only: how much detail of each reference the model sees. */
    refDetail?: string;
    /** Upscale the finished images (absent = keep the rendered size). */
    upscale?: ImageUpscaleRequest;
}

export const LOCAL_IMAGE_LIMITS = {
    maxPromptChars: 8000,
    minLoraStrength: 0,
    maxLoraStrength: 1.5,
    minDenoise: 0.05,
    maxDenoise: 1,
    /** RandomNoise takes u64; keep seeds exact in JS. */
    maxSeed: Number.MAX_SAFE_INTEGER,
} as const;

// ── Shared sampling vocab ───────────────────────────────────────────────────
// From this ComfyUI's /object_info (KSamplerSelect.sampler_name,
// BasicScheduler.scheduler). Left out on purpose: `*_cfg_pp` / `cfgpp_*`
// (need a CFG ≈ 1 guidance variant these graphs don't use) and `dpm_adaptive`
// (ignores the pass count and can run for a very long time).

export const LOCAL_IMAGE_SAMPLERS = [
    'euler', 'euler_ancestral', 'heun', 'heunpp2', 'exp_heun_2_x0', 'exp_heun_2_x0_sde',
    'dpm_2', 'dpm_2_ancestral', 'lms', 'dpm_fast', 'dpmpp_2s_ancestral', 'dpmpp_sde', 'dpmpp_sde_gpu',
    'dpmpp_2m', 'dpmpp_2m_sde', 'dpmpp_2m_sde_gpu', 'dpmpp_2m_sde_heun', 'dpmpp_2m_sde_heun_gpu',
    'dpmpp_3m_sde', 'dpmpp_3m_sde_gpu', 'ddpm', 'lcm', 'ipndm', 'ipndm_v', 'deis',
    'res_multistep', 'res_multistep_ancestral', 'gradient_estimation', 'er_sde',
    'seeds_2', 'seeds_3', 'sa_solver', 'sa_solver_pece', 'ddim', 'uni_pc', 'uni_pc_bh2',
] as const;

export const LOCAL_IMAGE_BASIC_SCHEDULERS = [
    'simple', 'sgm_uniform', 'karras', 'exponential', 'ddim_uniform', 'beta', 'normal', 'linear_quadratic', 'kl_optimal',
] as const;

// ── Helpers ─────────────────────────────────────────────────────────────────

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

export function toLocalImageAspect(aspect: string): LocalImageAspect {
    return (LOCAL_IMAGE_ASPECTS as string[]).includes(aspect) ? (aspect as LocalImageAspect) : '1:1';
}

/** Closest supported aspect to a width/height ratio (compared in log space). */
export function nearestLocalImageAspect(ratio: number): LocalImageAspect {
    const dist = (a: LocalImageAspect) => {
        const [w, h] = a.split(':').map(Number);
        return Math.abs(Math.log(ratio) - Math.log(w / h));
    };
    return LOCAL_IMAGE_ASPECTS.reduce((best, a) => (dist(a) < dist(best) ? a : best));
}

/** "16:9"-style label for a size (known aspects matched within 3%). */
export function imageAspectLabel(width: number, height: number): string {
    const known = LOCAL_IMAGE_ASPECTS.find((a) => {
        const [w, h] = a.split(':').map(Number);
        return Math.abs(w / h - width / height) < 0.03;
    });
    if (known) return known;
    const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
    const g = gcd(width, height) || 1;
    return `${width / g}:${height / g}`;
}

/** Snap a dimension to the model's grid inside its supported range. */
export function snapImageDimension(spec: LocalImageModelSpec, v: number): number {
    const L = spec.limits;
    return clamp(Math.round(v / L.dimStep) * L.dimStep, L.minDim, L.maxDim);
}

/** Width/height for an aspect + pixel budget, each axis snapped to the model grid. */
export function resolveImageDimensions(spec: LocalImageModelSpec, aspect: LocalImageAspect, preset: LocalImagePreset): { width: number; height: number } {
    const [aw, ah] = aspect.split(':').map(Number);
    const pixels = spec.presets[preset].pixels;
    const h = Math.sqrt((pixels * ah) / aw);
    const w = (h * aw) / ah;
    return { width: snapImageDimension(spec, w), height: snapImageDimension(spec, h) };
}

/** Render size: exact width/height in Custom size, else the aspect scaled to the preset's pixel budget. */
export function effectiveImageDimensions(spec: LocalImageModelSpec, settings: LocalImageQualitySettings, aspect: string): { width: number; height: number } {
    if (settings.size === 'custom') return { width: settings.width, height: settings.height };
    return resolveImageDimensions(spec, toLocalImageAspect(aspect), settings.size);
}

export function presetSettings(spec: LocalImageModelSpec, preset: LocalImagePreset): LocalImageQualitySettings {
    const p = spec.presets[preset];
    return { size: p.size, width: p.width, height: p.height, steps: p.steps, sampler: p.sampler, scheduler: p.scheduler, cfg: p.cfg };
}

export function imageSettingsEqual(spec: LocalImageModelSpec, a: LocalImageQualitySettings, b: LocalImageQualitySettings): boolean {
    if ((a.size === 'custom') !== (b.size === 'custom')) return false;
    if (a.size === 'custom' || b.size === 'custom') {
        if (a.width !== b.width || a.height !== b.height) return false;
    } else if (spec.presets[a.size].pixels !== spec.presets[b.size].pixels) {
        // Presets that share a pixel budget (Standard / Best) render the same size.
        return false;
    }
    return a.steps === b.steps
        && a.sampler === b.sampler
        && a.scheduler === b.scheduler
        && (!spec.cfg || Math.abs(a.cfg - b.cfg) < 1e-6);
}

/** The preset these settings match exactly, or null (= "Custom"). */
export function matchingImagePreset(spec: LocalImageModelSpec, s: LocalImageQualitySettings): LocalImagePreset | null {
    return LOCAL_IMAGE_PRESETS.map(p => p.id).find(p => imageSettingsEqual(spec, s, presetSettings(spec, p))) ?? null;
}

/** Coerce stored/untrusted settings, falling back per field to `fallback`. */
export function sanitizeImageQualitySettings(spec: LocalImageModelSpec, raw: unknown, fallback: LocalImageQualitySettings): LocalImageQualitySettings {
    const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const L = spec.limits;
    const size = r.size === 'custom' || LOCAL_IMAGE_PRESETS.some(p => p.id === r.size)
        ? (r.size as LocalImageQualitySettings['size'])
        : fallback.size;
    return {
        size,
        width: snapImageDimension(spec, num(r.width, fallback.width)),
        height: snapImageDimension(spec, num(r.height, fallback.height)),
        steps: clamp(Math.round(num(r.steps, fallback.steps)), L.minSteps, L.maxSteps),
        sampler: typeof r.sampler === 'string' && spec.samplers.includes(r.sampler) ? r.sampler : fallback.sampler,
        scheduler: typeof r.scheduler === 'string' && spec.schedulers.includes(r.scheduler) ? r.scheduler : fallback.scheduler,
        cfg: spec.cfg ? clamp(num(r.cfg, fallback.cfg), spec.cfg.min, spec.cfg.max) : fallback.cfg,
    };
}

export function findLora(spec: LocalImageModelSpec, id: string | undefined): LocalImageLora | undefined {
    return id ? spec.loras.find(l => l.id === id) : undefined;
}

/** Prompt actually encoded: the LoRA's trigger words are added for the creator. */
export function effectiveImagePrompt(spec: LocalImageModelSpec, req: Pick<LocalImageRequest, 'prompt' | 'lora'>): string {
    const prompt = req.prompt.trim();
    const lora = findLora(spec, req.lora?.id);
    if (!lora?.trigger || (req.lora?.strength ?? 0) <= 0) return prompt;
    if (prompt.toLowerCase().includes(lora.trigger.toLowerCase())) return prompt;
    if (!prompt) return lora.trigger;
    return lora.triggerPlacement === 'prefix' ? `${lora.trigger}, ${prompt}` : `${prompt}, ${lora.trigger}`;
}

// ── Request normalize + validate ────────────────────────────────────────────

/** Coerce an untrusted JSON body into a request (numbers clamped, unknown keys dropped). */
export function normalizeLocalImageRequest(spec: LocalImageModelSpec, raw: Record<string, unknown>): LocalImageRequest {
    const L = spec.limits;
    const G = LOCAL_IMAGE_LIMITS;
    const std = spec.presets.standard;
    const mode = (typeof raw.mode === 'string' ? raw.mode : 't2i') as LocalImageMode;

    const asset = (v: unknown): LocalAssetRef | undefined => {
        if (!v || typeof v !== 'object') return undefined;
        const a = v as Record<string, unknown>;
        if (typeof a.name !== 'string' || typeof a.kind !== 'string') return undefined;
        return {
            name: a.name,
            kind: a.kind as LocalAssetRef['kind'],
            originalName: typeof a.originalName === 'string' ? a.originalName.slice(0, 200) : undefined,
        };
    };

    let lora: LocalImageLoraChoice | undefined;
    if (raw.lora && typeof raw.lora === 'object') {
        const l = raw.lora as Record<string, unknown>;
        // Unknown ids are kept (trimmed) so validate rejects them with a clear message.
        if (typeof l.id === 'string' && l.id) {
            const known = findLora(spec, l.id);
            lora = {
                id: l.id.slice(0, 80),
                strength: clamp(num(l.strength, known?.defaultStrength ?? 1), G.minLoraStrength, G.maxLoraStrength),
            };
        }
    }

    const req: LocalImageRequest = {
        mode,
        prompt: typeof raw.prompt === 'string' ? raw.prompt.slice(0, G.maxPromptChars) : '',
        width: Math.round(num(raw.width, 1024)),
        height: Math.round(num(raw.height, 1024)),
        batchSize: clamp(Math.round(num(raw.batchSize, 1)), 1, L.maxBatch),
        steps: Math.round(num(raw.steps, std.steps)),
        // Unknown names are kept so validate can reject them instead of silently rendering with another sampler.
        sampler: typeof raw.sampler === 'string' ? raw.sampler.slice(0, 64) : std.sampler,
        scheduler: typeof raw.scheduler === 'string' ? raw.scheduler.slice(0, 64) : std.scheduler,
        seed: clamp(Math.round(num(raw.seed, -1)), -1, G.maxSeed),
        lora,
        upscale: normalizeImageUpscale(raw.upscale),
    };
    if (spec.cfg) req.cfg = clamp(num(raw.cfg, spec.cfg.default), spec.cfg.min, spec.cfg.max);
    if (spec.negativePrompt && typeof raw.negativePrompt === 'string') req.negativePrompt = raw.negativePrompt.slice(0, G.maxPromptChars);
    if (mode === 'edit') {
        req.images = Array.isArray(raw.images) ? raw.images.map(asset).filter((a): a is LocalAssetRef => !!a) : [];
        if (spec.edit.kind === 'img2img') {
            req.denoise = clamp(num(raw.denoise, spec.defaultDenoise ?? 0.6), G.minDenoise, G.maxDenoise);
        }
        if (spec.refDetails) {
            req.refDetail = typeof raw.refDetail === 'string' ? raw.refDetail.slice(0, 16) : spec.defaultRefDetail;
        }
    }
    return req;
}

/** Returns human-readable problems; empty array = valid. */
export function validateLocalImageRequest(spec: LocalImageModelSpec, req: LocalImageRequest): string[] {
    const errors: string[] = [];
    const L = spec.limits;
    const G = LOCAL_IMAGE_LIMITS;
    const modeInfo = spec.modes.find(m => m.id === req.mode);
    if (!modeInfo) errors.push(`${spec.name} doesn't support mode "${String(req.mode).slice(0, 20)}"`);
    if (!req.prompt?.trim()) errors.push('Prompt is required');
    for (const [label, v] of [['Width', req.width], ['Height', req.height]] as const) {
        if (!Number.isInteger(v) || v < L.minDim || v > L.maxDim || v % L.dimStep !== 0) {
            errors.push(`${label} must be a multiple of ${L.dimStep} between ${L.minDim} and ${L.maxDim}`);
        }
    }
    if (!Number.isInteger(req.batchSize) || req.batchSize < 1 || req.batchSize > L.maxBatch) {
        errors.push(`Batch size must be 1–${L.maxBatch}`);
    }
    if (!Number.isInteger(req.steps) || req.steps < L.minSteps || req.steps > L.maxSteps) {
        errors.push(`Steps must be ${L.minSteps}–${L.maxSteps}`);
    }
    if (!Number.isSafeInteger(req.seed) || req.seed < -1 || req.seed > G.maxSeed) {
        errors.push('Seed must be -1 (random) or a whole number ≥ 0');
    }
    if (!spec.samplers.includes(req.sampler)) errors.push(`Unknown sampler "${String(req.sampler).slice(0, 40)}"`);
    if (!spec.schedulers.includes(req.scheduler)) errors.push(`Unknown scheduler "${String(req.scheduler).slice(0, 40)}"`);
    if (spec.cfg) {
        if (req.cfg === undefined || !Number.isFinite(req.cfg) || req.cfg < spec.cfg.min || req.cfg > spec.cfg.max) {
            errors.push(`Guidance (CFG) must be ${spec.cfg.min}–${spec.cfg.max}`);
        }
    } else if (req.cfg !== undefined) {
        errors.push(`${spec.name} doesn't use CFG`);
    }
    if (req.negativePrompt !== undefined && !spec.negativePrompt) errors.push(`${spec.name} doesn't use a negative prompt`);
    if (req.lora) {
        if (!findLora(spec, req.lora.id)) errors.push(`Unknown style "${req.lora.id.slice(0, 40)}"`);
        if (!Number.isFinite(req.lora.strength) || req.lora.strength < G.minLoraStrength || req.lora.strength > G.maxLoraStrength) {
            errors.push(`Style strength must be ${G.minLoraStrength}–${G.maxLoraStrength}`);
        }
    }

    errors.push(...validateImageUpscale(req.upscale));

    if (req.mode === 'edit') {
        const images = req.images ?? [];
        if (!images.length) errors.push(spec.edit.kind === 'img2img' ? 'Add the image to start from' : 'Add at least one reference image');
        if (images.length > spec.edit.maxImages) {
            errors.push(spec.edit.maxImages === 1 ? 'Only one starting image is supported' : `At most ${spec.edit.maxImages} reference images`);
        }
        images.forEach((a, i) => {
            if (a.kind !== 'image') errors.push(`Image ${i + 1} must be an image`);
            if (!isValidAssetName(a.name)) errors.push(`Image ${i + 1} has an invalid upload reference`);
        });
        if (spec.edit.kind === 'img2img') {
            if (req.denoise === undefined || !Number.isFinite(req.denoise) || req.denoise < G.minDenoise || req.denoise > G.maxDenoise) {
                errors.push(`"How much to change" must be ${G.minDenoise}–${G.maxDenoise}`);
            }
        } else if (req.denoise !== undefined) {
            errors.push(`${spec.name} edits don't use "How much to change"`);
        }
        if (req.refDetail !== undefined && !spec.refDetails?.some(r => r.id === req.refDetail)) {
            errors.push(`Unknown reference detail "${String(req.refDetail).slice(0, 16)}"`);
        }
    } else if (req.images?.length || req.denoise !== undefined || req.refDetail !== undefined) {
        errors.push('Images, "How much to change" and reference detail are only used in edit mode');
    }
    return errors;
}

// ── Speed / guardrails read-out ─────────────────────────────────────────────

export interface LocalImageCostEstimate {
    seconds: number;
    speed: 'fast' | 'moderate' | 'slow';
    speedLabel: string;
    warnings: { level: 'info' | 'warn'; text: string }[];
}

/**
 * Rough RTX 5090 read-out. Excludes the one-off model load (switching models
 * — or coming back from the local video model — adds ~20–60 s the first time).
 * Per-pass cost scales with megapixels × batch; CFG models do two passes' work.
 */
export function estimateLocalImageCost(spec: LocalImageModelSpec, p: {
    width: number;
    height: number;
    steps: number;
    batchSize: number;
    cfg?: number;
    mode: LocalImageMode;
    refCount: number;
}): LocalImageCostEstimate {
    const mp = (p.width * p.height) / 1e6;
    const cfgFactor = spec.cfg && (p.cfg ?? spec.cfg.default) > 1 ? 2 : 1;
    // Reference latents (Klein) add their tokens to every pass. (img2img still runs
    // every pass: BasicScheduler stretches the schedule to steps/denoise and keeps the last `steps`.)
    const refMp = p.mode === 'edit' && spec.family === 'flux2-klein' ? p.refCount : 0;
    // ~6 s fixed: prompt encode + VAE decode + PNG save with the model already loaded.
    const seconds = 6 + spec.secondsPerStepMp * p.steps * (mp + refMp) * p.batchSize * cfgFactor;
    const speed = seconds < 20 ? 'fast' : seconds < 60 ? 'moderate' : 'slow';
    const speedLabel = speed === 'fast'
        ? `Quick · ~${Math.max(2, Math.round(seconds))} s`
        : speed === 'moderate' ? `Under a minute · ~${Math.round(seconds)} s` : `Slow · ~${Math.round(seconds / 60 * 10) / 10} min`;

    const warnings: LocalImageCostEstimate['warnings'] = [];
    const pixels = p.width * p.height;
    if (pixels > spec.limits.nativePixels * 1.6) {
        warnings.push({ level: 'warn', text: `Much bigger than ${spec.short} usually renders — subjects may repeat or stretch.` });
    }
    if (spec.family === 'sdxl' && pixels < 0.7e6) {
        warnings.push({ level: 'info', text: 'SDXL was trained at about 1024×1024 — small sizes look softer.' });
    }
    if (spec.family === 'flux2-klein' && p.steps < 12) {
        warnings.push({ level: 'info', text: 'Klein Base is not a turbo model — below ~12 passes images can look unfinished.' });
    }
    if (spec.family === 'krea2' && p.steps < 6) {
        warnings.push({ level: 'info', text: 'Krea 2 Turbo is tuned for about 8 passes — fewer can look unfinished.' });
    }
    if (spec.cfg && (p.cfg ?? spec.cfg.default) > spec.cfg.default * 1.8) {
        warnings.push({ level: 'warn', text: 'Following the prompt this closely can burn colours and add artifacts.' });
    }
    if (p.batchSize * pixels > 4.5e6) {
        warnings.push({ level: 'info', text: 'Large batch at this size is heavy on GPU memory — close other GPU apps first.' });
    }
    if (refMp > 2) {
        warnings.push({ level: 'info', text: 'Each reference image adds about a megapixel of work to every pass.' });
    }
    return { seconds, speed, speedLabel, warnings };
}

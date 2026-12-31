'use client';

/**
 * State for the local IMAGE models (Krea 2 Turbo, FLUX.2 Klein 9B, SDXL):
 * mode, Draft / Standard / Best preset + the quality settings it fills in,
 * style LoRA + strength, seed, negative prompt, and the edit-image slots.
 *
 * Settings are kept per model (switching models doesn't carry an SDXL CFG of 7
 * into Klein) and persist in localStorage["flypic_local_image_settings"].
 * Reference images upload to the local ComfyUI as soon as they're picked, so
 * Generate only sends small JSON.
 *
 * Quality model (same as MiniMax H3): picking a preset copies it into
 * `settings`; editing any field turns the settings "Custom" until
 * `resetToPreset()`. Seed, style, negative prompt, reference detail and
 * "How much to change" are the creator's choices — presets never touch them.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LocalGenerationError, uploadLocalFile, uploadLocalUrl } from '@/lib/local-models/client-runner';
import { getLocalImageSpec, LOCAL_IMAGE_MODEL_SPECS } from '@/lib/local-models/image/catalog';
import {
    effectiveImageDimensions,
    estimateLocalImageCost,
    imageSettingsEqual,
    LOCAL_IMAGE_LIMITS,
    LOCAL_IMAGE_PRESETS,
    nearestLocalImageAspect,
    presetSettings,
    sanitizeImageQualitySettings,
    validateLocalImageRequest,
    type LocalAssetRef,
    type LocalImageAspect,
    type LocalImageCostEstimate,
    type LocalImageMode,
    type LocalImageModelSpec,
    type LocalImagePreset,
    type LocalImageQualitySettings,
    type LocalImageRequest,
} from '@/lib/local-models/image/spec';
import {
    DEFAULT_IMAGE_UPSCALE,
    estimateImageUpscale,
    imageUpscaleRequest,
    sanitizeImageUpscaleSettings,
    type ImageUpscaleSettings,
    type UpscaleEstimate,
    upscaleTargetSize,
} from '@/lib/local-models/upscale/spec';

export interface LocalImageSlot {
    id: string;
    status: 'uploading' | 'ready' | 'error';
    name: string;
    previewUrl?: string;
    asset?: LocalAssetRef;
    error?: string;
    /** Natural pixel size, once known (for "match image shape"). */
    width?: number;
    height?: number;
}

/** A LoRA option for the current model, with whether this machine can load it. */
export interface LocalImageLoraOption {
    id: string;
    label: string;
    hint: string;
    trigger?: string;
    defaultStrength: number;
    /** undefined = availability unknown (listing failed); the server re-checks. */
    installed?: boolean;
    problem?: string;
}

interface ModelState {
    mode: LocalImageMode;
    /** The preset last picked (what "Reset to preset" goes back to). */
    quality: LocalImagePreset;
    settings: LocalImageQualitySettings;
    loraId: string | null;
    loraStrength: number;
    seedLocked: boolean;
    seed: number;
    lastSeed: number | null;
    negativePrompt: string;
    denoise: number;
    refDetail: string | undefined;
}

const SETTINGS_KEY = 'flypic_local_image_settings';
/** Upscale choices are the creator's, shared across the local image models. */
const UPSCALE_KEY = 'flypic_local_image_upscale';

function loadImageUpscale(): ImageUpscaleSettings {
    if (typeof window === 'undefined') return { ...DEFAULT_IMAGE_UPSCALE };
    try {
        return sanitizeImageUpscaleSettings(JSON.parse(localStorage.getItem(UPSCALE_KEY) || '{}'));
    } catch {
        return { ...DEFAULT_IMAGE_UPSCALE };
    }
}

let slotSeq = 0;
const newId = () => `limg_${Date.now().toString(36)}_${(slotSeq++).toString(36)}`;
const validSeed = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function randomImageUiSeed(): number {
    return Math.floor(Math.random() * 2 ** 32);
}

function defaultState(spec: LocalImageModelSpec): ModelState {
    return {
        mode: 't2i',
        quality: 'draft',
        settings: presetSettings(spec, 'draft'),
        loraId: null,
        loraStrength: 1,
        seedLocked: false,
        seed: randomImageUiSeed(),
        lastSeed: null,
        negativePrompt: '',
        denoise: spec.defaultDenoise ?? 0.6,
        refDetail: spec.defaultRefDetail,
    };
}

/** Coerce a stored per-model entry, falling back field by field. */
function sanitizeState(spec: LocalImageModelSpec, raw: unknown): ModelState {
    const d = defaultState(spec);
    const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const quality = LOCAL_IMAGE_PRESETS.some(p => p.id === r.quality) ? (r.quality as LocalImagePreset) : d.quality;
    const lora = typeof r.loraId === 'string' ? spec.loras.find(l => l.id === r.loraId) : undefined;
    const L = LOCAL_IMAGE_LIMITS;
    return {
        mode: spec.modes.some(m => m.id === r.mode) ? (r.mode as LocalImageMode) : d.mode,
        quality,
        settings: sanitizeImageQualitySettings(spec, r.settings, presetSettings(spec, quality)),
        loraId: lora?.id ?? null,
        loraStrength: typeof r.loraStrength === 'number' && Number.isFinite(r.loraStrength)
            ? clamp(r.loraStrength, L.minLoraStrength, L.maxLoraStrength)
            : lora?.defaultStrength ?? d.loraStrength,
        seedLocked: r.seedLocked === true,
        seed: validSeed(r.seed) ? r.seed : d.seed,
        lastSeed: validSeed(r.lastSeed) ? r.lastSeed : null,
        negativePrompt: typeof r.negativePrompt === 'string' ? r.negativePrompt.slice(0, L.maxPromptChars) : '',
        denoise: typeof r.denoise === 'number' && Number.isFinite(r.denoise) ? clamp(r.denoise, L.minDenoise, L.maxDenoise) : d.denoise,
        refDetail: spec.refDetails?.some(x => x.id === r.refDetail) ? (r.refDetail as string) : d.refDetail,
    };
}

function loadAll(): Record<string, ModelState> {
    const out: Record<string, ModelState> = {};
    let raw: Record<string, unknown> = {};
    if (typeof window !== 'undefined') {
        try { raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') as Record<string, unknown>; } catch { /* ignore */ }
    }
    for (const spec of LOCAL_IMAGE_MODEL_SPECS) out[spec.modelId] = sanitizeState(spec, raw[spec.modelId]);
    return out;
}

function readImageSize(src: string): Promise<{ width: number; height: number }> {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
        img.onerror = () => reject(new Error('unreadable image'));
        img.src = src;
    });
}

/**
 * @param modelId the studio's selected model; the hook is inert (but safe to
 * call) when it isn't a local image model.
 */
export function useLocalImage(modelId: string | null | undefined) {
    const matched = getLocalImageSpec(modelId);
    const spec = matched ?? LOCAL_IMAGE_MODEL_SPECS[0];
    const active = !!matched;

    // Saved settings seed the initial state; the panel only renders client-side
    // (after /api/models resolves), so there is no SSR markup to mismatch.
    const [all, setAll] = useState<Record<string, ModelState>>(loadAll);
    const specId = spec.modelId;
    const state = all[specId] ?? defaultState(spec);
    const patch = useCallback((next: Partial<ModelState> | ((prev: ModelState) => Partial<ModelState>)) => {
        setAll(prev => {
            // loadAll() seeds every model, so the fallback only guards against a bad save.
            const cur = prev[specId] ?? defaultState(getLocalImageSpec(specId) ?? LOCAL_IMAGE_MODEL_SPECS[0]);
            return { ...prev, [specId]: { ...cur, ...(typeof next === 'function' ? next(cur) : next) } };
        });
    }, [specId]);

    // Write back only this model's entry, merged into what's stored, so another
    // mounted instance (or tab) doesn't overwrite other models with stale state.
    const current = all[specId];
    useEffect(() => {
        if (!current) return;
        try {
            const stored = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') as Record<string, unknown>;
            localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...stored, [specId]: current }));
        } catch { /* ignore */ }
    }, [current, specId]);

    // ── Quality presets ─────────────────────────────────────────────────────
    const isCustom = !imageSettingsEqual(spec, state.settings, presetSettings(spec, state.quality));
    const applyPreset = useCallback((q: LocalImagePreset) => patch({ quality: q, settings: presetSettings(spec, q) }), [patch, spec]);
    const resetToPreset = useCallback(() => patch(s => ({ settings: presetSettings(spec, s.quality) })), [patch, spec]);
    const updateSetting = useCallback(<K extends keyof LocalImageQualitySettings>(key: K, value: LocalImageQualitySettings[K]) => {
        patch(s => ({ settings: sanitizeImageQualitySettings(spec, { ...s.settings, [key]: value }, s.settings) }));
    }, [patch, spec]);

    // ── Creator's choices ───────────────────────────────────────────────────
    const setMode = useCallback((mode: LocalImageMode) => patch({ mode }), [patch]);
    const setLora = useCallback((id: string | null) => {
        const lora = id ? spec.loras.find(l => l.id === id) : undefined;
        patch({ loraId: lora?.id ?? null, ...(lora ? { loraStrength: lora.defaultStrength } : {}) });
    }, [patch, spec]);
    const setLoraStrength = useCallback((v: number) => {
        if (Number.isFinite(v)) patch({ loraStrength: clamp(v, LOCAL_IMAGE_LIMITS.minLoraStrength, LOCAL_IMAGE_LIMITS.maxLoraStrength) });
    }, [patch]);
    const setSeed = useCallback((v: number) => { if (validSeed(v)) patch({ seed: v }); }, [patch]);
    const setSeedLocked = useCallback((seedLocked: boolean) => patch({ seedLocked }), [patch]);
    /** Called with each job's seed, so "Reuse last" can bring a result back. */
    const rememberSeed = useCallback((v: number) => { if (validSeed(v)) patch({ lastSeed: v }); }, [patch]);
    const reuseLastSeed = useCallback(() => patch(s => (s.lastSeed === null ? {} : { seed: s.lastSeed, seedLocked: true })), [patch]);
    const setNegativePrompt = useCallback((v: string) => patch({ negativePrompt: v.slice(0, LOCAL_IMAGE_LIMITS.maxPromptChars) }), [patch]);
    const setDenoise = useCallback((v: number) => {
        if (Number.isFinite(v)) patch({ denoise: clamp(v, LOCAL_IMAGE_LIMITS.minDenoise, LOCAL_IMAGE_LIMITS.maxDenoise) });
    }, [patch]);
    const setRefDetail = useCallback((v: string) => { if (spec.refDetails?.some(r => r.id === v)) patch({ refDetail: v }); }, [patch, spec]);

    // ── LoRA availability (half-downloaded files are listed by ComfyUI but unusable) ──
    const [loraStatus, setLoraStatus] = useState<Record<string, { id: string; installed: boolean; problem?: string }[]> | null>(null);
    useEffect(() => {
        if (!active || loraStatus) return;
        let cancelled = false;
        fetch('/api/local/loras', { cache: 'no-store' })
            .then(r => (r.ok ? r.json() : null))
            .then((d) => { if (!cancelled && d?.loras) setLoraStatus(d.loras); })
            .catch(() => { /* unknown → the server re-checks on submit */ });
        return () => { cancelled = true; };
    }, [active, loraStatus]);

    const loraOptions: LocalImageLoraOption[] = useMemo(() => spec.loras.map((l) => {
        const s = loraStatus?.[spec.modelId]?.find(x => x.id === l.id);
        return {
            id: l.id, label: l.label, hint: l.hint, trigger: l.trigger, defaultStrength: l.defaultStrength,
            installed: s?.installed, problem: s?.problem,
        };
    }), [spec, loraStatus]);
    const selectedLora = loraOptions.find(l => l.id === state.loraId) ?? null;

    // ── Edit images ─────────────────────────────────────────────────────────
    const [images, setImages] = useState<LocalImageSlot[]>([]);
    const objectUrls = useRef<string[]>([]);
    const urlUploads = useRef(new Map<string, Promise<LocalAssetRef>>());
    useEffect(() => () => objectUrls.current.forEach(u => URL.revokeObjectURL(u)), []);

    const patchSlot = useCallback((id: string, next: Partial<LocalImageSlot>) => {
        setImages(prev => prev.map(s => (s.id === id ? { ...s, ...next } : s)));
    }, []);

    const startSlot = useCallback((slot: LocalImageSlot, source: File | string) => {
        const upload = typeof source === 'string' ? uploadLocalUrl(source) : uploadLocalFile(source);
        upload.then((asset) => {
            if (asset.kind !== 'image') patchSlot(slot.id, { status: 'error', error: 'Expected an image' });
            else patchSlot(slot.id, { status: 'ready', asset });
        }).catch((err: unknown) => {
            patchSlot(slot.id, { status: 'error', error: err instanceof Error ? err.message : 'Upload failed' });
        });
        if (slot.previewUrl) readImageSize(slot.previewUrl).then(size => patchSlot(slot.id, size)).catch(() => {});
    }, [patchSlot]);

    const room = Math.max(0, spec.edit.maxImages - images.length);

    const addFiles = useCallback((files: File[] | FileList) => {
        const picked = Array.from(files).filter(f => f.type.startsWith('image/')).slice(0, room);
        const slots = picked.map((f) => {
            const previewUrl = URL.createObjectURL(f);
            objectUrls.current.push(previewUrl);
            return [{ id: newId(), status: 'uploading' as const, name: f.name, previewUrl }, f] as const;
        });
        setImages(prev => [...prev, ...slots.map(([s]) => s)]);
        slots.forEach(([s, f]) => startSlot(s, f));
    }, [room, startSlot]);

    /** Flypic library / studio image URLs (data:, Blob, /api/local/media). */
    const addImageUrls = useCallback((urls: string[]) => {
        const slots = urls.slice(0, room).map(url => [{ id: newId(), status: 'uploading' as const, name: 'Library image', previewUrl: url }, url] as const);
        setImages(prev => [...prev, ...slots.map(([s]) => s)]);
        slots.forEach(([s, url]) => startSlot(s, url));
    }, [room, startSlot]);

    const removeImage = useCallback((id: string) => setImages(prev => prev.filter(s => s.id !== id)), []);
    const clearImages = useCallback(() => setImages([]), []);
    const uploading = images.some(s => s.status === 'uploading');

    /** Nearest aspect button to the first edit image, once its size is known. */
    const first = images.find(s => s.width && s.height);
    const firstImageAspect: LocalImageAspect | null = first ? nearestLocalImageAspect(first.width! / first.height!) : null;

    const uploadUrlOnce = useCallback((url: string) => {
        let p = urlUploads.current.get(url);
        if (!p) {
            p = uploadLocalUrl(url);
            urlUploads.current.set(url, p);
            p.catch(() => urlUploads.current.delete(url));
        }
        return p;
    }, []);

    // ── Upscale ─────────────────────────────────────────────────────────────
    const [upscale, setUpscale] = useState<ImageUpscaleSettings>(loadImageUpscale);
    useEffect(() => {
        try { localStorage.setItem(UPSCALE_KEY, JSON.stringify(upscale)); } catch { /* ignore */ }
    }, [upscale]);
    const updateUpscale = useCallback((next: Partial<ImageUpscaleSettings>) => {
        setUpscale(prev => sanitizeImageUpscaleSettings({ ...prev, ...next }));
    }, []);
    /** Extra time + final size for the current upscale choice (null when it's off). */
    const upscaleEstimate = useCallback((aspectRatio: string, batchSize: number): (UpscaleEstimate & { width: number; height: number }) | null => {
        const req = imageUpscaleRequest(upscale);
        if (!req) return null;
        const { width, height } = effectiveImageDimensions(spec, state.settings, aspectRatio);
        const est = estimateImageUpscale({
            srcW: width, srcH: height, batch: clamp(Math.round(batchSize) || 1, 1, spec.limits.maxBatch),
            upscale: req, baseSteps: state.settings.steps, secondsPerStepMp: spec.secondsPerStepMp,
        });
        const size = upscaleTargetSize(width, height, req.target, 'image');
        return { ...est, width: size.width, height: size.height };
    }, [upscale, spec, state.settings]);

    // ── Request ─────────────────────────────────────────────────────────────
    const cost = useCallback((aspectRatio: string, batchSize: number): LocalImageCostEstimate & { width: number; height: number } => {
        const { width, height } = effectiveImageDimensions(spec, state.settings, aspectRatio);
        const est = estimateLocalImageCost(spec, {
            width, height,
            steps: state.settings.steps,
            batchSize: clamp(Math.round(batchSize) || 1, 1, spec.limits.maxBatch),
            cfg: spec.cfg ? state.settings.cfg : undefined,
            mode: state.mode,
            refCount: Math.min(images.length, spec.edit.maxImages),
        });
        return { ...est, width, height };
    }, [spec, state.settings, state.mode, images.length]);

    /**
     * Assemble + validate the request from the panel state and the shared studio
     * controls. `studioImages` (e.g. the studio's source/reference image URLs) are
     * appended after the panel's own edit images in edit mode.
     */
    const buildRequest = useCallback(async (shared: {
        prompt: string;
        aspectRatio: string;
        batchSize: number;
        studioImages?: (string | null | undefined)[];
    }): Promise<LocalImageRequest> => {
        if (!active) throw new LocalGenerationError('Pick a local image model first');
        const { width, height } = effectiveImageDimensions(spec, state.settings, shared.aspectRatio);
        const req: LocalImageRequest = {
            mode: state.mode,
            prompt: shared.prompt,
            width,
            height,
            batchSize: clamp(Math.round(shared.batchSize) || 1, 1, spec.limits.maxBatch),
            steps: state.settings.steps,
            sampler: state.settings.sampler,
            scheduler: state.settings.scheduler,
            seed: state.seedLocked ? state.seed : -1,
        };
        const up = imageUpscaleRequest(upscale);
        if (up) req.upscale = up;
        if (spec.cfg) req.cfg = state.settings.cfg;
        if (spec.negativePrompt && state.negativePrompt.trim()) req.negativePrompt = state.negativePrompt;
        if (selectedLora) {
            if (selectedLora.installed === false) {
                throw new LocalGenerationError(`Style “${selectedLora.label}” can’t be used: ${selectedLora.problem ?? 'not installed'}`);
            }
            req.lora = { id: selectedLora.id, strength: state.loraStrength };
        }
        if (state.mode === 'edit') {
            const own = images.map((s, i) => {
                if (s.status === 'uploading') throw new LocalGenerationError(`Image ${i + 1} is still uploading`);
                if (s.status === 'error' || !s.asset) throw new LocalGenerationError(`Image ${i + 1}: ${s.error || 'upload failed'} — remove it and try again`);
                return s.asset;
            });
            const extraUrls = [...new Set((shared.studioImages ?? []).filter((u): u is string => !!u))]
                .slice(0, Math.max(0, spec.edit.maxImages - own.length));
            const extra = await Promise.all(extraUrls.map(uploadUrlOnce));
            req.images = [...own, ...extra].slice(0, spec.edit.maxImages);
            if (spec.edit.kind === 'img2img') req.denoise = state.denoise;
            if (spec.refDetails) req.refDetail = state.refDetail;
        }
        const problems = validateLocalImageRequest(spec, req);
        if (problems.length) throw new LocalGenerationError(problems[0]);
        return req;
    }, [active, spec, state, selectedLora, images, uploadUrlOnce, upscale]);

    return {
        active,
        spec,
        mode: state.mode, setMode,
        /** Last-picked preset; `isCustom` says whether the settings still match it. */
        quality: state.quality, applyPreset, resetToPreset, isCustom,
        settings: state.settings, updateSetting,
        loraOptions, selectedLora, setLora,
        loraStrength: state.loraStrength, setLoraStrength,
        seed: state.seed, setSeed, seedLocked: state.seedLocked, setSeedLocked,
        lastSeed: state.lastSeed, rememberSeed, reuseLastSeed,
        negativePrompt: state.negativePrompt, setNegativePrompt,
        denoise: state.denoise, setDenoise,
        refDetail: state.refDetail, setRefDetail,
        images, addFiles, addImageUrls, removeImage, clearImages, uploading, firstImageAspect,
        cost,
        upscale, updateUpscale, upscaleEstimate,
        buildRequest,
    };
}

export type LocalImageControls = ReturnType<typeof useLocalImage>;

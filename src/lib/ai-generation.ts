import { prisma } from "@/lib/db";
import { put, isStorageConfigured } from "@/lib/storage";
import { chargeForGeneration } from './credits/credit-service';
import { resolveModelId, getModelCreditCost } from './credits/model-pricing';
import { createAtlasTask, waitForAtlasTask, getAtlasCloudToken } from './atlas-cloud';
import { captureGenerationFailure, captureExternalApiFailure } from './monitoring/sentry';
import { resolveProviderKey, type KeySource } from './byok/resolve';
import { resolveImageKeyAccess } from './plans/daily-limit-server';
import { DAILY_LIMIT_CODE, DAILY_LIMIT_MESSAGE } from './plans/daily-limit';
import { PROVIDER_SETUP_CODE, providerSetupMessage } from './byok/policy';
import { checkProviderAccess } from './plans/guard';
import { handoffHiggsfieldTimeout } from './provider-jobs/handoff';
import { isHiggsfieldModel, getHiggsfieldModel, runHiggsfield, ensureHiggsfieldModelKnown, isHiggsfieldInputError, isHiggsfieldJobError } from './higgsfield';
import {
    collectReferenceImages,
    getReferenceCapability,
    referenceNotSupportedMessage,
    REFERENCE_NOT_SUPPORTED_CODE,
    SUGGESTED_REFERENCE_MODELS,
} from './model-capabilities';

// Use faster FLUX models - Gemini 3 Pro Image is too slow (60s+)
const DEFAULT_IMAGE_MODEL = 'black-forest-labs/flux-1.1-pro';
const DEFAULT_TEXT_MODEL = 'google/gemini-2.5-flash';

const REPLICATE_API_BASE = 'https://api.replicate.com/v1';
const UPSCALE_MODEL_VERSION = '42fed1c4974146d4d2414e2be2c5277c7fcf05fcc3a73abf41610695738c1d7b';

/**
 * Replicate token for auxiliary steps (fallback / auto-upscale).
 *
 * On a BYOK job we only use Replicate when the user also brought their own
 * Replicate key — a BYOK job is never credit-charged, so it must not spend
 * the platform's Replicate balance. Platform jobs use whatever resolves.
 */
async function getAuxReplicateToken(userId: string, jobSource: KeySource): Promise<string | null> {
    const resolved = await resolveProviderKey(userId, 'replicate');
    if (jobSource === 'byok' && resolved.source !== 'byok') return null;
    return resolved.key;
}

/** Higgsfield image model config, or null when the id is a video model. */
function getHiggsfieldImageModel(modelId: string) {
    const m = getHiggsfieldModel(modelId);
    return m && m.type === 'image' ? m : null;
}

/** Auto-upscale an image URL to the target resolution using Real-ESRGAN */
async function autoUpscale(imageUrl: string, targetWidth: number, targetHeight: number, token: string | null): Promise<string | null> {
    if (!token) {
        console.warn('[AutoUpscale] No Replicate token configured, skipping upscale');
        return null;
    }

    // Most models output 1024px; use 2x for up to 2048, 4x for larger
    const targetMax = Math.max(targetWidth, targetHeight);
    const scale = targetMax > 2048 ? 4 : 2;

    console.log(`[AutoUpscale] Starting: target=${targetWidth}x${targetHeight}, scale=${scale}x, source=${imageUrl.substring(0, 80)}...`);

    try {
        const response = await fetch(`${REPLICATE_API_BASE}/predictions`, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${token}`,
                'Content-Type': 'application/json',
                'Prefer': 'wait=120',
            },
            body: JSON.stringify({
                version: UPSCALE_MODEL_VERSION,
                input: { image: imageUrl, scale, face_enhance: true },
            }),
        });

        if (!response.ok) {
            const errText = await response.text().catch(() => '');
            console.error(`[AutoUpscale] Request failed: ${response.status} ${errText.substring(0, 200)}`);
            return null;
        }

        let result = await response.json();

        // Poll if not yet complete
        const start = Date.now();
        while (result.status !== 'succeeded' && result.status !== 'failed' && Date.now() - start < 120000) {
            await new Promise(r => setTimeout(r, 2000));
            const poll = await fetch(`${REPLICATE_API_BASE}/predictions/${result.id}`, {
                headers: { 'Authorization': `Bearer ${token}` },
            });
            if (!poll.ok) {
                console.error(`[AutoUpscale] Poll failed: ${poll.status}`);
                return null;
            }
            result = await poll.json();
        }

        if (result.status !== 'succeeded' || !result.output) {
            console.error(`[AutoUpscale] Failed: status=${result.status}, error=${result.error || 'none'}`);
            return null;
        }

        const outputUrl = Array.isArray(result.output) ? result.output[0] : result.output;
        console.log(`[AutoUpscale] Success: ${outputUrl.substring(0, 80)}...`);
        return outputUrl;
    } catch (e: any) {
        captureExternalApiFailure('replicate', e, {
            endpoint: 'upscale',
            extras: { targetWidth, targetHeight, sourceUrl: imageUrl.slice(0, 120) },
        });
        return null;
    }
}

// ─── Replicate model registry (1:1 parity with OpenRouter / DB model ids) ───
//
// Maps a requested modelId (from either the OpenRouter naming convention or
// our DB's canonical Replicate naming) to a Replicate model path plus an
// input-builder that matches the official Replicate schema for that model.
//
// `path`           — Replicate owner/name (`POST /models/{path}/predictions`).
// `useVersion`     — true for community models that require a pinned version
//                    string (sourced from AiModel.replicateVersion).
// `supportsRefImage` — model accepts an image input (for img2img / kontext).
// `buildInput(req)`  — returns the per-model `input` payload.
//
// Aspect-ratio sets vary per model; we clamp to a safe subset per builder.

type ReplicateInputReq = {
    prompt: string;
    aspectRatio?: string;
    refImageUrl?: string | null;
    width?: number;
    height?: number;
    negativePrompt?: string | null;
};

type ReplicateModelEntry = {
    path: string;
    useVersion?: boolean;
    supportsRefImage?: boolean;
    buildInput: (req: ReplicateInputReq) => Record<string, any>;
};

const FLUX_AR = new Set(['1:1', '16:9', '21:9', '3:2', '2:3', '4:5', '5:4', '3:4', '4:3', '9:16', '9:21']);
const KONTEXT_AR = new Set(['1:1', '16:9', '9:16', '3:2', '2:3', '4:3', '3:4', '21:9', '9:21', 'match_input_image']);
const IDEOGRAM_AR = new Set(['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '16:10', '10:16', '3:1', '1:3']);
const SD35_AR = new Set(['1:1', '16:9', '21:9', '3:2', '2:3', '4:5', '5:4', '9:16', '9:21']);
const NANO_BANANA_AR = new Set(['1:1', '16:9', '9:16', '4:3', '3:4', '21:9', '9:21', 'match_input_image']);

const pickAR = (allowed: Set<string>, requested?: string, fallback = '1:1') =>
    requested && allowed.has(requested) ? requested : fallback;

const fluxBuilder = (req: ReplicateInputReq) => ({
    prompt: req.prompt,
    aspect_ratio: pickAR(FLUX_AR, req.aspectRatio),
    output_format: 'png',
});

const fluxProBuilder = (req: ReplicateInputReq) => ({
    prompt: req.prompt,
    aspect_ratio: pickAR(FLUX_AR, req.aspectRatio),
    output_format: 'png',
    safety_tolerance: 5,
    ...(req.refImageUrl ? { image_prompt: req.refImageUrl } : {}),
});

const fluxKontextBuilder = (req: ReplicateInputReq) => ({
    prompt: req.prompt,
    input_image: req.refImageUrl,
    aspect_ratio: pickAR(KONTEXT_AR, req.aspectRatio, 'match_input_image'),
    output_format: 'png',
    safety_tolerance: 5,
});

const ideogramBuilder = (req: ReplicateInputReq) => ({
    prompt: req.prompt,
    aspect_ratio: pickAR(IDEOGRAM_AR, req.aspectRatio),
    magic_prompt_option: 'Auto',
    style_type: 'Auto',
});

// Recraft uses concrete pixel sizes, not aspect_ratio
const RECRAFT_SIZES: Record<string, string> = {
    '1:1': '1024x1024', '4:3': '1365x1024', '3:4': '1024x1365',
    '3:2': '1536x1024', '2:3': '1024x1536', '16:9': '1820x1024',
    '9:16': '1024x1820', '21:9': '2048x1024', '9:21': '1024x2048',
};
const recraftBuilder = (req: ReplicateInputReq) => ({
    prompt: req.prompt,
    size: RECRAFT_SIZES[req.aspectRatio || '1:1'] || '1024x1024',
    style: 'any',
});

const sd35Builder = (req: ReplicateInputReq) => ({
    prompt: req.prompt,
    aspect_ratio: pickAR(SD35_AR, req.aspectRatio),
    output_format: 'png',
    output_quality: 90,
    ...(req.refImageUrl ? { image: req.refImageUrl, prompt_strength: 0.85 } : {}),
});

const sdxlBuilder = (req: ReplicateInputReq) => ({
    prompt: req.prompt,
    width: req.width || 1024,
    height: req.height || 1024,
    num_outputs: 1,
    scheduler: 'K_EULER',
    refine: 'expert_ensemble_refiner',
});

const kolorsBuilder = (req: ReplicateInputReq) => ({
    prompt: req.prompt,
    width: req.width || 1024,
    height: req.height || 1024,
    ...(req.negativePrompt ? { negative_prompt: req.negativePrompt } : {}),
});

const playgroundBuilder = (req: ReplicateInputReq) => ({
    prompt: req.prompt,
    width: req.width || 1024,
    height: req.height || 1024,
    scheduler: 'DPMSolver++',
    guidance_scale: 3,
    apply_watermark: false,
});

// Replicate's google/nano-banana(-pro) takes an array `image_input` of ref URLs
const nanoBananaBuilder = (req: ReplicateInputReq & { _refs?: string[] }) => {
    const refs = req._refs?.filter(Boolean) ?? (req.refImageUrl ? [req.refImageUrl] : []);
    return {
        prompt: req.prompt,
        output_format: 'png',
        aspect_ratio: pickAR(NANO_BANANA_AR, req.aspectRatio, refs.length ? 'match_input_image' : '1:1'),
        ...(refs.length ? { image_input: refs } : {}),
    };
};

const realisticVisionBuilder = (req: ReplicateInputReq) => ({
    prompt: req.prompt,
    width: req.width || 768,
    height: req.height || 768,
    steps: 25,
    guidance: 5,
    scheduler: 'EulerA',
});

const REPLICATE_MODEL_REGISTRY: Record<string, ReplicateModelEntry> = {
    // ── FLUX family ───────────────────────────────────────────────
    'black-forest-labs/flux-schnell':    { path: 'black-forest-labs/flux-schnell',    buildInput: fluxBuilder },
    'black-forest-labs/flux-1-schnell':  { path: 'black-forest-labs/flux-schnell',    buildInput: fluxBuilder },
    'black-forest-labs/flux-dev':        { path: 'black-forest-labs/flux-dev',        buildInput: fluxBuilder },
    'black-forest-labs/flux-1-dev':      { path: 'black-forest-labs/flux-dev',        buildInput: fluxBuilder },
    'black-forest-labs/flux-pro':        { path: 'black-forest-labs/flux-pro',        buildInput: fluxProBuilder, supportsRefImage: true },
    'black-forest-labs/flux-1-pro':      { path: 'black-forest-labs/flux-pro',        buildInput: fluxProBuilder, supportsRefImage: true },
    'black-forest-labs/flux-1.1-pro':    { path: 'black-forest-labs/flux-1.1-pro',    buildInput: fluxProBuilder, supportsRefImage: true },
    'black-forest-labs/flux-1.1-pro-ultra': { path: 'black-forest-labs/flux-1.1-pro-ultra', buildInput: fluxProBuilder, supportsRefImage: true },
    'black-forest-labs/flux-kontext-pro': { path: 'black-forest-labs/flux-kontext-pro', buildInput: fluxKontextBuilder, supportsRefImage: true },
    'black-forest-labs/flux-kontext-max': { path: 'black-forest-labs/flux-kontext-max', buildInput: fluxKontextBuilder, supportsRefImage: true },
    'black-forest-labs/flux-fill-pro':   { path: 'black-forest-labs/flux-fill-pro',   buildInput: fluxKontextBuilder, supportsRefImage: true },
    'black-forest-labs/flux-redux-dev':  { path: 'black-forest-labs/flux-redux-dev',  buildInput: fluxKontextBuilder, supportsRefImage: true },

    // ── Ideogram (both `ideogram-ai/*` canonical and `ideogram/*` OR-style) ─
    'ideogram-ai/ideogram-v2':           { path: 'ideogram-ai/ideogram-v2',       buildInput: ideogramBuilder },
    'ideogram-ai/ideogram-v2-turbo':     { path: 'ideogram-ai/ideogram-v2-turbo', buildInput: ideogramBuilder },
    'ideogram-ai/ideogram-v3-turbo':     { path: 'ideogram-ai/ideogram-v3-turbo', buildInput: ideogramBuilder },
    'ideogram/ideogram-v2':              { path: 'ideogram-ai/ideogram-v2',       buildInput: ideogramBuilder },
    'ideogram/ideogram-v2-turbo':        { path: 'ideogram-ai/ideogram-v2-turbo', buildInput: ideogramBuilder },

    // ── Recraft ───────────────────────────────────────────────────
    'recraft-ai/recraft-v3':             { path: 'recraft-ai/recraft-v3',     buildInput: recraftBuilder },
    'recraft-ai/recraft-v3-svg':         { path: 'recraft-ai/recraft-v3-svg', buildInput: recraftBuilder },
    'recraft/recraft-v3':                { path: 'recraft-ai/recraft-v3',     buildInput: recraftBuilder },

    // ── Stable Diffusion ──────────────────────────────────────────
    'stability-ai/stable-diffusion-3.5-large':       { path: 'stability-ai/stable-diffusion-3.5-large',       buildInput: sd35Builder, supportsRefImage: true },
    'stability-ai/stable-diffusion-3.5-large-turbo': { path: 'stability-ai/stable-diffusion-3.5-large-turbo', buildInput: sd35Builder, supportsRefImage: true },
    'stabilityai/sd-3.5-large':                      { path: 'stability-ai/stable-diffusion-3.5-large',       buildInput: sd35Builder, supportsRefImage: true },
    'stabilityai/sd-3.5-turbo':                      { path: 'stability-ai/stable-diffusion-3.5-large-turbo', buildInput: sd35Builder, supportsRefImage: true },
    'stability-ai/sdxl':                             { path: 'stability-ai/sdxl', buildInput: sdxlBuilder },
    'stabilityai/sdxl':                              { path: 'stability-ai/sdxl', buildInput: sdxlBuilder },

    // ── Nano Banana family (Google Gemini image models on Replicate) ─
    // Replicate paths: google/nano-banana (Gemini 2.5 Flash Image),
    // google/nano-banana-pro (Gemini 3 Pro Image). Both accept image_input[].
    'google/nano-banana':                            { path: 'google/nano-banana',     buildInput: nanoBananaBuilder, supportsRefImage: true },
    'google/nano-banana-pro':                        { path: 'google/nano-banana-pro', buildInput: nanoBananaBuilder, supportsRefImage: true },
    // OpenRouter naming for the same Google image models
    'google/gemini-2.5-flash-image':                 { path: 'google/nano-banana',     buildInput: nanoBananaBuilder, supportsRefImage: true },
    'google/gemini-3.1-flash-image-preview':         { path: 'google/nano-banana',     buildInput: nanoBananaBuilder, supportsRefImage: true },
    'google/gemini-3-pro-image-preview':             { path: 'google/nano-banana-pro', buildInput: nanoBananaBuilder, supportsRefImage: true },
    // Short / UI aliases used across the app
    'nano-banana':                                   { path: 'google/nano-banana',     buildInput: nanoBananaBuilder, supportsRefImage: true },
    'nanobanana':                                    { path: 'google/nano-banana',     buildInput: nanoBananaBuilder, supportsRefImage: true },
    'nano-banana-2':                                 { path: 'google/nano-banana',     buildInput: nanoBananaBuilder, supportsRefImage: true },
    'nanobanana-2':                                  { path: 'google/nano-banana',     buildInput: nanoBananaBuilder, supportsRefImage: true },
    'nano-banana-pro':                               { path: 'google/nano-banana-pro', buildInput: nanoBananaBuilder, supportsRefImage: true },
    'nanobanana-pro':                                { path: 'google/nano-banana-pro', buildInput: nanoBananaBuilder, supportsRefImage: true },

    // ── Other official Replicate models ───────────────────────────
    'kwai-kolors/kolors':                            { path: 'kwai-kolors/kolors', buildInput: kolorsBuilder },

    // ── Community / version-pinned (need AiModel.replicateVersion) ─
    'playgroundai/playground-v2.5-1024px-aesthetic': { path: 'playgroundai/playground-v2.5-1024px-aesthetic', useVersion: true, buildInput: playgroundBuilder },
    'lucataco/realistic-vision-v5.1':                { path: 'lucataco/realistic-vision-v5.1',                useVersion: true, buildInput: realisticVisionBuilder },
};

/** Resolve a requested modelId to a Replicate entry, or fall back sensibly. */
function resolveReplicateEntry(modelId: string, hasRef: boolean): ReplicateModelEntry {
    const direct = REPLICATE_MODEL_REGISTRY[modelId];
    if (direct) {
        if (hasRef && !direct.supportsRefImage) {
            // Ref image supplied but resolved model doesn't accept one → kontext-pro
            return REPLICATE_MODEL_REGISTRY['black-forest-labs/flux-kontext-pro'];
        }
        return direct;
    }
    // Unmapped model (Gemini, GPT image, etc.) — pick a sensible substitute
    return hasRef
        ? REPLICATE_MODEL_REGISTRY['black-forest-labs/flux-kontext-pro']
        : REPLICATE_MODEL_REGISTRY['black-forest-labs/flux-1.1-pro'];
}

/**
 * Last-resort Replicate fallback for image generation when OpenRouter is down
 * or rejects the request. Routes to the Replicate equivalent of the requested
 * model with the correct per-model input schema; for models without a
 * Replicate equivalent (Gemini, GPT image, etc.) falls back to FLUX 1.1 Pro
 * (text-to-image) or FLUX Kontext Pro (when a reference image is supplied).
 *
 * Returns the output URL on success, or null if Replicate is unavailable /
 * failed (in which case the caller surfaces the original OpenRouter error).
 */
async function generateViaReplicateFallback(opts: {
    requestedModelId: string;
    replicateVersion?: string | null;
    prompt: string;
    aspectRatio?: string;
    referenceImages?: string[];
    width?: number;
    height?: number;
    negativePrompt?: string | null;
    token: string | null;
}): Promise<string | null> {
    const token = opts.token;
    if (!token) {
        console.warn('[ReplicateFallback] No Replicate token configured, skipping fallback');
        return null;
    }

    const httpRefs = (opts.referenceImages || []).filter(u => !!u && !u.startsWith('data:'));
    const refUrl = httpRefs[0] || null;
    const primary = resolveReplicateEntry(opts.requestedModelId, !!refUrl);

    // Try the primary resolved model first. If Replicate 404s the model path
    // (e.g. nano-banana-pro not yet public, or a community model with a stale
    // version), retry once with a known-good safe default so the user still
    // gets an image rather than a 500.
    const safeDefault: ReplicateModelEntry = refUrl
        ? REPLICATE_MODEL_REGISTRY['black-forest-labs/flux-kontext-pro']
        : REPLICATE_MODEL_REGISTRY['black-forest-labs/flux-1.1-pro'];

    const attempts: ReplicateModelEntry[] = primary.path === safeDefault.path
        ? [primary]
        : [primary, safeDefault];

    for (const entry of attempts) {
        const input = entry.buildInput({
            prompt: opts.prompt,
            aspectRatio: opts.aspectRatio,
            refImageUrl: refUrl,
            width: opts.width,
            height: opts.height,
            negativePrompt: opts.negativePrompt,
            // nano-banana accepts multiple refs via image_input[]
            _refs: httpRefs,
        } as any);

        // Version-pinned community models need /predictions with {version,input};
        // official models use /models/{owner}/{name}/predictions with {input}.
        const usingVersion = entry.useVersion && opts.replicateVersion;
        const url = usingVersion
            ? `${REPLICATE_API_BASE}/predictions`
            : `${REPLICATE_API_BASE}/models/${entry.path}/predictions`;
        const body = usingVersion
            ? { version: opts.replicateVersion, input }
            : { input };

        try {
            const response = await fetch(url, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json',
                    'Prefer': 'wait=120',
                },
                body: JSON.stringify(body),
            });

            if (!response.ok) {
                const errText = await response.text().catch(() => '');
                console.error(`[ReplicateFallback] Request failed (${entry.path}): ${response.status} ${errText.substring(0, 200)}`);
                // 404/422 typically mean the model path / input shape was rejected —
                // fall through to the next attempt. Other errors (5xx, 401, 429)
                // are unlikely to be helped by a model swap, but still try the
                // safe default since that's what the user wants.
                continue;
            }

            let result = await response.json();
            const start = Date.now();
            while (
                result.status !== 'succeeded' &&
                result.status !== 'failed' &&
                result.status !== 'canceled' &&
                Date.now() - start < 180000
            ) {
                await new Promise(r => setTimeout(r, 2000));
                const poll = await fetch(`${REPLICATE_API_BASE}/predictions/${result.id}`, {
                    headers: { 'Authorization': `Bearer ${token}` },
                });
                if (!poll.ok) {
                    console.error(`[ReplicateFallback] Poll failed (${entry.path}): ${poll.status}`);
                    break;
                }
                result = await poll.json();
            }

            if (result.status !== 'succeeded' || !result.output) {
                console.error(`[ReplicateFallback] Failed (${entry.path}): status=${result.status}, error=${result.error || 'none'}`);
                continue;
            }

            const outputUrl = Array.isArray(result.output) ? result.output[0] : result.output;
            console.log(`[ReplicateFallback] Success via ${entry.path} (requested ${opts.requestedModelId}): ${String(outputUrl).substring(0, 80)}...`);
            return outputUrl;
        } catch (e: any) {
            captureExternalApiFailure('replicate', e, {
                endpoint: 'fallback-generate',
                extras: { requested: opts.requestedModelId, resolved: entry.path, hasRef: !!refUrl },
            });
            // try the next attempt
        }
    }
    return null;
}

export type ImageQuality = 'standard' | 'hd' | 'ultra';
export type OpenRouterImageSize = '1K' | '2K' | '4K';

export const QUALITY_MULTIPLIERS: Record<ImageQuality, { resolution: number; creditMultiplier: number; imageSize: OpenRouterImageSize }> = {
    standard: { resolution: 1024, creditMultiplier: 1, imageSize: '1K' },
    hd:       { resolution: 2048, creditMultiplier: 1.5, imageSize: '2K' },
    ultra:    { resolution: 4096, creditMultiplier: 2, imageSize: '4K' },
};

/**
 * Per-model maximum supported image_size on OpenRouter.
 * Models not listed default to '1K' (upscaler handles the rest).
 */
export const MODEL_MAX_IMAGE_SIZE: Record<string, OpenRouterImageSize> = {
    // Gemini — 4K native
    'google/gemini-3-pro-image-preview': '4K',
    'google/gemini-3.1-flash-image-preview': '4K',
    // Higgsfield Soul — 2K default, 4K on ultra
    'higgsfield/soul': '4K',
    // Gemini 2.5 — max 2K
    'google/gemini-2.5-flash-image': '2K',
    // GPT Image — fixed sizes only, no image_size support (use upscaler)
    'openai/gpt-5-image': '1K',
    'openai/gpt-5-image-mini': '1K',
    'openai/gpt-image-1': '1K',
    // FLUX Ultra — native high-res via aspect_ratio, no image_size
    'black-forest-labs/flux-1.1-pro-ultra': '2K',
    // FLUX standard models — 1K only
    'black-forest-labs/flux-1.1-pro': '1K',
    'black-forest-labs/flux-1-pro': '1K',
    'black-forest-labs/flux-1-dev': '1K',
    'black-forest-labs/flux-1-schnell': '1K',
    // Ideogram — 1K only
    'ideogram/ideogram-v2': '1K',
    'ideogram/ideogram-v2-turbo': '1K',
    // Recraft — 1K only
    'recraft/recraft-v3': '1K',
    // Stable Diffusion — 1K only
    'stabilityai/sdxl': '1K',
    'stabilityai/sd-3.5-large': '1K',
    'stabilityai/sd-3.5-turbo': '1K',
};

/** Get the quality tiers a model actually supports */
export function getModelSupportedQualities(modelId: string): ImageQuality[] {
    const maxSize = MODEL_MAX_IMAGE_SIZE[modelId] || '1K';
    const sizeOrder: OpenRouterImageSize[] = ['1K', '2K', '4K'];
    const maxIndex = sizeOrder.indexOf(maxSize);
    const allQualities: { quality: ImageQuality; size: OpenRouterImageSize }[] = [
        { quality: 'standard', size: '1K' },
        { quality: 'hd', size: '2K' },
        { quality: 'ultra', size: '4K' },
    ];
    // Always include standard; include hd/ultra only if model supports natively
    // Models that don't support natively will use upscaler fallback
    return allQualities
        .filter(q => sizeOrder.indexOf(q.size) <= maxIndex)
        .map(q => q.quality);
}

/** Clamp quality to what a model natively supports (for image_size param) */
function clampImageSize(requestedSize: OpenRouterImageSize, modelId: string): OpenRouterImageSize {
    const maxSize = MODEL_MAX_IMAGE_SIZE[modelId] || '1K';
    const sizeOrder: OpenRouterImageSize[] = ['1K', '2K', '4K'];
    const requestedIndex = sizeOrder.indexOf(requestedSize);
    const maxIndex = sizeOrder.indexOf(maxSize);
    return sizeOrder[Math.min(requestedIndex, maxIndex)];
}

// Models that have a dedicated ultra/high-res variant on OpenRouter
const ULTRA_MODEL_UPGRADES: Record<string, string> = {
    'black-forest-labs/flux-1.1-pro': 'black-forest-labs/flux-1.1-pro-ultra',
    'black-forest-labs/flux-pro': 'black-forest-labs/flux-1.1-pro-ultra',
};

export interface GenerationParams {
    action: 'generate' | 'text' | 'edit' | 'storyboard' | 'enhance' | 'next_scene' | 'skin-enhance' | 'adjust';
    prompt: string;
    model?: string;
    image?: string; // URL or base64 - single image (backward compatibility)
    images?: string[]; // Array of URLs or base64 - multiple reference images
    aspectRatio?: string;
    count?: number;
    quality?: ImageQuality;
    systemPrompt?: string;
    mimeType?: string;
    imageCategory?: string;
    referenceImages?: string[]; // Alias for images
}

export interface GenerationResult {
    success: boolean;
    imageUrl?: string;
    text?: string;
    scenarios?: string[]; // For storyboard
    error?: string;
    /** Machine-readable failure code (e.g. 'safety_refusal') so callers can branch on it */
    code?: string;
    creditsUsed?: number;
    /** Whose provider key ran the job ('byok' → 0 credits charged) */
    keySource?: KeySource;
    /** code 'provider_pending': the durable provider job that will finish this in the background. */
    jobId?: string;
}

// Get model from database or use fallback
/** The configured default model id for a type (DB default row, else built-in). */
export async function getDefaultModelId(type: 'image' | 'text'): Promise<string> {
    return getModel(type);
}

async function getModel(type: 'image' | 'text'): Promise<string> {
    const p = prisma as any;
    const delegate = p.aiModel || p.AiModel || p.aIModel;

    if (!delegate) {
        console.warn("AiModel delegate not found on Prisma Client");
        return type === 'image' ? DEFAULT_IMAGE_MODEL : DEFAULT_TEXT_MODEL;
    }

    try {
        const model = await delegate.findFirst({
            where: {
                type,
                isDefault: true,
                isActive: true,
            },
        });

        if (model) {
            return model.modelId;
        }
    } catch (e) {
        console.error("Failed to fetch model from DB:", e);
    }

    return type === 'image' ? DEFAULT_IMAGE_MODEL : DEFAULT_TEXT_MODEL;
}

export async function generateContent(userId: string, userEmail: string, params: GenerationParams): Promise<GenerationResult> {
    try {
        const { action, prompt, image, count, model, aspectRatio, quality } = params;
        const qualityTier = quality || 'hd';
        const qualityConfig = QUALITY_MULTIPLIERS[qualityTier];

        // Fetch configured models from database FIRST
        const dbImageModelName = await getModel('image');
        const textModelName = await getModel('text');

        // Use requested model if present, otherwise default
        let imageModelName = model || dbImageModelName;

        // Look up the model's provider from DB
        const dbModelRecord = await prisma.aiModel.findUnique({
            where: { modelId: imageModelName },
            select: { provider: true, replicateVersion: true },
        });
        const imageProvider = dbModelRecord?.provider || (isHiggsfieldModel(imageModelName) ? 'higgsfield' : 'openrouter');

        // For ultra quality, upgrade to higher-res model variant if available
        if (qualityTier === 'ultra' && ULTRA_MODEL_UPGRADES[imageModelName]) {
            imageModelName = ULTRA_MODEL_UPGRADES[imageModelName];
        }

        // Reference images are USED or the job is refused — never silently
        // dropped (text-only models like Higgsfield Soul ignore them, which
        // used to leave only the subject name in the prompt). Higgsfield
        // discovered models are re-checked below once their listing is loaded.
        const isImageGenAction = action === 'generate' || action === 'edit' || action === 'next_scene' || action === 'skin-enhance';
        const referenceList = isImageGenAction ? collectReferenceImages(params) : [];
        const refCapability = getReferenceCapability(imageModelName, imageProvider);
        if (referenceList.length && !refCapability.acceptsReference) {
            return {
                success: false,
                code: REFERENCE_NOT_SUPPORTED_CODE,
                error: referenceNotSupportedMessage(imageModelName, SUGGESTED_REFERENCE_MODELS),
            };
        }
        // Forward every reference the model takes, in order (source image first).
        const forwardedRefs = refCapability.maxReferences > 0
            ? referenceList.slice(0, refCapability.maxReferences)
            : referenceList;

        // Plan feature gate: premium / Higgsfield providers need the plan feature.
        const providerLock = await checkProviderAccess(userId, imageProvider);
        if (providerLock) {
            return { success: false, code: 'feature_locked', error: providerLock.error || 'Upgrade required' };
        }

        // Pure BYOK: the job runs on the user's own key for the provider this
        // model routes to, or not at all. Atlas Cloud has no bring-your-own-key
        // option, so it is unavailable. The one exception: FREE-tier image
        // jobs may use the platform OpenRouter key within the daily allowance
        // (re-checked here so queued jobs can't overshoot it).
        const isImageAction = action !== 'enhance' && action !== 'text' && action !== 'adjust' && action !== 'storyboard';
        let openRouterKey = await resolveProviderKey(userId, 'openrouter');
        if (openRouterKey.source !== 'byok' && imageProvider !== 'higgsfield' && imageProvider !== 'atlas-cloud') {
            const allowance = await resolveImageKeyAccess(userId, 'openrouter', { isImage: isImageAction });
            if (allowance.access.kind === 'limit_reached') {
                return { success: false, code: DAILY_LIMIT_CODE, error: DAILY_LIMIT_MESSAGE };
            }
            if (allowance.access.kind === 'platform') {
                openRouterKey = { key: allowance.key, source: 'platform' };
            }
        }
        const higgsfieldKey = imageProvider === 'higgsfield'
            ? await resolveProviderKey(userId, 'higgsfield')
            : null;
        const keySource: KeySource =
            imageProvider === 'atlas-cloud' ? 'none'
            : higgsfieldKey ? higgsfieldKey.source
            : openRouterKey.source;

        if (keySource !== 'byok' && keySource !== 'platform') {
            const needed = imageProvider === 'atlas-cloud' ? null : higgsfieldKey ? 'higgsfield' as const : 'openrouter' as const;
            return { success: false, code: PROVIDER_SETUP_CODE, error: providerSetupMessage(needed) };
        }

        const resolvedModel = resolveModelId(imageModelName);
        const effectiveCount = Math.ceil((count || 1) * qualityConfig.creditMultiplier);

        // Get API Key (resolved above: BYOK → platform env → admin Config)
        const apiKey = openRouterKey.key;

        if (!apiKey && imageProvider !== 'higgsfield' && imageProvider !== 'atlas-cloud') {
            return { success: false, error: "Service configuration missing (API Key)" };
        }

        const headers = {
            "Authorization": `Bearer ${apiKey}`, // Fixed: Use the fetched apiKey
            "Content-Type": "application/json",
            "HTTP-Referer": process.env.NEXT_PUBLIC_SITE_URL || "https://nanocanvas.com",
            "X-Title": "FlyPic",
        };

        // Calculate the effective image_size for OpenRouter
        // Clamp to what the model natively supports; upscaler handles the gap
        const requestedImageSize = qualityConfig.imageSize;
        const effectiveImageSize = clampImageSize(requestedImageSize, imageModelName);
        const needsUpscale = requestedImageSize !== effectiveImageSize;

        // Calculate pixel dimensions for logging/DB (based on requested quality)
        const maxRes = qualityConfig.resolution;
        let width = maxRes;
        let height = maxRes;

        if (aspectRatio) {
            const ratioMap: Record<string, [number, number]> = {
                '1:1': [1, 1], '2:3': [2, 3], '3:2': [3, 2], '3:4': [3, 4], '4:3': [4, 3],
                '4:5': [4, 5], '5:4': [5, 4], '9:16': [9, 16], '16:9': [16, 9], '21:9': [21, 9],
            };
            const ratio = ratioMap[aspectRatio];
            if (ratio) {
                const [rw, rh] = ratio;
                if (rw >= rh) {
                    width = maxRes;
                    height = Math.round(maxRes * rh / rw);
                } else {
                    height = maxRes;
                    width = Math.round(maxRes * rw / rh);
                }
            }
        }

        // Build OpenRouter image_config using proper API parameters
        const imageConfig: Record<string, any> = {
            image_size: effectiveImageSize,
            ...(aspectRatio ? { aspect_ratio: aspectRatio } : {}),
        };

        let openRouterBody: any = {};
        let isImageGeneration = false;

        // Helper function to construct image content array for multiple reference images
        const buildImageContent = (promptText: string): any[] => {
            const content: any[] = [];

            // Every reference: image + images + referenceImages, deduped, capped to the model's max.
            const imageList = forwardedRefs;

            if (imageList && imageList.length > 0) {
                // Add each image as a separate content item
                imageList.forEach(imgUrl => {
                    content.push({
                        type: "image_url",
                        image_url: { url: imgUrl }
                    });
                });
            }

            // Add text prompt after images
            content.push({
                type: "text",
                text: promptText
            });

            return content;
        };

        switch (action) {
            case 'generate':
                isImageGeneration = true;
                const imageList = forwardedRefs;

                let messagesG = [];
                if (imageList && imageList.length > 0) {
                    messagesG = [{
                        role: "user",
                        content: buildImageContent(prompt)
                    }];
                } else {
                    messagesG = [{ role: "user", content: prompt }];
                }

                openRouterBody = {
                    model: imageModelName,
                    messages: messagesG,
                    modalities: ["image", "text"],
                    image_config: imageConfig,
                };
                break;

            case 'edit':
                isImageGeneration = true;
                // Ensure we have an image to edit. The source goes first, then
                // every extra reference (they used to be dropped here).
                if (!forwardedRefs.length) {
                    return { success: false, error: 'No source image provided for editing' };
                }
                openRouterBody = {
                    model: imageModelName,
                    messages: [{
                        role: "user",
                        content: buildImageContent(prompt)
                    }],
                    modalities: ["image", "text"],
                    image_config: imageConfig,
                };
                break;

            case 'next_scene':
                isImageGeneration = true;
                openRouterBody = {
                    model: imageModelName,
                    messages: [{
                        role: "user",
                        content: buildImageContent(prompt)
                    }],
                    modalities: ["image", "text"],
                    image_config: imageConfig,
                };
                break;

            case 'enhance':
                openRouterBody = {
                    model: textModelName,
                    messages: [
                        {
                            role: "system",
                            content: `You are a world-class AI Prompt Engineer specializing in high-end, hyper-realistic photography... Output ONLY the enhanced prompt text.`
                        },
                        { role: "user", content: prompt }
                    ],
                    temperature: 0.7,
                    max_tokens: 4000,
                };
                break;

            case 'adjust':
                openRouterBody = {
                    model: textModelName,
                    messages: [
                        {
                            role: "system",
                            content: `You rewrite image-generation prompts that were rejected by AI safety filters, preserving the user's creative intent while removing policy-triggering elements.

Common triggers to soften or replace: requests to change a person's ethnicity or race, real celebrity or public-figure names, explicit sexual content, minors in mature contexts, graphic violence, self-harm, copyrighted character names (use generic descriptions instead), and instructions that alter someone's identity ("make her look like X").

Guidelines:
- Keep the visual goal (pose, lighting, outfit, setting, mood) intact.
- Replace identity-swap language with neutral descriptors (e.g. "an East Asian woman with long black hair" instead of "replace the black woman with an asian woman").
- Remove any instruction to modify a specific real person's appearance.
- Stay concrete and visual — describe what should be in the image.
- Output ONLY the rewritten prompt, no explanation, no prefix, no quotes.`
                        },
                        { role: "user", content: prompt }
                    ],
                    temperature: 0.5,
                    max_tokens: 800,
                };
                break;

            case 'storyboard':
                openRouterBody = {
                    model: textModelName,
                    messages: [
                        {
                            role: "user",
                            content: `You are a professional movie director... Story Premise: "${prompt}" ... Return a simple array of strings...`
                        }
                    ],
                    response_format: { type: "json_object" },
                    max_tokens: 4000,
                };
                break;

            case 'skin-enhance':
                isImageGeneration = true;
                openRouterBody = {
                    model: imageModelName,
                    messages: [{
                        role: "user",
                        content: buildImageContent(prompt)
                    }],
                    modalities: ["image", "text"],
                    image_config: imageConfig,
                };
                break;

            case 'text':
                openRouterBody = {
                    model: model || textModelName, // Allow override
                    messages: [
                        ...(params.systemPrompt ? [{ role: "system", content: params.systemPrompt }] : []),
                        { role: "user", content: prompt }
                    ],
                    max_tokens: 4000,
                };
                break;

            default:
                return { success: false, error: "Invalid action" };
        }

        console.log(`[Generate] model=${imageModelName} provider=${imageProvider} quality=${qualityTier} image_size=${effectiveImageSize}(requested=${requestedImageSize}) needsUpscale=${needsUpscale} resolution=${width}x${height} action=${action} prompt="${prompt?.substring(0, 80)}..."`);
        console.log(`[Generate] image_config=${JSON.stringify(imageConfig)}`);

        // ── Atlas Cloud provider (WAN uncensored image generation) ──
        if (imageProvider === 'atlas-cloud' && isImageGeneration) {
            const atlasToken = await getAtlasCloudToken();
            if (!atlasToken) {
                return { success: false, error: "Atlas Cloud API key not configured. Add ATLAS_CLOUD_API_KEY in admin settings." };
            }

            // Atlas Cloud uses flat body: { model, prompt, images, size, negative_prompt, ... }
            const atlasInput: Record<string, any> = { prompt };
            if (width && height) atlasInput.size = `${width}*${height}`;

            // Image-to-image: pass reference images as array
            const refImages = forwardedRefs;
            if (refImages.length > 0) {
                atlasInput.images = refImages;
            }

            // Negative prompt support
            if (params.systemPrompt) {
                atlasInput.negative_prompt = params.systemPrompt;
            }

            console.log(`[Generate] Sending to Atlas Cloud:`, { model: imageModelName, inputKeys: Object.keys(atlasInput) });

            const task = await createAtlasTask(imageModelName, atlasInput);
            const completed = await waitForAtlasTask(task.id, 300000);

            // Atlas Cloud returns outputs[0] with the image URL
            let imageUrl = completed.outputs?.[0] || null;

            if (!imageUrl) {
                return { success: false, error: `No image generated by Atlas Cloud model ${imageModelName}` };
            }

            let finalImageUrl = imageUrl;

            // Upload to Vercel Blob
            if (isStorageConfigured()) {
                try {
                    let imageBlob: Blob;
                    if (finalImageUrl.startsWith('data:')) {
                        const base64Data = finalImageUrl.split(',')[1];
                        const binaryData = Buffer.from(base64Data, 'base64');
                        imageBlob = new Blob([binaryData], { type: 'image/png' });
                    } else {
                        const imageRes = await fetch(finalImageUrl);
                        imageBlob = await imageRes.blob();
                    }
                    const filename = `${userId}-${Date.now()}.png`;
                    const blob = await put(filename, imageBlob, { access: 'public' });
                    finalImageUrl = blob.url;
                } catch (err) {
                    console.error("Vercel Blob upload failed:", err);
                }
            }

            // Charge credits
            const chargeResult = await chargeForGeneration(userId, {
                modelId: imageModelName,
                type: 'image',
                count: effectiveCount,
                context: { prompt, action: 'generate', aspectRatio, quality: qualityTier, resolution: `${width}x${height}` },
                keySource,
            });

            if (!chargeResult.success) {
                return { success: false, error: chargeResult.error || 'Credit charge failed' };
            }

            // Log the generation
            try {
                const userRecord = await prisma.user.findUnique({
                    where: { id: userId },
                    select: { defaultPrivate: true },
                });
                await prisma.generation.create({
                    data: {
                        userId,
                        prompt,
                        imageUrl: finalImageUrl,
                        type: 'image',
                        model: imageModelName,
                        aspectRatio,
                        creditsUsed: chargeResult.creditCost ?? effectiveCount,
                        keySource,
                        isPublic: userRecord?.defaultPrivate ? false : true,
                    }
                });
            } catch (e) {
                console.error("[Generate] Failed to log generation:", e);
            }

            return { success: true, imageUrl: finalImageUrl, creditsUsed: chargeResult.creditCost, keySource };
        }

        // ── Higgsfield provider ─────────────────────────────────────
        if (imageProvider === 'higgsfield' && isImageGeneration) {
            if (!higgsfieldKey?.key) {
                return { success: false, error: "Higgsfield isn't connected. Add your Higgsfield key under Connect your AI." };
            }
            // Discovered models: load their listed output_type / operation_type.
            await ensureHiggsfieldModelKnown(imageModelName, higgsfieldKey.key);
            const hfModel = getHiggsfieldImageModel(imageModelName);
            if (!isHiggsfieldModel(imageModelName) || hfModel === null) {
                return { success: false, error: `Unknown Higgsfield image model: ${imageModelName}` };
            }

            // Reference models get every source/reference image as a public URL
            // in the exact field their endpoint reads (catalog `reference`
            // spec: scalar image_url, or image_urls capped at the max); inline
            // data: images are hosted first. A text-only model with references
            // is refused rather than silently ignoring them.
            if (referenceList.length && !hfModel.reference) {
                return {
                    success: false,
                    code: REFERENCE_NOT_SUPPORTED_CODE,
                    error: referenceNotSupportedMessage(imageModelName, SUGGESTED_REFERENCE_MODELS),
                };
            }
            let hfImages: string[] = [];
            if (hfModel.reference) {
                const sources = referenceList;
                hfImages = await Promise.all(sources.map(async (src, i) => {
                    if (!src.startsWith('data:') || !isStorageConfigured()) return src;
                    try {
                        const [meta, b64] = src.split(',');
                        const mime = meta.match(/^data:([^;]+)/)?.[1] || 'image/png';
                        const ext = mime.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
                        const hosted = await put(
                            `hf-source-${userId}-${Date.now()}-${i}.${ext}`,
                            new Blob([Buffer.from(b64, 'base64')], { type: mime }),
                            { access: 'public' }
                        );
                        return hosted.url;
                    } catch (err) {
                        console.error("[Higgsfield] Source image upload failed:", err);
                        return src;
                    }
                }));
            }

            let url: string;
            try {
                ({ url } = await runHiggsfield(
                    imageModelName,
                    { prompt, aspectRatio, quality: qualityTier, imageUrl: hfImages[0] ?? null, referenceImages: hfImages.slice(1) },
                    { userId, key: higgsfieldKey.key, maxWaitMs: 280000 }
                ));
            } catch (err) {
                // Input errors (no/unreachable public source image) are caught
                // before any paid call; job errors carry Higgsfield's request id.
                // Both messages are user-facing — never collapse to "Generation failed".
                if (isHiggsfieldInputError(err) || isHiggsfieldJobError(err)) {
                    console.warn(`[Generate] Higgsfield ${imageModelName} failed: ${(err as Error).message}`);
                    return { success: false, error: (err as Error).message };
                }
                // Our wait ended while Higgsfield still runs (and bills) it: hand it
                // to a durable provider job so the image still lands in the feed.
                const handed = await handoffHiggsfieldTimeout(err, {
                    userId,
                    modelId: imageModelName,
                    kind: 'image',
                    label: imageModelName,
                    output: {
                        prompt, model: imageModelName, generationType: 'image', aspectRatio: aspectRatio ?? null,
                        isPublic: false, keySource, creditsUsed: 0, storagePrefix: 'generations', contentType: 'image/png', ext: 'png',
                    },
                });
                if (handed) return { success: false, error: handed.message, code: 'provider_pending', jobId: handed.jobId };
                throw err;
            }

            let finalImageUrl = url;
            if (isStorageConfigured()) {
                try {
                    const imageRes = await fetch(finalImageUrl);
                    const imageBlob = await imageRes.blob();
                    const blob = await put(`${userId}-${Date.now()}.png`, imageBlob, { access: 'public' });
                    finalImageUrl = blob.url;
                } catch (err) {
                    console.error("Storage upload failed:", err);
                }
            }

            const chargeResult = await chargeForGeneration(userId, {
                modelId: imageModelName,
                type: 'image',
                count: effectiveCount,
                context: { prompt, action: 'generate', aspectRatio, quality: qualityTier, provider: 'higgsfield' },
                keySource,
            });
            if (!chargeResult.success) {
                return { success: false, error: chargeResult.error || 'Credit charge failed' };
            }

            try {
                const userRecord = await prisma.user.findUnique({
                    where: { id: userId },
                    select: { defaultPrivate: true },
                });
                await prisma.generation.create({
                    data: {
                        userId,
                        prompt,
                        imageUrl: finalImageUrl,
                        originalUrl: url !== finalImageUrl ? url : undefined,
                        type: 'image',
                        quality: qualityTier,
                        model: imageModelName,
                        aspectRatio,
                        creditsUsed: chargeResult.creditCost,
                        keySource,
                        isPublic: userRecord?.defaultPrivate ? false : true,
                    }
                });
            } catch (e) {
                console.error("[Generate] Failed to log generation:", e);
            }

            return { success: true, imageUrl: finalImageUrl, creditsUsed: chargeResult.creditCost, keySource };
        }

        // ── OpenRouter provider (default) ──────────────────────────
        // Any failure mode below (HTTP error, 200-OK with body-level error,
        // fetch throw, JSON parse failure, 200-OK with no image and no safety
        // refusal) funnels through this single helper so image generation
        // ALWAYS gets a Replicate retry before we surface a 500 to the client.
        let fallbackImageUrl: string | null = null;
        const tryReplicateFallback = async (reason: string): Promise<void> => {
            if (!isImageGeneration || fallbackImageUrl) return;
            console.warn(`[Generate] Attempting Replicate fallback for ${imageModelName} — reason: ${reason}`);
            fallbackImageUrl = await generateViaReplicateFallback({
                requestedModelId: imageModelName,
                replicateVersion: dbModelRecord?.replicateVersion ?? null,
                prompt,
                aspectRatio,
                referenceImages: forwardedRefs,
                width,
                height,
                negativePrompt: params.systemPrompt ?? null,
                token: await getAuxReplicateToken(userId, keySource),
            });
            if (fallbackImageUrl) {
                console.log(`[Generate] Replicate fallback succeeded after: ${reason}`);
            } else {
                console.error(`[Generate] Replicate fallback FAILED after: ${reason}`);
            }
        };

        let response: Response | null = null;
        let errText: string | null = null;
        let okBody: string | null = null;
        let okJson: any = null;
        let bodyLevelError: string | null = null;
        let hardFailure: { status: number; reason: string } | null = null;

        try {
            response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
                method: "POST",
                headers,
                body: JSON.stringify(openRouterBody),
                signal: AbortSignal.timeout(300000)
            });

            // Modality retry: if model doesn't support image, retry with a known image-capable one.
            if (!response.ok && isImageGeneration) {
                errText = await response.text();
                if (response.status === 404 || errText.includes('modalities') || errText.includes('does not support') || errText.includes('not available')) {
                    const FALLBACK_IMAGE_MODEL = 'google/gemini-2.5-flash-image';
                    console.warn(`[Generate] Model ${openRouterBody.model} failed (${response.status}), retrying with ${FALLBACK_IMAGE_MODEL}. Error: ${errText.slice(0, 200)}`);
                    openRouterBody.model = FALLBACK_IMAGE_MODEL;
                    response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
                        method: "POST",
                        headers,
                        body: JSON.stringify(openRouterBody),
                        signal: AbortSignal.timeout(300000)
                    });
                    errText = null; // fresh response
                }
            }

            // Buffer the body once. If JSON parsing fails on a 200, treat it as a hard failure.
            if (response.ok) {
                okBody = await response.text();
                try { okJson = JSON.parse(okBody); }
                catch (parseErr: any) {
                    hardFailure = { status: 200, reason: `body-parse-failed: ${parseErr?.message || 'invalid JSON'}` };
                }
                // OpenRouter passes upstream provider errors back as 200 OK with { error: {...} }.
                if (!hardFailure && okJson && typeof okJson === 'object' && okJson.error && !okJson.choices) {
                    bodyLevelError =
                        (typeof okJson.error === 'string' ? okJson.error
                        : okJson.error?.message || JSON.stringify(okJson.error)) || 'OpenRouter returned error in body';
                    hardFailure = { status: 200, reason: `body-error: ${(bodyLevelError || '').slice(0, 120)}` };
                }
            } else {
                if (errText === null) errText = await response.text();
                hardFailure = { status: response.status, reason: `http-${response.status}: ${errText.slice(0, 120)}` };
            }
        } catch (fetchErr: any) {
            // Network/timeout/AbortError — funnel into the same fallback path.
            const msg = fetchErr?.message || String(fetchErr);
            console.error(`[Generate] OpenRouter fetch threw: ${msg}`);
            hardFailure = { status: 0, reason: `fetch-threw: ${msg.slice(0, 200)}` };
            errText = msg;
        }

        if (hardFailure) {
            captureExternalApiFailure('openrouter', new Error(`OpenRouter ${hardFailure.status}: ${hardFailure.reason}`), {
                endpoint: '/api/v1/chat/completions',
                status: hardFailure.status,
                userId,
                extras: {
                    body: (errText || okBody || '').slice(0, 1000),
                    model: params?.model,
                    action: params?.action,
                    bodyLevelError: !!bodyLevelError,
                },
            });
            await tryReplicateFallback(hardFailure.reason);
            if (!fallbackImageUrl) {
                return {
                    success: false,
                    error: `AI Service Error: ${hardFailure.status} - ${errText || bodyLevelError || 'unknown'}`,
                };
            }
        }

        // okJson was already parsed above (or is null because we hit the fallback path).
        const data: any = fallbackImageUrl ? null : okJson;

        if (isImageGeneration) {
            // Try multiple response formats (varies by model/provider)
            const message = fallbackImageUrl ? null : data.choices?.[0]?.message;
            let imageUrl = fallbackImageUrl || message?.images?.[0]?.image_url?.url;

            // Fallback: some models return image in content array
            if (!imageUrl && Array.isArray(message?.content)) {
                const imgPart = message.content.find((c: any) => c.type === 'image_url' || c.type === 'image');
                imageUrl = imgPart?.image_url?.url || imgPart?.url;
            }

            // Fallback: base64 inline image
            if (!imageUrl && message?.images?.[0]?.b64_json) {
                imageUrl = `data:image/png;base64,${message.images[0].b64_json}`;
            }

            if (!imageUrl) {
                // A 200 OK with no image is usually a safety-filter refusal.
                // Gemini/Claude return refusal text as message.content (string) or message.refusal,
                // and finish_reason may be 'content_filter' or 'safety'.
                const finishReason = data.choices?.[0]?.finish_reason;
                const refusalText =
                    (typeof message?.content === 'string' && message.content.trim()) ? message.content.trim() :
                    (typeof message?.refusal === 'string' && message.refusal.trim()) ? message.refusal.trim() :
                    null;
                const isSafetyRefusal = !!refusalText || finishReason === 'content_filter' || finishReason === 'safety';

                console.error("[Generate] No image in response. Model:", imageModelName, "FinishReason:", finishReason, "Keys:", JSON.stringify(Object.keys(message || {})), "Full choices[0]:", JSON.stringify(data.choices?.[0]).substring(0, 500));

                if (isSafetyRefusal) {
                    return {
                        success: false,
                        code: 'safety_refusal',
                        error: `SAFETY_REFUSAL: Your prompt may contain sensitive content the model declined to render. Try a different prompt or use Auto-adjust.`,
                    };
                }
                // Not a safety refusal — OpenRouter returned 200 but no usable image
                // (empty choices, weird content shape, provider hiccup). Try Replicate.
                await tryReplicateFallback(`200-no-image: finish=${finishReason || 'none'}`);
                if (fallbackImageUrl) {
                    imageUrl = fallbackImageUrl;
                } else {
                    return { success: false, error: `No image generated by ${imageModelName}` };
                }
            }

            let finalImageUrl = imageUrl;

            // Upload to Vercel Blob FIRST so we have a real URL for upscaling
            // (Replicate can't fetch data: URIs or short-lived OpenRouter URLs)
            if (isStorageConfigured()) {
                try {
                    let imageBlob: Blob;
                    if (finalImageUrl.startsWith('data:')) {
                        const base64Data = finalImageUrl.split(',')[1];
                        const binaryData = Buffer.from(base64Data, 'base64');
                        imageBlob = new Blob([binaryData], { type: 'image/png' });
                    } else {
                        const imageRes = await fetch(finalImageUrl);
                        imageBlob = await imageRes.blob();
                    }
                    const filename = `${userId}-${Date.now()}.png`;
                    const blob = await put(filename, imageBlob, { access: 'public' });
                    finalImageUrl = blob.url;
                    console.log(`[Generate] Uploaded to Blob: ${finalImageUrl.substring(0, 80)}...`);
                } catch (err) {
                    console.error("Vercel Blob upload failed:", err);
                }
            }

            // Auto-upscale only when model can't natively produce the requested resolution
            // (i.e., the requested image_size was clamped down)
            if (needsUpscale && qualityTier !== 'standard') {
                console.log(`[Generate] Model doesn't support ${requestedImageSize} natively (clamped to ${effectiveImageSize}), auto-upscaling to ${width}x${height}`);
                const upscaledUrl = await autoUpscale(finalImageUrl, width, height, await getAuxReplicateToken(userId, keySource));
                if (upscaledUrl) {
                    console.log(`[Generate] Upscale succeeded`);
                    if (isStorageConfigured()) {
                        try {
                            const upRes = await fetch(upscaledUrl);
                            const upBlob = await upRes.blob();
                            const upFilename = `${userId}-${Date.now()}-up.png`;
                            const blob = await put(upFilename, upBlob, { access: 'public' });
                            finalImageUrl = blob.url;
                        } catch (err) {
                            console.error("Upscaled Blob upload failed:", err);
                            finalImageUrl = upscaledUrl;
                        }
                    } else {
                        finalImageUrl = upscaledUrl;
                    }
                } else {
                    console.warn(`[Generate] Upscale failed, serving at ${effectiveImageSize} resolution`);
                }
            } else if (qualityTier !== 'standard') {
                console.log(`[Generate] Model natively supports ${effectiveImageSize}, no upscale needed`);
            }

            // Charge credits using unified service with quality multiplier
            const chargeResult = await chargeForGeneration(userId, {
                modelId: imageModelName,
                type: 'image',
                count: effectiveCount,
                context: {
                    prompt,
                    action: 'generate',
                    aspectRatio,
                    quality: qualityTier,
                    resolution: `${width}x${height}`,
                },
                keySource,
            });

            if (!chargeResult.success) {
                return { success: false, error: chargeResult.error || 'Credit charge failed' };
            }

            // Log the generation with full metadata
            const genDuration = Date.now() - (performance.now() ? Date.now() - performance.now() : 0);
            try {
                // Check user's privacy preference
                const userRecord = await prisma.user.findUnique({
                    where: { id: userId },
                    select: { defaultPrivate: true, subscriptionStatus: true },
                });
                const isPublic = userRecord?.defaultPrivate ? false : true;

                await prisma.generation.create({
                    data: {
                        userId: userId,
                        prompt: prompt,
                        imageUrl: finalImageUrl,
                        originalUrl: imageUrl !== finalImageUrl ? imageUrl : undefined,
                        isPublic,
                        type: 'image',
                        quality: qualityTier,
                        model: imageModelName,
                        aspectRatio: aspectRatio || undefined,
                        creditsUsed: keySource === 'byok' ? 0 : effectiveCount,
                        keySource,
                        width: width,
                        height: height,
                    }
                });
            } catch (logError) {
                console.error("Failed to log generation:", logError);
            }

            return {
                success: true,
                imageUrl: finalImageUrl,
                creditsUsed: chargeResult.creditCost,
                keySource,
            };

        } else if (action === 'enhance' || action === 'text' || action === 'adjust') {
            const text = data.choices?.[0]?.message?.content;

            // Charge credits for text generation using unified service
            const chargeResult = await chargeForGeneration(userId, {
                modelId: model || textModelName,
                type: 'text',
                count: 1,
                context: { prompt, action },
                keySource,
            });

            if (!chargeResult.success) {
                console.warn('[ai-generation] Text generation credit charge failed:', chargeResult.error);
            }

            return { success: true, text, creditsUsed: chargeResult.creditCost, keySource };
        } else if (action === 'storyboard') {
            const content = data.choices?.[0]?.message?.content;
            let scenarios = [];
            try {
                const parsed = JSON.parse(content);
                scenarios = Array.isArray(parsed) ? parsed : (parsed.scenes || []);
            } catch (e) {
                console.error("Failed to parse storyboard JSON", e);
            }

            // Charge credits for storyboard generation
            const chargeResult = await chargeForGeneration(userId, {
                modelId: textModelName,
                type: 'text',
                count: 1,
                context: { prompt, action: 'storyboard' },
                keySource,
            });

            return { success: true, scenarios, creditsUsed: chargeResult.creditCost, keySource };
        }

        return { success: false, error: "Unknown response type" };

    } catch (error: any) {
        captureGenerationFailure(error, {
            userId,
            userEmail,
            model: params?.model,
            action: params?.action,
            prompt: params?.prompt,
        });
        return { success: false, error: error.message || "Internal Server Error" };
    }
}

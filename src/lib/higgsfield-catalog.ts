/**
 * Higgsfield model catalog — the ONE place Higgsfield models are defined.
 *
 * Client-safe: no server imports, no secrets. The API client
 * (src/lib/higgsfield.ts), pricing defaults (credits/model-pricing.ts), the
 * AiModel seed (prisma/seed-higgsfield.ts) and the model pickers
 * (/api/models) all derive from HIGGSFIELD_MODELS.
 *
 * Two layers:
 *  - HIGGSFIELD_MODELS: the six well-known models (Soul, Kling 2.5 Turbo,
 *    Minimax Hailuo 2.3) with exact, precise bodies. They are the fallback
 *    list when there is no key or discovery has not run yet.
 *  - Discovered models: everything the caller's key lists at `GET /models`
 *    (`{ items: [{ slug, title, operation_type[], output_type, ... }] }`).
 *    The `slug` is the generation path (`POST /{slug}`). They get a minimal
 *    generic body (see genericInput) and are kept in a registry so the
 *    runtime knows their output type and whether they need a source image.
 *
 * Video-input endpoints (Genjutsu, Kling motion control, Seedance/Kling video
 * edit, reference-to-video …) have a documented per-endpoint contract in
 * HIGGSFIELD_VIDEO_ENDPOINTS — they get a precise body and a `videoInput`
 * capability whether they are static or discovered.
 */
import type { VideoInputCapability } from './video-input';
import { durationIn, durationSchemaOf, rangeSpec, setSpec, snapDuration, type DurationSpec } from './video-duration';

/** flypic generation params, before they are mapped to a model's body. */
export interface HiggsfieldGenParams {
    prompt: string;
    aspectRatio?: string | null;
    /** Number of images (Soul: 1-4). */
    count?: number | string | null;
    /** flypic quality tier — 'ultra' maps to Soul's 4K. */
    quality?: string | null;
    /** Explicit Soul resolution; wins over `quality`. */
    resolution?: string | null;
    /** Start frame / source image (the first reference). Must be an http(s) URL. */
    imageUrl?: string | null;
    /**
     * Every further reference/source image, in order. Image-input models get
     * `[imageUrl, ...referenceImages]` (public https only, deduped) — see collectImages.
     */
    referenceImages?: (string | null | undefined)[] | null;
    /** Clip length in seconds; snapped to the model's allowed values. */
    duration?: number | string | null;
    /**
     * Discovered (non-static) models get a minimal body; these fields are
     * only forwarded to them when set here, i.e. explicitly chosen by the
     * user — never defaults a route filled in.
     */
    explicit?: { duration?: number | null; aspectRatio?: string | null; resolution?: string | null } | null;
    negativePrompt?: string | null;
    cfgScale?: number | string | null;
    promptOptimizer?: boolean | null;
    /**
     * Source / reference video (public https). Only models with a
     * `videoInput` capability accept it — every other model rejects it.
     */
    videoUrl?: string | null;
}

export type HiggsfieldModelType = 'image' | 'video';
export type HiggsfieldMode = 'text-to-image' | 'image-to-image' | 'text-to-video' | 'image-to-video' | 'video-to-video';
/** Whether a model takes a source image: must have one, may take one, or never. */
export type HiggsfieldImageInput = 'required' | 'optional' | 'none';

export interface HiggsfieldModel {
    /** flypic model id (AiModel.modelId) */
    id: string;
    /** Exact API path from the OpenAPI spec */
    endpoint: string;
    type: HiggsfieldModelType;
    mode: HiggsfieldMode;
    /** Picker label */
    name: string;
    /** Picker group ("Higgsfield Soul", "Kling 2.5 Turbo", ...) */
    group: string;
    /** Models sharing a family are the text/image variants of one model. */
    family: string;
    description: string;
    /** Source-image handling (see higgsfieldImageInput). */
    imageInput: HiggsfieldImageInput;
    /** Source/reference video the endpoint accepts (absent = no video input). */
    videoInput?: VideoInputCapability;
    /**
     * Exact field + shape the endpoint reads reference images from, or null
     * when it takes none (see higgsfieldReferenceSpec).
     */
    reference: HiggsfieldReferenceSpec | null;
    /** Raw `operation_type` from `GET /models` (discovered models only). */
    operationTypes?: readonly string[];
    /** Allowed clip lengths in seconds (video only) */
    durations?: readonly number[];
    creditCost: number;
    /** Estimated provider cost in USD: per image, or per default-length clip. */
    apiCostUsd: number;
    /** Map flypic params to this endpoint's exact request body. */
    buildInput: (req: HiggsfieldGenParams) => Record<string, unknown>;
}

export const SOUL_ASPECT_RATIOS = ['1:1', '4:3', '3:4', '3:2', '2:3', '5:4', '4:5', '16:9', '9:16', '21:9'] as const;
const SOUL_RESOLUTIONS = ['720p', '1080p'] as const;

function clamp(n: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, n));
}

/** Finite number from a number or numeric string ("10", "10s"), else null. */
function toNumber(v: unknown): number | null {
    if (typeof v === 'number') return Number.isFinite(v) ? v : null;
    if (typeof v === 'string') {
        const n = parseFloat(v);
        return Number.isFinite(n) ? n : null;
    }
    return null;
}

// Length snapping lives in video-duration.ts (shared with the routes + pickers).
export { snapDuration };

/**
 * A bad request caught before calling the API (missing prompt / source
 * image). `message` is safe to show the user as-is; routes answer 400.
 */
export class HiggsfieldInputError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'HiggsfieldInputError';
    }
}

export const HIGGSFIELD_NEEDS_SOURCE_IMAGE =
    'This model needs a source image (upload or generate one first).';
export const HIGGSFIELD_SOURCE_IMAGE_NOT_PUBLIC =
    'This model needs the source image at a public https URL (upload or generate one first).';
export const HIGGSFIELD_REFERENCE_NOT_SUPPORTED =
    "This model is text-only and can't use reference images — pick a reference-capable model (e.g. Qwen Image 3 Edit, Marketing Studio Image, Nano Banana, GPT Image) or remove the references.";

const PRIVATE_HOST = /^(localhost|0\.0\.0\.0|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|\[?::1\]?$|.*\.local$|.*\.internal$)/i;

/** True for an https URL Higgsfield's servers can fetch (no data:, no LAN hosts). */
export function isPublicImageUrl(url: string | null | undefined): url is string {
    if (!url || typeof url !== 'string') return false;
    try {
        const u = new URL(url);
        return u.protocol === 'https:' && !!u.hostname && !PRIVATE_HOST.test(u.hostname);
    } catch {
        return false;
    }
}

/** Trimmed non-empty strings from `[imageUrl, ...referenceImages]`, in order. */
function rawImages(req: HiggsfieldGenParams): string[] {
    const refs = Array.isArray(req.referenceImages) ? req.referenceImages : [];
    return [req.imageUrl, ...refs]
        .map((u) => (typeof u === 'string' ? u.trim() : ''))
        .filter(Boolean);
}

/**
 * Every source/reference image Higgsfield can fetch, in order:
 * `[imageUrl, ...referenceImages]`, trimmed, public https only (data: URIs
 * and private hosts dropped), deduped keeping the first occurrence.
 */
export function collectImages(req: HiggsfieldGenParams): string[] {
    return [...new Set(rawImages(req).filter((u) => isPublicImageUrl(u)))];
}

/**
 * All source images as public https URLs; throws a user-facing error when
 * there are none (no image at all → needs-source; only unfetchable ones →
 * not-public).
 */
function requireImages(req: HiggsfieldGenParams): string[] {
    const urls = collectImages(req);
    if (urls.length) return urls;
    throw new HiggsfieldInputError(
        rawImages(req).length ? HIGGSFIELD_SOURCE_IMAGE_NOT_PUBLIC : HIGGSFIELD_NEEDS_SOURCE_IMAGE
    );
}

/**
 * Where an endpoint reads reference images from. Shapes differ per endpoint
 * and are NOT interchangeable (verified live: the i2v endpoints reject an
 * `image_urls` array and need the scalar `image_url`), so every body carries
 * exactly the one field its schema declares.
 */
export interface HiggsfieldReferenceSpec {
    /** Body field, e.g. `image_url`, `image_urls`, `first_frame_url`. */
    field: string;
    /** `scalar` = one URL string, `array` = ordered list of URLs. */
    shape: 'scalar' | 'array';
    /** Most references the endpoint accepts (extras are dropped, in order). */
    max: number;
    /** The endpoint fails without one. */
    required: boolean;
}

const scalarRef = (field: string, required: boolean): HiggsfieldReferenceSpec => ({ field, shape: 'scalar', max: 1, required });
const arrayRef = (max: number, required: boolean): HiggsfieldReferenceSpec => ({ field: 'image_urls', shape: 'array', max, required });

/**
 * Reference inputs per endpoint, from each model's "Complete JSON schema" at
 * https://docs.higgsfield.ai/docs/models/<family>/<workflow>.md (fetched
 * 2026-10-04). `null` = the endpoint takes no reference image URL, even if
 * `GET /models` lists an image operation for it. Unlisted endpoints fall back
 * to the slug rules in higgsfieldReferenceSpec.
 */
export const HIGGSFIELD_REFERENCE_SPECS: Readonly<Record<string, HiggsfieldReferenceSpec | null>> = {
    // ── Image ──
    // Soul: `image_reference_url` only steers prompt enhancement; identity
    // comes from a trained Soul ID (`custom_reference_id`), not a photo.
    '/higgsfield-ai/soul/standard': null,
    // Soul 2 / Cinema: `custom_reference_id` (trained Soul ID) only — no image URL field.
    '/higgsfield-ai/soul/v2/standard': null,
    '/higgsfield-ai/soul/cinema': null,
    '/alibaba/qwen-image-3/edit': arrayRef(3, true), // 1-3 ordered references, required
    '/alibaba/qwen-image-3/text-to-image': null,
    '/marketing-studio/image': arrayRef(16, false),
    '/marketing-studio/image/flare': arrayRef(16, false),
    '/marketing-studio/image/sunburst': arrayRef(16, false),
    '/xai/grok-imagine-image-2.0': arrayRef(10, false),
    '/ideogram/v4.0': scalarRef('image_url', false),
    '/z-image/turbo': null,
    '/recraft/v4.1/text-to-image': null,
    // ── Video: reference-to-video takes an ordered list ──
    '/minimax/h3/reference-to-video': arrayRef(9, false),
    '/bytedance/seedance-2.0/reference-to-video': arrayRef(9, false),
    '/bytedance/seedance-2.5/reference-to-video': arrayRef(30, false),
    '/alibaba/wan-3.0/reference-to-video': arrayRef(10, false),
    '/alibaba/wan-3.0-prime/reference-to-video': arrayRef(10, false),
    '/alibaba/happy-horse/reference-to-video': arrayRef(9, true),
    '/alibaba/happy-horse/v1.1/reference-to-video': arrayRef(9, true),
    '/xai/grok-imagine-video/v1.5/reference-to-video': arrayRef(7, false),
    '/kling-video/omni/first-last-frame': scalarRef('first_frame_url', true),
    '/kling-video/o3/first-last-frame': scalarRef('first_frame_url', false),
    '/higgsfield/cinema-studio/4.0': arrayRef(30, false),
};

/**
 * The reference spec for an endpoint: the documented one when known, else
 * from the slug —
 *  - `.../image-to-video[/...]`, motion-control → scalar `image_url` (1)
 *  - `.../reference-to-video`, `.../image-reference` → `image_urls` array
 *  - `.../first-last-frame` → scalar `first_frame_url`
 *  - any other image-input model → `image_urls` (image) / `image_url` (video)
 *  - no image input → null
 */
export function higgsfieldReferenceSpec(
    endpoint: string,
    imageInput: HiggsfieldImageInput,
    type: HiggsfieldModelType
): HiggsfieldReferenceSpec | null {
    if (Object.prototype.hasOwnProperty.call(HIGGSFIELD_REFERENCE_SPECS, endpoint)) {
        return HIGGSFIELD_REFERENCE_SPECS[endpoint];
    }
    const required = imageInput === 'required';
    if (/\/image-to-video(\/|$)|\/motion-control(\/|$)/i.test(endpoint)) return scalarRef('image_url', true);
    if (/\/(reference-to-video|image-reference)(\/|$)/i.test(endpoint)) return arrayRef(4, required);
    if (/\/first-last-frame$/i.test(endpoint)) return scalarRef('first_frame_url', required);
    if (imageInput === 'none') return null;
    return type === 'image' ? arrayRef(4, required) : scalarRef('image_url', required);
}

/** imageInput as the reference spec dictates (a documented `null` wins over operation_type). */
function imageInputFromSpec(spec: HiggsfieldReferenceSpec | null): HiggsfieldImageInput {
    return !spec ? 'none' : spec.required ? 'required' : 'optional';
}

/**
 * The exact reference field for a body: `{ image_url: first }` for a scalar
 * endpoint, `{ image_urls: [...first max] }` for a list endpoint.
 */
export function higgsfieldReferenceFields(spec: HiggsfieldReferenceSpec, urls: readonly string[]): Record<string, unknown> {
    return spec.shape === 'scalar' ? { [spec.field]: urls[0] } : { [spec.field]: urls.slice(0, spec.max) };
}

/**
 * @deprecated Sent both shapes; the i2v endpoints reject the array. Use
 * higgsfieldReferenceFields with the model's `reference` spec.
 */
export function higgsfieldImageFields(urls: readonly string[]): { image_url: string; image_urls: string[] } {
    return { image_url: urls[0], image_urls: [...urls] };
}

/** Client-facing reference capability of a Higgsfield model. */
export function higgsfieldReferenceCapability(m: HiggsfieldModel) {
    const ref = m.reference;
    return {
        acceptsReference: !!ref,
        imageToImage: !!ref,
        maxReferences: ref ? ref.max : 0,
        referenceRequired: !!ref?.required,
        referenceField: ref ? ref.field : null,
        referenceShape: ref ? ref.shape : null,
    };
}

const opKey = (op: string) => op.toLowerCase().replace(/[^a-z0-9]/g, '');
/** image_edit, image2video, image-to-image, i2v, ... */
const IMAGE_OP = /^(image(2|to)|i2[iv]$)|edit/;
/** text2image, text-to-video, t2v, ... */
const TEXT_OP = /^(text(2|to)|t2[iv]$)/;
/** Slugs that name an image-input endpoint outright. */
const IMAGE_SLUG = /(image-to-video|image-to-image|(^|\/)edit(\/|$))/i;

/**
 * Does this model take a source image?
 *  - slug names an image-input endpoint (`.../image-to-video`, `.../edit`) → required
 *  - operation_type has an image op (image_edit, image2video) and no text op → required
 *  - operation_type has both image and text ops → optional (image sent when given)
 *  - otherwise (text2image, text2video) → none
 */
export function higgsfieldImageInput(slug: string, operationTypes: readonly string[] = []): HiggsfieldImageInput {
    if (IMAGE_SLUG.test(slug)) return 'required';
    const ops = operationTypes.map(opKey);
    const image = ops.some((o) => IMAGE_OP.test(o));
    const text = ops.some((o) => TEXT_OP.test(o));
    if (image && !text) return 'required';
    if (image && text) return 'optional';
    return 'none';
}

/** `prompt` is required by every endpoint. */
function requirePrompt(req: HiggsfieldGenParams): string {
    const prompt = typeof req.prompt === 'string' ? req.prompt.trim() : '';
    if (!prompt) throw new HiggsfieldInputError('Add a prompt to generate with Higgsfield.');
    return prompt;
}

// ── Per-vendor body builders ────────────────────────────────────────────────
// Each builder emits ONLY the fields its endpoint's OpenAPI schema declares,
// with every enum value coerced into the allowed set.

/** Nearest Soul ratio to any "W:H" (or "W/H", "WxH"); null when unparseable. */
export function snapSoulAspectRatio(ratio: string | null | undefined): string | null {
    if (!ratio) return null;
    const trimmed = ratio.trim();
    if ((SOUL_ASPECT_RATIOS as readonly string[]).includes(trimmed)) return trimmed;
    const m = trimmed.match(/^(\d+(?:\.\d+)?)\s*[:/x]\s*(\d+(?:\.\d+)?)$/i);
    if (!m) return null;
    const w = parseFloat(m[1]);
    const h = parseFloat(m[2]);
    if (!(w > 0 && h > 0)) return null;
    // Compare in log space so 2:1 and 1:2 are equally far from 1:1.
    const target = Math.log(w / h);
    let best: string = SOUL_ASPECT_RATIOS[0];
    let bestDist = Infinity;
    for (const r of SOUL_ASPECT_RATIOS) {
        const [rw, rh] = r.split(':').map(Number);
        const dist = Math.abs(Math.log(rw / rh) - target);
        if (dist < bestDist) {
            best = r;
            bestDist = dist;
        }
    }
    return best;
}

/**
 * Soul: prompt, num_images (1-4), resolution (720p|1080p), aspect_ratio.
 * No image fields — this is text-to-image. Its documented `image_reference_url`
 * only steers prompt enhancement (identity needs a trained Soul ID), so a
 * reference photo would not be used; callers get a reference-not-supported
 * error instead of a silent drop (see prepareHiggsfieldRequest).
 */
function soulInput(req: HiggsfieldGenParams): Record<string, unknown> {
    const explicit = (req.resolution || '').toLowerCase();
    const resolution = (SOUL_RESOLUTIONS as readonly string[]).includes(explicit)
        ? explicit
        : req.quality === 'ultra' ? '1080p' : '720p';
    const ratio = snapSoulAspectRatio(req.aspectRatio);
    return {
        prompt: requirePrompt(req),
        num_images: clamp(Math.round(toNumber(req.count) || 1), 1, 4),
        resolution,
        // Unparseable ratios are left out so the API default (4:3) applies.
        ...(ratio ? { aspect_ratio: ratio } : {}),
    };
}

const KLING_DURATIONS = [5, 10] as const;
/** Kling / Minimax i2v: scalar `image_url`, required (verified live). */
const I2V_REFERENCE: HiggsfieldReferenceSpec = { field: 'image_url', shape: 'scalar', max: 1, required: true };
const HAILUO_DURATIONS = [6, 10] as const;

/** cfg_scale: 0..1 in steps of 0.01 (spec `multipleOf: 0.01`). */
function cfgScale(v: unknown): number | null {
    const n = toNumber(v);
    return n == null ? null : Math.round(clamp(n, 0, 1) * 100) / 100;
}

/** Kling: prompt, duration (5|10), cfg_scale (0-1), negative_prompt [, image_url]. */
function klingInput(withImage: boolean) {
    return (req: HiggsfieldGenParams): Record<string, unknown> => {
        const cfg = cfgScale(req.cfgScale);
        const negative = typeof req.negativePrompt === 'string' ? req.negativePrompt.trim() : '';
        return {
            prompt: requirePrompt(req),
            // Scalar `image_url` only — the i2v endpoint rejects an `image_urls` array.
            ...(withImage ? { image_url: requireImages(req)[0] } : {}),
            duration: snapDuration(req.duration, KLING_DURATIONS),
            ...(cfg != null ? { cfg_scale: cfg } : {}),
            ...(negative ? { negative_prompt: negative } : {}),
        };
    };
}

/** Minimax Hailuo: prompt, duration (6|10), prompt_optimizer [, image_url]. */
function hailuoInput(withImage: boolean) {
    return (req: HiggsfieldGenParams): Record<string, unknown> => ({
        prompt: requirePrompt(req),
        // Scalar `image_url` only — the i2v endpoint rejects an `image_urls` array.
        ...(withImage ? { image_url: requireImages(req)[0] } : {}),
        duration: snapDuration(req.duration, HAILUO_DURATIONS),
        ...(typeof req.promptOptimizer === 'boolean' ? { prompt_optimizer: req.promptOptimizer } : {}),
    });
}

// ── Video-input endpoints ───────────────────────────────────────────────────
// Each contract below is copied from the model's Higgsfield doc page
// (https://docs.higgsfield.ai/docs/models/<family>/<workflow>.md, "Complete
// JSON schema" + "Usage notes", fetched 2026-10-03). Bodies send ONLY the
// documented fields; arrays with `minItems: 1` are never sent empty.

export const HIGGSFIELD_VIDEO_REQUIRED =
    'This model needs a source video (upload one or pick one from your feed).';
export const HIGGSFIELD_VIDEO_NOT_PUBLIC =
    'This model needs the source video at a public https URL (upload it first).';
export const HIGGSFIELD_VIDEO_NOT_SUPPORTED =
    "This model doesn't take a video input — pick a model that does, or remove the video.";

/** The request's video as a public https URL, or null when none was given. */
function videoUrlOf(req: HiggsfieldGenParams): string | null {
    const raw = typeof req.videoUrl === 'string' ? req.videoUrl.trim() : '';
    if (!raw) return null;
    if (!isPublicImageUrl(raw)) throw new HiggsfieldInputError(HIGGSFIELD_VIDEO_NOT_PUBLIC);
    return raw;
}

function requireVideo(req: HiggsfieldGenParams): string {
    const url = videoUrlOf(req);
    if (!url) throw new HiggsfieldInputError(HIGGSFIELD_VIDEO_REQUIRED);
    return url;
}

function enumOr(v: unknown, allowed: readonly string[]): string | null {
    if (typeof v !== 'string') return null;
    const t = v.trim();
    return allowed.find((a) => a.toLowerCase() === t.toLowerCase()) ?? null;
}

const GENJUTSU_RESOLUTIONS = ['480p', '720p', '1080p'] as const;

/**
 * Genjutsu motion transfer — `POST /higgsfield/genjutsu/motion-transfer/v1.0`.
 * Source: https://docs.higgsfield.ai/docs/models/genjutsu/motion-transfer.md
 *   required: video_url (public URI, source ≥4s, trimmed to 30s),
 *             image_urls (1–8 ordered character references)
 *   optional: prompt (≤10000 chars, default ""), resolution (720p|480p|1080p, default 720p)
 *   additionalProperties: false → nothing else is sent.
 * Output: `{ video: { url } }`, duration follows the (trimmed) source video.
 * VERIFY: documented contract — not yet exercised live with a key.
 */
export function genjutsuMotionTransferInput(req: HiggsfieldGenParams): Record<string, unknown> {
    const video_url = requireVideo(req);
    const image_urls = requireImages(req).slice(0, 8);
    const prompt = typeof req.prompt === 'string' ? req.prompt.trim().slice(0, 10000) : '';
    const resolution = enumOr(req.resolution, GENJUTSU_RESOLUTIONS);
    return {
        video_url,
        image_urls,
        ...(prompt ? { prompt } : {}),
        ...(resolution ? { resolution } : {}),
    };
}

/** Declarative contract for the other video-input endpoints. */
interface VideoBodySpec {
    video: { field: 'video_url' | 'video_urls'; mode: 'required' | 'optional' };
    images?: { field: 'image_url' | 'image_urls'; mode: 'required' | 'optional'; max: number };
    promptRequired: boolean;
    /** Generated length (generators only; edit/transfer derive it from the source). */
    durations?: { min: number; max: number } | readonly number[];
    resolutions?: readonly string[];
    aspectRatios?: readonly string[];
    /** At least one image or video reference must be sent. */
    needsAnyRef?: boolean;
    /** Combined image + video reference cap. */
    maxRefs?: number;
}

const NEED_A_REFERENCE = 'This model needs a reference image or video.';

function videoBody(spec: VideoBodySpec) {
    return (req: HiggsfieldGenParams): Record<string, unknown> => {
        const prompt = spec.promptRequired
            ? requirePrompt(req)
            : typeof req.prompt === 'string' ? req.prompt.trim() : '';
        const video = spec.video.mode === 'required' ? requireVideo(req) : videoUrlOf(req);

        let images: string[] = [];
        if (spec.images) {
            images = spec.images.mode === 'required' || rawImages(req).length ? requireImages(req) : [];
            const room = spec.maxRefs != null ? Math.max(0, spec.maxRefs - (video ? 1 : 0)) : spec.images.max;
            images = images.slice(0, Math.min(spec.images.max, room));
        }
        if (spec.needsAnyRef && !video && !images.length) throw new HiggsfieldInputError(NEED_A_REFERENCE);

        const ex = req.explicit || {};
        const duration = spec.durations ? durationIn(ex.duration ?? req.duration, spec.durations) : null;
        const resolution = spec.resolutions ? enumOr(ex.resolution ?? req.resolution, spec.resolutions) : null;
        const aspect = spec.aspectRatios ? enumOr(ex.aspectRatio ?? req.aspectRatio, spec.aspectRatios) : null;

        return {
            ...(prompt ? { prompt } : {}),
            ...(video ? { [spec.video.field]: spec.video.field === 'video_urls' ? [video] : video } : {}),
            ...(spec.images && images.length
                ? { [spec.images.field]: spec.images.field === 'image_url' ? images[0] : images }
                : {}),
            ...(duration != null ? { duration } : {}),
            ...(resolution ? { resolution } : {}),
            ...(aspect ? { aspect_ratio: aspect } : {}),
        };
    };
}

const MP4_MOV = ['mp4', 'mov'] as const;
const ANY_VIDEO = ['mp4', 'mov', 'webm'] as const;
const DOC = (page: string) => `https://docs.higgsfield.ai/docs/models/${page}.md`;

function cap(
    mode: 'required' | 'optional',
    field: 'video_url' | 'video_urls',
    page: string,
    limits: { min?: number; max?: number; combinedMax?: number; sizeMb?: number; formats?: readonly ('mp4' | 'mov' | 'webm')[]; note?: string } = {}
): VideoInputCapability {
    return {
        mode,
        field,
        shape: field === 'video_urls' ? 'array' : 'string',
        ...(limits.min != null ? { minDurationSec: limits.min } : {}),
        ...(limits.max != null ? { maxDurationSec: limits.max } : {}),
        ...(limits.combinedMax != null ? { combinedMaxSec: limits.combinedMax } : {}),
        // Our direct upload caps at 100 MB; providers that allow more are capped here.
        maxSizeMb: Math.min(limits.sizeMb ?? 100, 100),
        formats: limits.formats ?? ANY_VIDEO,
        evidence: DOC(page),
        ...(limits.note ? { note: limits.note } : {}),
    };
}

export interface HiggsfieldVideoEndpoint {
    endpoint: string;
    name: string;
    imageInput: HiggsfieldImageInput;
    mode: HiggsfieldMode;
    videoInput: VideoInputCapability;
    /** Reference-image field + shape the body is built with (null = no image field). */
    reference: HiggsfieldReferenceSpec | null;
    /** Clip lengths shown in the picker (generators only). */
    durations?: readonly number[];
    /** Documented request inputs besides the video (same spec the body is built from). */
    inputs: HiggsfieldVideoInputs;
    buildInput: (req: HiggsfieldGenParams) => Record<string, unknown>;
}

/** What an endpoint takes besides its video — shown in the pickers, enforced by buildInput. */
export interface HiggsfieldVideoInputs {
    /** Max images in the body (0 = no image field). */
    imageMax: number;
    imageMode: 'required' | 'optional' | 'none';
    promptRequired: boolean;
    resolutions?: readonly string[];
    /** Generated length range (generators only; edit/transfer follow the source). */
    durationRange?: { min: number; max: number } | readonly number[];
    /** Combined image + video reference cap. */
    maxRefs?: number;
}

/** buildInput + declared inputs from ONE spec, so the two can't drift apart. */
function fromSpec(spec: VideoBodySpec): Pick<HiggsfieldVideoEndpoint, 'buildInput' | 'inputs' | 'reference'> {
    const img = spec.images;
    return {
        buildInput: videoBody(spec),
        reference: !img
            ? null
            : img.field === 'image_url'
                ? scalarRef('image_url', img.mode === 'required')
                : arrayRef(img.max, img.mode === 'required'),
        inputs: {
            imageMax: spec.images?.max ?? 0,
            imageMode: spec.images?.mode ?? 'none',
            promptRequired: spec.promptRequired,
            ...(spec.resolutions ? { resolutions: spec.resolutions } : {}),
            ...(spec.durations ? { durationRange: spec.durations } : {}),
            ...(spec.maxRefs != null ? { maxRefs: spec.maxRefs } : {}),
        },
    };
}

/** Genjutsu bodies send `image_urls` (1–8 ordered character/object references). */
const GENJUTSU_REFERENCE = arrayRef(8, true);

const GENJUTSU_INPUTS: HiggsfieldVideoInputs = {
    imageMax: 8,
    imageMode: 'required',
    promptRequired: false,
    resolutions: GENJUTSU_RESOLUTIONS,
};

const KLING_MOTION = (page: string): Omit<HiggsfieldVideoEndpoint, 'endpoint' | 'name'> => ({
    imageInput: 'required',
    mode: 'video-to-video',
    videoInput: cap('required', 'video_url', page, {
        min: 3, max: 30, sizeMb: 100, formats: MP4_MOV,
        note: 'Motion-reference video 3–30s; needs a character image (≤10 MB). Output length follows the video.',
    }),
    ...fromSpec({
        video: { field: 'video_url', mode: 'required' },
        images: { field: 'image_url', mode: 'required', max: 1 },
        promptRequired: false,
    }),
});

const SEEDANCE_25_IMAGES = { field: 'image_urls', mode: 'optional', max: 30 } as const;
const SEEDANCE_RES = ['480p', '720p', '1080p'] as const;
const WIDE_RATIOS = ['16:9', '4:3', '1:1', '3:4', '9:16', '21:9'] as const;

/**
 * Every Higgsfield endpoint whose documented schema takes a video, keyed by
 * path. Not listed (documented video input, but not wired):
 *  - /higgsfield/genjutsu/restyle/v1.0 — also requires `preset_id` from
 *    `GET /models/higgsfield/genjutsu/restyle/v1.0/presets` (no preset UI yet).
 */
export const HIGGSFIELD_VIDEO_ENDPOINTS: readonly HiggsfieldVideoEndpoint[] = [
    {
        endpoint: '/higgsfield/genjutsu/motion-transfer/v1.0',
        name: 'Genjutsu · Motion Transfer',
        imageInput: 'required',
        mode: 'video-to-video',
        videoInput: cap('required', 'video_url', 'genjutsu/motion-transfer', {
            min: 4, max: 30,
            note: 'Source video 4–30s (longer is trimmed to 30s) + 1–8 character images. Output length follows the video.',
        }),
        inputs: GENJUTSU_INPUTS,
        reference: GENJUTSU_REFERENCE,
        buildInput: genjutsuMotionTransferInput,
    },
    {
        endpoint: '/higgsfield/genjutsu/object-swap/v1.0',
        name: 'Genjutsu · Object Swap',
        imageInput: 'required',
        mode: 'video-to-video',
        videoInput: cap('required', 'video_url', 'genjutsu/object-swap', {
            min: 4, max: 30,
            note: 'Source video 4–30s, at least 409,600 pixels per frame (e.g. 640×640) + 1–8 object images.',
        }),
        // Same documented schema as motion transfer.
        inputs: GENJUTSU_INPUTS,
        reference: GENJUTSU_REFERENCE,
        buildInput: genjutsuMotionTransferInput,
    },
    { endpoint: '/kling-video/motion-control/std', name: 'Kling 2.6 Motion Control · Standard', ...KLING_MOTION('kling-2-6-motion-control/std') },
    { endpoint: '/kling-video/motion-control/pro', name: 'Kling 2.6 Motion Control · Pro', ...KLING_MOTION('kling-2-6-motion-control/pro') },
    { endpoint: '/kling-video/v3/motion-control/std', name: 'Kling 3 Motion Control · Standard', ...KLING_MOTION('kling-3-motion-control/std') },
    { endpoint: '/kling-video/v3/motion-control/pro', name: 'Kling 3 Motion Control · Pro', ...KLING_MOTION('kling-3-motion-control/pro') },
    {
        endpoint: '/kling-video/o3/video-edit',
        name: 'Kling O3 · Video Edit',
        imageInput: 'optional',
        mode: 'video-to-video',
        videoInput: cap('required', 'video_urls', 'kling-o3/video-edit', { min: 3, max: 15.5, sizeMb: 200 }),
        ...fromSpec({ video: { field: 'video_urls', mode: 'required' }, images: { field: 'image_urls', mode: 'optional', max: 4 }, promptRequired: true }),
    },
    {
        endpoint: '/kling-video/omni/video-edit',
        name: 'Kling Omni · Video Edit',
        imageInput: 'optional',
        mode: 'video-to-video',
        videoInput: cap('required', 'video_urls', 'kling-omni/video-edit', { min: 3, max: 10, sizeMb: 200 }),
        ...fromSpec({ video: { field: 'video_urls', mode: 'required' }, images: { field: 'image_urls', mode: 'optional', max: 4 }, promptRequired: true }),
    },
    {
        endpoint: '/kling-video/o3/video-reference',
        name: 'Kling O3 · Video Reference',
        imageInput: 'optional',
        mode: 'video-to-video',
        durations: [3, 5, 10],
        videoInput: cap('required', 'video_urls', 'kling-o3/video-reference'),
        ...fromSpec({
            video: { field: 'video_urls', mode: 'required' }, images: { field: 'image_urls', mode: 'optional', max: 4 },
            promptRequired: true, durations: { min: 3, max: 10 }, aspectRatios: ['16:9', '9:16', '1:1'],
        }),
    },
    {
        endpoint: '/kling-video/omni/video-reference',
        name: 'Kling Omni · Video Reference',
        imageInput: 'optional',
        mode: 'video-to-video',
        durations: [3, 5, 10],
        videoInput: cap('required', 'video_urls', 'kling-omni/video-reference'),
        ...fromSpec({
            video: { field: 'video_urls', mode: 'required' }, images: { field: 'image_urls', mode: 'optional', max: 4 },
            promptRequired: true, durations: { min: 3, max: 10 }, aspectRatios: ['16:9', '9:16', '1:1'],
        }),
    },
    {
        endpoint: '/bytedance/seedance-2.5/video-edit',
        name: 'Seedance 2.5 · Video Edit',
        imageInput: 'optional',
        mode: 'video-to-video',
        videoInput: cap('required', 'video_url', 'seedance-2-5/video-edit', { max: 30, note: 'Output length follows the source (normalized to ≥4s, ≤30s).' }),
        ...fromSpec({ video: { field: 'video_url', mode: 'required' }, images: SEEDANCE_25_IMAGES, promptRequired: true, resolutions: SEEDANCE_RES }),
    },
    {
        endpoint: '/bytedance/seedance-2.5/video-extend',
        name: 'Seedance 2.5 · Video Extend',
        imageInput: 'optional',
        mode: 'video-to-video',
        durations: [5, 10, 15],
        videoInput: cap('required', 'video_url', 'seedance-2-5/video-extend', { max: 30 }),
        ...fromSpec({
            video: { field: 'video_url', mode: 'required' }, images: SEEDANCE_25_IMAGES, promptRequired: true,
            durations: { min: 4, max: 30 }, resolutions: SEEDANCE_RES,
        }),
    },
    {
        endpoint: '/bytedance/seedance-2.5/reference-to-video',
        name: 'Seedance 2.5 · Reference to Video',
        imageInput: 'optional',
        mode: 'text-to-video',
        durations: [5, 10, 15],
        videoInput: cap('optional', 'video_urls', 'seedance-2-5/reference-to-video', { max: 30 }),
        ...fromSpec({
            video: { field: 'video_urls', mode: 'optional' }, images: SEEDANCE_25_IMAGES, promptRequired: false,
            needsAnyRef: true, durations: { min: 4, max: 30 }, resolutions: SEEDANCE_RES, aspectRatios: WIDE_RATIOS,
        }),
    },
    {
        endpoint: '/bytedance/seedance-2.0/reference-to-video',
        name: 'Seedance 2.0 · Reference to Video',
        imageInput: 'optional',
        mode: 'text-to-video',
        durations: [5, 10, 15],
        videoInput: cap('optional', 'video_urls', 'seedance-2/reference-to-video', { max: 15 }),
        ...fromSpec({
            video: { field: 'video_urls', mode: 'optional' }, images: { field: 'image_urls', mode: 'optional', max: 9 },
            promptRequired: false, needsAnyRef: true, durations: { min: 4, max: 15 },
            resolutions: [...SEEDANCE_RES, '4k'], aspectRatios: WIDE_RATIOS,
        }),
    },
    {
        endpoint: '/wan/v2.6/reference-to-video',
        name: 'Wan 2.6 · Reference to Video',
        imageInput: 'none',
        mode: 'video-to-video',
        durations: [5, 10],
        videoInput: cap('required', 'video_urls', 'wan-2-6/reference-to-video'),
        ...fromSpec({
            video: { field: 'video_urls', mode: 'required' }, promptRequired: true, durations: [5, 10],
            resolutions: ['720p', '1080p'], aspectRatios: ['16:9', '9:16', '1:1', '4:3', '3:4'],
        }),
    },
    {
        endpoint: '/wan/v2.7/reference-to-video',
        name: 'Wan 2.7 · Reference to Video',
        imageInput: 'optional',
        mode: 'text-to-video',
        durations: [2, 5, 10],
        videoInput: cap('optional', 'video_urls', 'wan-2-7/reference-to-video'),
        ...fromSpec({
            video: { field: 'video_urls', mode: 'optional' }, images: { field: 'image_urls', mode: 'optional', max: 5 },
            promptRequired: true, needsAnyRef: true, maxRefs: 5, durations: { min: 2, max: 10 },
            resolutions: ['720p', '1080p'], aspectRatios: ['16:9', '9:16'],
        }),
    },
    ...(['alibaba/wan-3.0', 'alibaba/wan-3.0-prime'] as const).map((slug): HiggsfieldVideoEndpoint => ({
        endpoint: `/${slug}/reference-to-video`,
        name: `${slug.endsWith('prime') ? 'Wan 3.0 Prime' : 'Wan 3.0'} · Reference to Video`,
        imageInput: 'optional',
        mode: 'text-to-video',
        durations: [5, 10, 15],
        videoInput: cap('optional', 'video_urls', `${slug.endsWith('prime') ? 'wan-3-prime' : 'wan-3'}/reference-to-video`, {
            // Docs say clips 1–30s (total ≤30s), but the live API answers
            // "A reference audio or video file exceeds 15 seconds" for a 26.5s
            // clip (requests 82758e20…, 41738d59…, 2026-10-04) and "the combined
            // duration of the reference video and the requested output exceeds
            // this model's limit" for 15s + 27s, while 15s + 15s succeeded.
            // VERIFY: the exact combined bound (30 ≤ cap < 42; 30 assumed, = the documented total).
            min: 1, max: 15, combinedMax: 30,
            note: 'Reference clip ≤15s; reference + generated length must fit in 30s.',
        }),
        ...fromSpec({
            video: { field: 'video_urls', mode: 'optional' }, images: { field: 'image_urls', mode: 'optional', max: 10 },
            promptRequired: true, durations: { min: 2, max: 30 }, resolutions: SEEDANCE_RES,
            aspectRatios: ['16:9', '4:3', '1:1', '3:4', '9:16', 'adaptive'],
        }),
    })),
    {
        endpoint: '/minimax/h3/reference-to-video',
        name: 'MiniMax H3 · Reference to Video',
        imageInput: 'optional',
        mode: 'text-to-video',
        durations: [5, 10, 15],
        videoInput: cap('optional', 'video_urls', 'minimax-h3/reference-to-video', { max: 15 }),
        ...fromSpec({
            video: { field: 'video_urls', mode: 'optional' }, images: { field: 'image_urls', mode: 'optional', max: 9 },
            promptRequired: true, needsAnyRef: true, durations: { min: 5, max: 15 },
            aspectRatios: ['auto', 'adaptive', '21:9', '16:9', '4:3', '1:1', '3:4', '9:16'],
        }),
    },
    {
        endpoint: '/higgsfield/cinema-studio/4.0',
        name: 'Cinema Studio 4.0',
        imageInput: 'optional',
        mode: 'text-to-video',
        durations: [5, 10, 15],
        videoInput: cap('optional', 'video_urls', 'cinema-studio-4/generate', { max: 30 }),
        ...fromSpec({
            video: { field: 'video_urls', mode: 'optional' }, images: { field: 'image_urls', mode: 'optional', max: 30 },
            promptRequired: true, durations: { min: 4, max: 30 }, resolutions: ['480p', '720p'], aspectRatios: WIDE_RATIOS,
        }),
    },
];

const VIDEO_BY_ENDPOINT = new Map(HIGGSFIELD_VIDEO_ENDPOINTS.map((v) => [v.endpoint, v]));

/** The documented video-input contract for an endpoint path, if any. */
export function higgsfieldVideoEndpoint(endpoint: string): HiggsfieldVideoEndpoint | null {
    return VIDEO_BY_ENDPOINT.get(endpoint) ?? null;
}

// ── The catalog ─────────────────────────────────────────────────────────────
// VERIFY: every `creditCost` / `apiCostUsd` below is an estimate. Higgsfield
// does not publish per-endpoint API prices in the spec — set them from the
// price sheet in your Higgsfield console.

/** flypic id of Higgsfield Genjutsu motion transfer (Motion Transfer page + MCP). */
export const GENJUTSU_MOTION_TRANSFER_ID = 'higgsfield/genjutsu-motion-transfer';

export const HIGGSFIELD_MODELS: readonly HiggsfieldModel[] = [
    {
        id: 'higgsfield/soul',
        endpoint: '/higgsfield-ai/soul/standard',
        type: 'image',
        mode: 'text-to-image',
        imageInput: 'none',
        reference: null,
        name: 'Higgsfield Soul',
        group: 'Higgsfield Soul',
        family: 'soul-standard',
        description: 'Higgsfield Soul — photoreal, fashion-grade images at 720p or 1080p. Text-to-image only: reference photos are not used (pick a reference-capable model such as Qwen Image 3 Edit or Marketing Studio).',
        creditCost: 4,
        apiCostUsd: 0.09, // VERIFY: estimate per image
        buildInput: soulInput,
    },
    {
        id: 'higgsfield/kling-2.5-turbo-pro-t2v',
        endpoint: '/kling-video/v2.5-turbo/pro/text-to-video',
        type: 'video',
        mode: 'text-to-video',
        imageInput: 'none',
        reference: null,
        name: 'Kling 2.5 Turbo Pro · Text to Video',
        group: 'Kling 2.5 Turbo',
        family: 'kling-2.5-turbo-pro',
        description: 'Kling 2.5 Turbo Pro via Higgsfield — text-to-video, 5 or 10 seconds.',
        durations: KLING_DURATIONS,
        creditCost: 35,
        apiCostUsd: 0.35, // VERIFY: estimate per 5s clip
        buildInput: klingInput(false),
    },
    {
        id: 'higgsfield/kling-2.5-turbo-pro-i2v',
        endpoint: '/kling-video/v2.5-turbo/pro/image-to-video',
        type: 'video',
        mode: 'image-to-video',
        imageInput: 'required',
        reference: I2V_REFERENCE,
        name: 'Kling 2.5 Turbo Pro · Image to Video',
        group: 'Kling 2.5 Turbo',
        family: 'kling-2.5-turbo-pro',
        description: 'Kling 2.5 Turbo Pro via Higgsfield — animates a start image, 5 or 10 seconds.',
        durations: KLING_DURATIONS,
        creditCost: 35,
        apiCostUsd: 0.35, // VERIFY: estimate per 5s clip
        buildInput: klingInput(true),
    },
    {
        id: 'higgsfield/kling-2.5-turbo-standard-i2v',
        endpoint: '/kling-video/v2.5-turbo/standard/image-to-video',
        type: 'video',
        mode: 'image-to-video',
        imageInput: 'required',
        reference: I2V_REFERENCE,
        name: 'Kling 2.5 Turbo Standard · Image to Video',
        group: 'Kling 2.5 Turbo',
        family: 'kling-2.5-turbo-standard',
        description: 'Kling 2.5 Turbo Standard via Higgsfield — animates a start image, 5 or 10 seconds. Needs a start image.',
        durations: KLING_DURATIONS,
        creditCost: 21,
        apiCostUsd: 0.21, // VERIFY: estimate per 5s clip
        buildInput: klingInput(true),
    },
    {
        id: 'higgsfield/hailuo-2.3-standard-t2v',
        endpoint: '/minimax/hailuo-2.3/standard/text-to-video',
        type: 'video',
        mode: 'text-to-video',
        imageInput: 'none',
        reference: null,
        name: 'Minimax Hailuo 2.3 · Text to Video',
        group: 'Minimax Hailuo 2.3',
        family: 'hailuo-2.3-standard',
        description: 'Minimax Hailuo 2.3 Standard via Higgsfield — text-to-video, 6 or 10 seconds.',
        durations: HAILUO_DURATIONS,
        creditCost: 28,
        apiCostUsd: 0.28, // VERIFY: estimate per 6s clip
        buildInput: hailuoInput(false),
    },
    {
        id: 'higgsfield/hailuo-2.3-standard-i2v',
        endpoint: '/minimax/hailuo-2.3/standard/image-to-video',
        type: 'video',
        mode: 'image-to-video',
        imageInput: 'required',
        reference: I2V_REFERENCE,
        name: 'Minimax Hailuo 2.3 · Image to Video',
        group: 'Minimax Hailuo 2.3',
        family: 'hailuo-2.3-standard',
        description: 'Minimax Hailuo 2.3 Standard via Higgsfield — animates a start image, 6 or 10 seconds.',
        durations: HAILUO_DURATIONS,
        creditCost: 28,
        apiCostUsd: 0.28, // VERIFY: estimate per 6s clip
        buildInput: hailuoInput(true),
    },
];

/**
 * Static models documented on their own Higgsfield model page but absent
 * from the public openapi.json (so HIGGSFIELD_MODELS keeps matching the spec).
 * Contracts: HIGGSFIELD_VIDEO_ENDPOINTS; checked by
 * scripts/higgsfield-video-spec-check.mts against the live doc schemas.
 */
export const HIGGSFIELD_DOC_MODELS: readonly HiggsfieldModel[] = [
    {
        id: GENJUTSU_MOTION_TRANSFER_ID,
        endpoint: '/higgsfield/genjutsu/motion-transfer/v1.0',
        type: 'video',
        mode: 'video-to-video',
        imageInput: 'required',
        videoInput: higgsfieldVideoEndpoint('/higgsfield/genjutsu/motion-transfer/v1.0')!.videoInput,
        reference: GENJUTSU_REFERENCE,
        name: 'Higgsfield Genjutsu · Motion Transfer',
        group: 'Higgsfield Genjutsu',
        family: 'genjutsu-motion-transfer',
        description: 'Higgsfield Genjutsu — keeps a source video\'s motion and re-performs it with your character (1–8 reference images). Source 4–30s.',
        creditCost: 0,
        // Higgsfield list price: $0.318/s at 480p, $0.681/s at 720p (per input second).
        apiCostUsd: 0.681 * 5,
        buildInput: genjutsuMotionTransferInput,
    },
];

// ── Path-only + discovered models ───────────────────────────────────────────
// Any further model path can be appended here as one line — it gets the
// generic minimal body. Give it a full HIGGSFIELD_MODELS entry instead when it
// needs precise params.
export const HIGGSFIELD_EXTRA_MODEL_PATHS: readonly string[] = [
    // '/vendor/model/variant/text-to-video',
];

/** Prefix of a model id that carries its endpoint path (discovered models). */
export const HIGGSFIELD_PATH_ID_PREFIX = 'higgsfield/path:';

/** Model paths are plain slug segments — nothing that could change the host. */
const SAFE_PATH = /^(\/[a-z0-9][a-z0-9._-]*){2,8}$/i;

export function isSafeHiggsfieldPath(path: string | null | undefined): path is string {
    return !!path && SAFE_PATH.test(path) && !path.includes('..');
}

/** `alibaba/qwen-image-3/edit` → `/alibaba/qwen-image-3/edit` (no query, no trailing slash). */
export function normalizeHiggsfieldPath(slug: string): string {
    const p = slug.trim().split('?')[0].replace(/\/+$/, '');
    return p.startsWith('/') ? p : `/${p}`;
}

function titleCase(slug: string): string {
    return slug
        .split(/[-_]/)
        .filter(Boolean)
        .map((w) => (/^v?\d/.test(w) ? w : w[0].toUpperCase() + w.slice(1)))
        .join(' ');
}

/**
 * Generic body for every discovered model — kept minimal so the 80-odd
 * varied schemas don't 422 on a guessed field:
 *  - `prompt` always;
 *  - the references in the ONE field + shape the endpoint reads (`reference`
 *    spec: scalar `image_url`, or `image_urls` capped at its max) when the
 *    model takes them (required → error without one; optional → only when
 *    given; no spec → never, even if references were passed);
 *  - `duration` / `aspect_ratio` / `resolution` only when the user set them
 *    explicitly (`req.explicit`), never from defaults.
 *
 * Accepts the legacy `imageInput` alone (spec derived as for an image model).
 */
export function genericHiggsfieldInput(
    imageInput: HiggsfieldImageInput,
    reference: HiggsfieldReferenceSpec | null = imageInput === 'none' ? null : arrayRef(4, imageInput === 'required')
) {
    return (req: HiggsfieldGenParams): Record<string, unknown> => {
        const prompt = requirePrompt(req);
        const image =
            reference && (imageInput === 'required' || (imageInput === 'optional' && rawImages(req).length))
                ? higgsfieldReferenceFields(reference, requireImages(req))
                : {};
        const ex = req.explicit || {};
        const duration = toNumber(ex.duration);
        const ratio = typeof ex.aspectRatio === 'string' ? ex.aspectRatio.trim() : '';
        const resolution = typeof ex.resolution === 'string' ? ex.resolution.trim() : '';
        return {
            prompt,
            ...image,
            ...(duration != null && duration > 0 ? { duration: Math.round(duration) } : {}),
            ...(ratio ? { aspect_ratio: ratio } : {}),
            ...(resolution ? { resolution } : {}),
        };
    };
}

/** Metadata for a model path, as listed by `GET /models`. */
export interface HiggsfieldPathMeta {
    name?: string | null;
    description?: string | null;
    /** `output_type` ("image" | "video"); legacy callers pass `type`. */
    type?: string | null;
    operationTypes?: readonly string[] | null;
}

/**
 * Build a catalog entry from a model path. Output type comes from
 * `output_type` when known, else from the path; image-input from the slug +
 * operation_type (higgsfieldImageInput). Returns null for an unsafe path.
 */
export function higgsfieldModelFromPath(endpoint: string, meta: HiggsfieldPathMeta = {}): HiggsfieldModel | null {
    if (!isSafeHiggsfieldPath(endpoint)) return null;
    const segments = endpoint.split('/').filter(Boolean);
    const ops = (meta.operationTypes || []).filter((o): o is string => typeof o === 'string');
    const declared = (meta.type || '').toLowerCase();
    const type: HiggsfieldModelType =
        declared === 'video' || declared === 'image'
            ? declared
            : /video/i.test(endpoint) || ops.some((o) => /video/i.test(o)) ? 'video' : 'image';
    const reference = higgsfieldReferenceSpec(endpoint, higgsfieldImageInput(endpoint, ops), type);
    const imageInput = imageInputFromSpec(reference);
    const mode: HiggsfieldMode =
        type === 'video'
            ? imageInput === 'required' ? 'image-to-video' : 'text-to-video'
            : imageInput === 'required' ? 'image-to-image' : 'text-to-image';
    const last = segments[segments.length - 1].toLowerCase();
    // `.../text-to-video` + `.../image-to-video` (or `.../edit`) are siblings.
    const variantSegment = /(text|image)-to-(video|image)|^edit$/.test(last);
    const familySegments = variantSegment ? segments.slice(0, -1) : segments;
    const suffix = mode === 'image-to-video' ? ' · Image to Video'
        : mode === 'text-to-video' ? ' · Text to Video'
        : mode === 'image-to-image' ? ' · Edit'
        : '';
    const name = meta.name?.trim() || `${familySegments.map(titleCase).join(' ')}${suffix}`;
    const video = higgsfieldVideoEndpoint(endpoint);
    if (video) {
        return {
            id: `${HIGGSFIELD_PATH_ID_PREFIX}${endpoint}`,
            endpoint,
            type: 'video',
            mode: video.mode,
            imageInput: video.imageInput,
            videoInput: video.videoInput,
            reference: video.reference,
            ...(ops.length ? { operationTypes: ops } : {}),
            name: meta.name?.trim() || video.name,
            group: titleCase(segments[0]),
            family: endpoint,
            description: meta.description?.trim() || `${video.name} via Higgsfield.`,
            ...(video.durations ? { durations: video.durations } : {}),
            creditCost: 0,
            apiCostUsd: 0,
            buildInput: video.buildInput,
        };
    }
    return {
        id: `${HIGGSFIELD_PATH_ID_PREFIX}${endpoint}`,
        endpoint,
        type,
        mode,
        imageInput,
        reference,
        ...(ops.length ? { operationTypes: ops } : {}),
        name,
        group: titleCase(segments[0]),
        family: familySegments.join('/'),
        description: meta.description?.trim() || `${name} via Higgsfield.`,
        // Display-only default for the picker; never sent unless explicit.
        ...(type === 'video' ? { durations: [5, 10] as const } : {}),
        creditCost: 0,
        apiCostUsd: 0, // VERIFY: `base_credits` is Higgsfield credits, not USD
        buildInput: genericHiggsfieldInput(imageInput, reference),
    };
}

/** Static catalog: full entries + the one-line path extras. */
export const HIGGSFIELD_STATIC_MODELS: readonly HiggsfieldModel[] = [
    ...HIGGSFIELD_MODELS,
    ...HIGGSFIELD_DOC_MODELS,
    ...HIGGSFIELD_EXTRA_MODEL_PATHS
        .filter((p) => ![...HIGGSFIELD_MODELS, ...HIGGSFIELD_DOC_MODELS].some((m) => m.endpoint === p))
        .map((p) => higgsfieldModelFromPath(p))
        .filter((m): m is HiggsfieldModel => !!m),
];

const BY_ID = new Map(HIGGSFIELD_STATIC_MODELS.map((m) => [m.id, m]));
const BY_ENDPOINT = new Map(HIGGSFIELD_STATIC_MODELS.map((m) => [m.endpoint, m]));

/**
 * Discovered models by endpoint, filled by `GET /models` (listHiggsfieldModels).
 * Lets the runtime use the listed output_type / operation_type for a
 * `higgsfield/path:` id instead of guessing from the path.
 */
const DISCOVERED = new Map<string, HiggsfieldModel>();

export function registerHiggsfieldModels(models: readonly HiggsfieldModel[]): void {
    for (const m of models) {
        if (!BY_ENDPOINT.has(m.endpoint)) DISCOVERED.set(m.endpoint, m);
    }
}

/** True once a discovered model for this endpoint has been registered. */
export function isHiggsfieldModelRegistered(modelId: string): boolean {
    if (BY_ID.has(modelId)) return true;
    return modelId.startsWith(HIGGSFIELD_PATH_ID_PREFIX)
        && DISCOVERED.has(modelId.slice(HIGGSFIELD_PATH_ID_PREFIX.length));
}

/** The static (or registered discovered) model behind an endpoint path. */
export function getHiggsfieldModelByEndpoint(endpoint: string): HiggsfieldModel | null {
    return BY_ENDPOINT.get(endpoint) || DISCOVERED.get(endpoint) || null;
}

export function isHiggsfieldModel(modelId: string | null | undefined): boolean {
    return !!getHiggsfieldModel(modelId);
}

/**
 * Static models by id; discovered models (`higgsfield/path:<endpoint>`) come
 * from the registry, or are rebuilt from the path when not registered yet.
 */
export function getHiggsfieldModel(modelId: string | null | undefined): HiggsfieldModel | null {
    if (!modelId) return null;
    const known = BY_ID.get(modelId);
    if (known) return known;
    if (modelId.startsWith(HIGGSFIELD_PATH_ID_PREFIX)) {
        const endpoint = modelId.slice(HIGGSFIELD_PATH_ID_PREFIX.length);
        return getHiggsfieldModelByEndpoint(endpoint) || higgsfieldModelFromPath(endpoint);
    }
    return null;
}

/**
 * The model to actually call. A video model that strictly needs (or never
 * takes) an image switches to its text/image sibling in the same family when
 * the presence of a start image says the user meant the other variant.
 * Image models never switch — an edit model without an image is an error.
 */
export function resolveHiggsfieldVariant(modelId: string, hasImage: boolean): HiggsfieldModel | null {
    const model = getHiggsfieldModel(modelId);
    // Video-input models have no text/image siblings to switch to.
    if (!model || model.type !== 'video' || model.imageInput === 'optional' || model.videoInput) return model;
    const wanted: HiggsfieldMode = hasImage ? 'image-to-video' : 'text-to-video';
    if (model.mode === wanted) return model;
    const pool = [...HIGGSFIELD_STATIC_MODELS, ...DISCOVERED.values()];
    return pool.find((m) => m.family === model.family && m.mode === wanted) || model;
}

/** Default clip length of a video model (first allowed duration). */
export function higgsfieldDefaultDuration(model: HiggsfieldModel): number {
    return model.durations?.[0] ?? 5;
}

/**
 * The length contract of a Higgsfield video model (see video-duration.ts):
 *  - documented video endpoints with a generated length → their range/set
 *    (`durations` are the picker presets);
 *  - video endpoints without one (edit, motion control, Genjutsu) → follows the source;
 *  - Kling / Hailuo and discovered generators → their fixed set.
 */
export function higgsfieldDurationSpec(model: HiggsfieldModel): DurationSpec | null {
    if (model.type !== 'video') return null;
    const ep = higgsfieldVideoEndpoint(model.endpoint);
    if (ep) {
        const r = ep.inputs.durationRange;
        if (!r) return { kind: 'source', min: ep.videoInput.minDurationSec, max: ep.videoInput.maxDurationSec };
        if (Array.isArray(r)) return setSpec(r as readonly number[], higgsfieldDefaultDuration(model));
        return rangeSpec(r as { min: number; max: number }, model.durations ?? [], higgsfieldDefaultDuration(model));
    }
    if (model.videoInput && !model.durations) {
        return { kind: 'source', min: model.videoInput.minDurationSec, max: model.videoInput.maxDurationSec };
    }
    return setSpec(model.durations ?? [5, 10], higgsfieldDefaultDuration(model));
}

/** AiModel row data for a catalog model (seed + lazy registration + pickers). */
export function higgsfieldAiModelData(m: HiggsfieldModel) {
    const video = m.type === 'video';
    const defaultDuration = higgsfieldDefaultDuration(m);
    return {
        modelId: m.id,
        name: m.name,
        description: m.description,
        type: m.type as string,
        provider: 'higgsfield',
        creditCost: m.creditCost,
        apiCostPerImage: video ? null : m.apiCostUsd,
        tier: 'premium',
        isDefault: false,
        isActive: true,
        ...(video
            ? {
                pricing: { usd_per_second: m.apiCostUsd / defaultDuration },
                inputSchema: {
                    // One length contract for pickers + routes (video-duration.ts); video-driven
                    // models get `{ mode: 'source' }` — their length follows the source video.
                    duration: durationSchemaOf(higgsfieldDurationSpec(m) ?? setSpec([defaultDuration]), {
                        combinedMaxSec: m.videoInput?.combinedMaxSec,
                    }),
                    ...(m.imageInput !== 'none' ? { start_image: { type: 'image', required: m.imageInput === 'required' } } : {}),
                    ...(m.videoInput ? { video: { type: 'video', ...m.videoInput } } : {}),
                },
            }
            : {
                inputSchema: {
                    // Soul's ratio enum; discovered image models get no guessed enum.
                    ...(m.endpoint === '/higgsfield-ai/soul/standard'
                        ? { aspect_ratio: { type: 'enum', values: [...SOUL_ASPECT_RATIOS], default: '4:3' } }
                        : {}),
                    ...(m.imageInput !== 'none' ? { image: { type: 'image', required: m.imageInput === 'required' } } : {}),
                },
            }),
    };
}

export function higgsfieldAiModelSeeds() {
    return HIGGSFIELD_STATIC_MODELS.map(higgsfieldAiModelData);
}

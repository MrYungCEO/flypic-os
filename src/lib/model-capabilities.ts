/**
 * Per-model reference-image capability — can this model actually USE a
 * reference photo, and how many?
 *
 * Client-safe (no prisma / secrets): /api/models, the MCP tools and the
 * generation core all read it, so a picker, an agent and the server agree.
 *
 *  - Higgsfield: from the catalog's documented per-endpoint `reference` spec.
 *  - OpenRouter image models (Gemini "Nano Banana", GPT Image, Seedream,
 *    FLUX.2, ...): references go as `image_url` parts of the chat message.
 *  - Replicate-routed models: from the Replicate input schema each builder
 *    targets (`image_input[]`, `input_image`, `image_prompt`, `image`).
 *  - Atlas Cloud: flat `images[]`.
 */
import { getHiggsfieldModel, higgsfieldReferenceCapability } from './higgsfield-catalog';

export type ReferenceShape = 'scalar' | 'array' | 'chat-image-parts';

export interface ReferenceCapability {
    /** The model conditions on supplied reference images. */
    acceptsReference: boolean;
    /** Alias of acceptsReference (image-to-image / edit capable). */
    imageToImage: boolean;
    /** Most references forwarded; extras are dropped in order. 0 = none. */
    maxReferences: number;
    /** The model fails without a reference (edit / image-to-video). */
    referenceRequired: boolean;
    /** Provider body field the references are sent in. */
    referenceField: string | null;
    referenceShape: ReferenceShape | null;
}

const NONE: ReferenceCapability = {
    acceptsReference: false,
    imageToImage: false,
    maxReferences: 0,
    referenceRequired: false,
    referenceField: null,
    referenceShape: null,
};

const cap = (max: number, field: string, shape: ReferenceShape, required = false): ReferenceCapability => ({
    acceptsReference: true,
    imageToImage: true,
    maxReferences: max,
    referenceRequired: required,
    referenceField: field,
    referenceShape: shape,
});

/**
 * Known non-Higgsfield image models, first match wins. Text-only entries
 * map to NONE so a reference is never silently ignored on them.
 */
const RULES: Array<[RegExp, ReferenceCapability]> = [
    // Google Gemini image ("Nano Banana") — multi-image input.
    [/gemini-3(\.\d)?-(pro|flash)-image|nano-?banana-?(pro|2)/i, cap(14, 'image_url', 'chat-image-parts')],
    [/gemini-2\.5-flash-image|nano-?banana/i, cap(3, 'image_url', 'chat-image-parts')],
    // OpenAI GPT Image (gpt-image-1, gpt-5-image, -mini).
    [/gpt-image|gpt-5-image/i, cap(16, 'image_url', 'chat-image-parts')],
    // ByteDance Seedream 4.x — up to 10 references.
    [/seedream/i, cap(10, 'image_url', 'chat-image-parts')],
    // FLUX.2 — multi-reference.
    [/flux\.?2/i, cap(8, 'image_url', 'chat-image-parts')],
    // FLUX Kontext / Fill / Redux — one input image.
    [/flux-(kontext|fill|redux)/i, cap(1, 'input_image', 'scalar', true)],
    // FLUX 1.x Pro / Ultra — `image_prompt` (one image).
    [/flux-(1\.1-|1-)?pro/i, cap(1, 'image_prompt', 'scalar')],
    // Stable Diffusion 3.5 img2img — `image`.
    [/stable-diffusion-3\.5|sd-3\.5/i, cap(1, 'image', 'scalar')],
    // Atlas Cloud WAN image edit — flat `images[]`.
    [/wan-2\.\d-image|wan-image/i, cap(4, 'images', 'array')],
    // Text-to-image only.
    [/flux-(1-)?(schnell|dev)|ideogram|recraft|sdxl|kolors|playground|realistic-vision/i, NONE],
];

/**
 * Reference capability for any model id. `provider` (AiModel.provider)
 * breaks ties for unknown ids: every OpenRouter image-output model takes
 * image input, while an unknown Replicate/other model is assumed text-only.
 */
export function getReferenceCapability(modelId: string | null | undefined, provider?: string | null): ReferenceCapability {
    if (!modelId) return NONE;
    const hf = getHiggsfieldModel(modelId);
    if (hf) return higgsfieldReferenceCapability(hf);
    for (const [re, c] of RULES) if (re.test(modelId)) return c;
    if (!provider || provider === 'openrouter') return cap(4, 'image_url', 'chat-image-parts');
    return NONE;
}

/** The capability fields to spread onto a model row (API / MCP output). */
export function referenceCapabilityFields(modelId: string, provider?: string | null) {
    const c = getReferenceCapability(modelId, provider);
    return {
        acceptsReference: c.acceptsReference,
        imageToImage: c.imageToImage,
        maxReferences: c.maxReferences,
        referenceRequired: c.referenceRequired,
    };
}

/** Machine-readable code for "references given to a text-only model". */
export const REFERENCE_NOT_SUPPORTED_CODE = 'reference_not_supported';

export function referenceNotSupportedMessage(modelId: string, capable: readonly string[] = []): string {
    const list = capable.length ? ` Reference-capable models: ${capable.slice(0, 12).join(', ')}.` : '';
    return `Model "${modelId}" is text-only and ignores reference images, so they would not be used. Pick a reference-capable model (acceptsReference: true in list_models / GET /api/models) or remove referenceImages.${list}`;
}

/**
 * Ordered, deduped reference images from every flypic param shape:
 * `[image, ...images, ...referenceImages]`. Previously `images || referenceImages`
 * dropped `referenceImages` whenever `images` was set (even `[]`) and the
 * edit path dropped everything after the source image.
 */
export function collectReferenceImages(params: {
    image?: string | null;
    images?: (string | null | undefined)[] | null;
    referenceImages?: (string | null | undefined)[] | null;
}): string[] {
    const all = [params.image, ...(params.images ?? []), ...(params.referenceImages ?? [])]
        .map((u) => (typeof u === 'string' ? u.trim() : ''))
        .filter(Boolean);
    return [...new Set(all)];
}

/** Suggested reference-capable models for hints when no live list is at hand. */
export const SUGGESTED_REFERENCE_MODELS: readonly string[] = [
    'higgsfield/path:/alibaba/qwen-image-3/edit',
    'higgsfield/path:/marketing-studio/image',
    'google/gemini-2.5-flash-image',
    'google/gemini-3-pro-image-preview',
    'openai/gpt-5-image',
];

export interface ReferenceCapableModel {
    modelId: string;
    name?: string;
    maxReferences: number;
}

/** Structured "this model can't use your references" answer for API/MCP callers. */
export interface ReferenceNotSupported {
    code: typeof REFERENCE_NOT_SUPPORTED_CODE;
    error: string;
    model: string;
    acceptsReference: false;
    referenceImagesGiven: number;
    referenceCapableModels: ReferenceCapableModel[];
}

/**
 * null when the references can be used (or none were given); otherwise the
 * structured hint listing reference-capable models to pick from.
 */
export function checkReferenceSupport(opts: {
    modelId: string;
    provider?: string | null;
    references: readonly (string | null | undefined)[];
    capableModels?: readonly ReferenceCapableModel[];
}): ReferenceNotSupported | null {
    const given = opts.references.filter((u) => typeof u === 'string' && u.trim() !== '').length;
    if (!given || getReferenceCapability(opts.modelId, opts.provider).acceptsReference) return null;
    const capable = opts.capableModels?.length
        ? [...opts.capableModels]
        : SUGGESTED_REFERENCE_MODELS.map((modelId) => ({ modelId, maxReferences: getReferenceCapability(modelId).maxReferences }));
    return {
        code: REFERENCE_NOT_SUPPORTED_CODE,
        error: referenceNotSupportedMessage(opts.modelId, capable.map((m) => m.modelId)),
        model: opts.modelId,
        acceptsReference: false,
        referenceImagesGiven: given,
        referenceCapableModels: capable,
    };
}

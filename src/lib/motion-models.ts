/**
 * Motion-swap models — the ONE list of models that take a driving/motion
 * VIDEO plus a character IMAGE and return that character performing the
 * video's motion. Shared by the studio's Motion mode (UnifiedStudio), the
 * Motion Transfer page and POST /api/motion-transfer (its `model` field).
 *
 * Client-safe (no server imports). Every entry is derived from a catalog —
 * REPLICATE_VIDEO_INPUTS (video-input.ts) or HIGGSFIELD_VIDEO_ENDPOINTS
 * (higgsfield-catalog.ts) — so limits, request bodies and doc evidence live
 * in one place; this file only picks which endpoints count as motion swap.
 *
 * Two kinds:
 *  - motion-control: the documented contract IS motion transfer — required
 *    driving video + character image(s), output follows the source video.
 *  - reference-guided: a reference-to-video generator that takes reference
 *    video(s) AND image(s); the prompt tells it to move the image's subject
 *    like the video. Motion fidelity is not part of its contract, so the
 *    picker labels it and the prompt is required (a default is used if empty).
 *
 * Not listed (contract has no character-image + driving-video pairing, or the
 * video is not a motion source): Wan 2.6 reference-to-video (no image field),
 * Kling O3/Omni video-reference + video-edit, Seedance 2.x reference/edit/
 * extend, MiniMax H3 reference, Cinema Studio 4.0, Genjutsu object swap.
 */
import {
    GENJUTSU_MOTION_TRANSFER_ID,
    HiggsfieldInputError,
    type HiggsfieldGenParams,
    HIGGSFIELD_PATH_ID_PREFIX,
    higgsfieldVideoEndpoint,
    type HiggsfieldVideoEndpoint,
} from './higgsfield-catalog';
import { REPLICATE_VIDEO_INPUTS, type VideoInputCapability } from './video-input';
import { KNOWN_VIDEO_DURATIONS, rangeSpec, resolveVideoDuration, setSpec, type DurationSpec, type ResolvedDuration } from './video-duration';
import { requiredFeatureForProvider, type BaseFeature } from './plans/features';

export type MotionProvider = 'replicate' | 'higgsfield';
export type MotionKind = 'motion-control' | 'reference-guided';

export interface MotionModel {
    /** Value of the `model` form field on /api/motion-transfer. */
    key: string;
    label: string;
    provider: MotionProvider;
    providerLabel: string;
    /** flypic model id (Replicate slug / Higgsfield catalog id). */
    modelId: string;
    kind: MotionKind;
    /** For the BYOK readiness badge / gate (useProviderReadiness). */
    readiness: { modelId: string; provider: MotionProvider; type: 'video'; name: string };
    /** Driving video limits (always required here). */
    video: VideoInputCapability;
    /** Character / subject images. */
    images: { min: number; max: number; maxSizeMb: number };
    prompt: 'optional' | 'required';
    /** Sent when the prompt is required and the user left it empty. */
    defaultPrompt?: string;
    /** Allowed `resolution` values; empty = the endpoint has no resolution field. */
    resolutions: readonly string[];
    defaultResolution: string | null;
    /** Generated-length range for reference-guided models (clamped to the source length). */
    durationRange?: { min: number; max: number };
    /**
     * Output length contract (video-duration.ts): `source` for motion control
     * (no length field — output follows the driving video), a range/set for
     * reference-guided generators (user-adjustable; defaults to the source length).
     */
    length: DurationSpec;
    /** Reference + output cap in seconds (Wan 3.0), when the model has one. */
    combinedMaxSec?: number;
    /** One-line note on what comes back. */
    output: string;
    /** Doc / schema URL the contract is taken from. */
    evidence: string;
    /** Plan feature needed (null = every plan). Same rule as /api/video. */
    planFeature: BaseFeature | null;
}

export const DEFAULT_MOTION_MODEL_KEY = 'kling-v2.6-motion-control';

const IMAGE_MAX_MB = 10;
const REFERENCE_PROMPT =
    'The character from the reference image performs the exact motion, pose changes and timing of the reference video. Keep the character\'s appearance from the image.';

const PROVIDER_LABELS: Record<MotionProvider, string> = { replicate: 'Replicate', higgsfield: 'Higgsfield' };

function replicateKling(): MotionModel {
    const modelId = 'kwaivgi/kling-v2.6-motion-control';
    const video = REPLICATE_VIDEO_INPUTS[modelId];
    return {
        key: DEFAULT_MOTION_MODEL_KEY,
        label: 'Kling 2.6 Motion Control',
        provider: 'replicate',
        providerLabel: PROVIDER_LABELS.replicate,
        modelId,
        kind: 'motion-control',
        readiness: { modelId, provider: 'replicate', type: 'video', name: 'Kling 2.6 Motion Control' },
        video,
        images: { min: 1, max: 1, maxSizeMb: IMAGE_MAX_MB },
        prompt: 'optional',
        resolutions: ['720p', '1080p'],
        defaultResolution: '720p',
        // No duration field in the schema: the output follows the motion video.
        length: KNOWN_VIDEO_DURATIONS[modelId].spec,
        output: 'Character performs the video\'s motion; up to 10s output. 1080p runs Kling Pro.',
        evidence: video.evidence,
        planFeature: requiredFeatureForProvider('replicate'),
    };
}

function rangeOf(r: HiggsfieldVideoEndpoint['inputs']['durationRange']): { min: number; max: number } | undefined {
    if (!r) return undefined;
    if (Array.isArray(r)) return { min: Math.min(...r), max: Math.max(...r) };
    return r as { min: number; max: number };
}

/** A Higgsfield motion-swap entry built from its catalog contract. */
function higgsfield(key: string, endpoint: string, kind: MotionKind, opts: { modelId?: string; output: string }): MotionModel {
    const ep = higgsfieldVideoEndpoint(endpoint);
    if (!ep) throw new Error(`motion-models: ${endpoint} is not in HIGGSFIELD_VIDEO_ENDPOINTS`);
    const modelId = opts.modelId ?? `${HIGGSFIELD_PATH_ID_PREFIX}${endpoint}`;
    // One video reference is always sent, so a combined cap leaves one less image slot.
    const imageMax = Math.min(ep.inputs.imageMax, ep.inputs.maxRefs != null ? ep.inputs.maxRefs - 1 : Infinity);
    const resolutions = ep.inputs.resolutions ?? [];
    const label = ep.name.replace(/^Genjutsu/, 'Higgsfield Genjutsu');
    return {
        key,
        label,
        provider: 'higgsfield',
        providerLabel: PROVIDER_LABELS.higgsfield,
        modelId,
        kind,
        readiness: { modelId, provider: 'higgsfield', type: 'video', name: label },
        // Optional in the generic catalog; this surface always sends the driving video.
        video: { ...ep.videoInput, mode: 'required' },
        images: { min: 1, max: imageMax, maxSizeMb: IMAGE_MAX_MB },
        prompt: ep.inputs.promptRequired ? 'required' : 'optional',
        ...(ep.inputs.promptRequired ? { defaultPrompt: REFERENCE_PROMPT } : {}),
        resolutions,
        defaultResolution: resolutions.includes('720p') ? '720p' : resolutions[0] ?? null,
        ...(kind === 'reference-guided' && ep.inputs.durationRange ? { durationRange: rangeOf(ep.inputs.durationRange) } : {}),
        length: kind === 'reference-guided' && ep.inputs.durationRange
            ? Array.isArray(ep.inputs.durationRange)
                ? setSpec(ep.inputs.durationRange as readonly number[])
                : rangeSpec(ep.inputs.durationRange as { min: number; max: number }, ep.durations ?? [])
            : { kind: 'source', min: ep.videoInput.minDurationSec, max: ep.videoInput.maxDurationSec },
        ...(ep.videoInput.combinedMaxSec != null ? { combinedMaxSec: ep.videoInput.combinedMaxSec } : {}),
        output: opts.output,
        evidence: ep.videoInput.evidence,
        planFeature: requiredFeatureForProvider('higgsfield'),
    };
}

const FOLLOWS_SOURCE = 'Character performs the video\'s motion; output length follows the source video.';

/** Every motion-swap model, in picker order (default first). */
export const MOTION_MODELS: readonly MotionModel[] = [
    replicateKling(),
    higgsfield('higgsfield-genjutsu', '/higgsfield/genjutsu/motion-transfer/v1.0', 'motion-control', {
        modelId: GENJUTSU_MOTION_TRANSFER_ID,
        output: 'Re-performs the source video with your character (1–8 refs); length follows the video (trimmed to 30s).',
    }),
    higgsfield('higgsfield-kling-3-mc-pro', '/kling-video/v3/motion-control/pro', 'motion-control', { output: FOLLOWS_SOURCE }),
    higgsfield('higgsfield-kling-3-mc-std', '/kling-video/v3/motion-control/std', 'motion-control', { output: FOLLOWS_SOURCE }),
    higgsfield('higgsfield-kling-2.6-mc-pro', '/kling-video/motion-control/pro', 'motion-control', { output: FOLLOWS_SOURCE }),
    higgsfield('higgsfield-kling-2.6-mc-std', '/kling-video/motion-control/std', 'motion-control', { output: FOLLOWS_SOURCE }),
    higgsfield('higgsfield-wan-3.0-prime-r2v', '/alibaba/wan-3.0-prime/reference-to-video', 'reference-guided', {
        output: 'New clip guided by the reference video + image and your prompt (2–30s, matched to the source length).',
    }),
    higgsfield('higgsfield-wan-3.0-r2v', '/alibaba/wan-3.0/reference-to-video', 'reference-guided', {
        output: 'New clip guided by the reference video + image and your prompt (2–30s, matched to the source length).',
    }),
    higgsfield('higgsfield-wan-2.7-r2v', '/wan/v2.7/reference-to-video', 'reference-guided', {
        output: 'New clip guided by the reference video + image and your prompt (2–10s, 16:9 or 9:16).',
    }),
];

const BY_KEY = new Map(MOTION_MODELS.map((m) => [m.key, m]));

export function getMotionModel(key: string | null | undefined): MotionModel | null {
    return (key && BY_KEY.get(key.trim())) || null;
}

export function isMotionModelKey(key: unknown): key is string {
    return typeof key === 'string' && BY_KEY.has(key.trim());
}

/** Models grouped by provider, list order kept (for the pickers). */
export function motionModelsByProvider(): { provider: MotionProvider; label: string; models: MotionModel[] }[] {
    const groups: { provider: MotionProvider; label: string; models: MotionModel[] }[] = [];
    for (const m of MOTION_MODELS) {
        let g = groups.find((x) => x.provider === m.provider);
        if (!g) groups.push((g = { provider: m.provider, label: m.providerLabel, models: [] }));
        g.models.push(m);
    }
    return groups;
}

/**
 * Output length for a motion job (video-duration.ts — the same resolver as the
 * pickers). Motion control follows the source (no length is sent).
 * Reference-guided: the user's `requestedSec` when given, else the source
 * length (else 5s), clamped to the model's range AND its combined
 * reference + output cap; `impossible` when the reference leaves no room.
 */
export function motionLength(
    model: MotionModel,
    opts: { sourceSec?: number | null; requestedSec?: number | null } = {}
): ResolvedDuration {
    const src = typeof opts.sourceSec === 'number' && Number.isFinite(opts.sourceSec) && opts.sourceSec > 0 ? opts.sourceSec : null;
    const ctx = { sourceSec: src, combinedMaxSec: model.combinedMaxSec ?? null, label: model.label };
    if (model.length.kind === 'source' || model.length.kind === 'none') return resolveVideoDuration(model.length, opts.requestedSec ?? null, ctx);
    const user = typeof opts.requestedSec === 'number' && opts.requestedSec > 0 ? opts.requestedSec : null;
    const r = resolveVideoDuration(model.length, user ?? (src != null ? Math.round(src) : 5), ctx);
    // "Matched to the source" is the default, not a user request — only a user pick counts as adjusted.
    return user != null ? r : { ...r, requested: null, adjusted: false, message: r.impossible ? r.message : null };
}

/** Generated length for a reference-guided model (null for motion control — follows the source). */
export function motionOutputDuration(model: MotionModel, sourceSec: number | null | undefined, requestedSec?: number | null): number | null {
    const r = motionLength(model, { sourceSec, requestedSec });
    return r.send ? r.seconds : null;
}

/** "Video MP4, MOV · 3–30s · 1 image · prompt optional" for the picker. */
export function describeMotionInputs(model: MotionModel): string {
    const imgs = model.images.max === 1 ? '1 character image' : `1–${model.images.max} character images`;
    const prompt = model.prompt === 'required' ? 'prompt required (default used if empty)' : 'prompt optional';
    return `${imgs} (≤${model.images.maxSizeMb} MB) · ${prompt}`;
}

/**
 * Higgsfield params for a motion-swap job (what submitMotionJob — the
 * durable path of /api/motion-transfer — submits). Required-prompt models get the default prompt when the
 * user left it empty; reference-guided generators get the user's length (or
 * the source length) clamped to range + combined cap as an explicit duration;
 * resolution only when the model has one.
 */
export function motionHiggsfieldParams(
    model: MotionModel,
    req: {
        prompt?: string | null; videoUrl: string; imageUrls: readonly string[]; resolution?: string | null;
        sourceSec?: number | null;
        /** The user's chosen output length (reference-guided models); default = source length. */
        outputSec?: number | null;
    }
): HiggsfieldGenParams {
    const typed = (req.prompt || '').trim();
    const prompt = typed || (model.prompt === 'required' ? model.defaultPrompt ?? '' : '');
    const resolution = model.resolutions.length ? req.resolution || model.defaultResolution : null;
    const length = motionLength(model, { sourceSec: req.sourceSec, requestedSec: req.outputSec });
    // Caught before any paid call (route answers 400 with the message).
    if (length.impossible) throw new HiggsfieldInputError(length.message ?? 'The reference video is too long for this model.');
    const duration = length.send ? length.seconds : null;
    return {
        prompt,
        videoUrl: req.videoUrl,
        imageUrl: req.imageUrls[0],
        referenceImages: req.imageUrls.slice(1),
        ...(resolution ? { resolution } : {}),
        ...(duration != null ? { duration, explicit: { duration, ...(resolution ? { resolution } : {}) } } : {}),
    };
}

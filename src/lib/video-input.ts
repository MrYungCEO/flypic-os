/**
 * Video INPUT capability — which models accept a source/reference video, in
 * which request field, and within which limits.
 *
 * Client-safe (no server imports). The UI shows a video upload only when
 * `videoInputFor(model)` returns a capability; the API routes reject a video
 * for every other model with `assertVideoInputAllowed`.
 *
 * Only models whose documented API schema has a video field are listed —
 * each entry carries the doc/schema URL it was taken from (`evidence`).
 * Higgsfield models carry their capability on the catalog entry
 * (`HiggsfieldModel.videoInput`, see higgsfield-catalog.ts).
 */
import { getHiggsfieldModel } from './higgsfield-catalog';

export type VideoInputMode = 'none' | 'optional' | 'required';
export type VideoFormat = 'mp4' | 'mov' | 'webm';

export interface VideoInputCapability {
    mode: Exclude<VideoInputMode, 'none'>;
    /** Request body field the video URL goes in. */
    field: string;
    /** `string` = one URL in `field`; `array` = `[url]`. */
    shape: 'string' | 'array';
    /** Documented minimum source length (seconds), when the API has one. */
    minDurationSec?: number;
    /** Documented maximum source length (seconds). */
    maxDurationSec?: number;
    /**
     * Limit on reference length + generated output length (seconds), for
     * reference-to-video models that budget both together (Wan 3.0).
     */
    combinedMaxSec?: number;
    /** Largest file we accept (MB) — the provider limit, capped by our 100 MB upload limit. */
    maxSizeMb: number;
    formats: readonly VideoFormat[];
    /** Where the contract comes from (model doc / schema URL). */
    evidence: string;
    /** Extra limits worth showing the user. */
    note?: string;
}

/** Hard cap of the direct-upload route (/api/upload/token). */
export const VIDEO_UPLOAD_MAX_MB = 100;

export const VIDEO_FORMAT_MIME: Record<VideoFormat, string> = {
    mp4: 'video/mp4',
    mov: 'video/quicktime',
    webm: 'video/webm',
};

export const DEFAULT_VIDEO_FORMATS: readonly VideoFormat[] = ['mp4', 'mov', 'webm'];

/** Replicate models with a documented video input (from each model's /api/schema). */
export const REPLICATE_VIDEO_INPUTS: Readonly<Record<string, VideoInputCapability>> = {
    'kwaivgi/kling-v2.6-motion-control': {
        mode: 'required',
        field: 'video',
        shape: 'string',
        minDurationSec: 3,
        maxDurationSec: 30,
        maxSizeMb: 100,
        formats: ['mp4', 'mov'],
        evidence: 'https://replicate.com/kwaivgi/kling-v2.6-motion-control/api/schema',
        note: 'Needs a character image too. Up to 10s when the character keeps the image orientation.',
    },
    'bytedance/seedance-2.0': {
        mode: 'optional',
        field: 'reference_videos',
        shape: 'array',
        maxDurationSec: 15,
        maxSizeMb: VIDEO_UPLOAD_MAX_MB,
        formats: DEFAULT_VIDEO_FORMATS,
        evidence: 'https://replicate.com/bytedance/seedance-2.0/api/schema',
        note: 'Reference video for motion, style or editing — refer to it as [Video1] in the prompt.',
    },
    'bytedance/seedance-2.0-fast': {
        mode: 'optional',
        field: 'reference_videos',
        shape: 'array',
        maxDurationSec: 15,
        maxSizeMb: VIDEO_UPLOAD_MAX_MB,
        formats: DEFAULT_VIDEO_FORMATS,
        evidence: 'https://replicate.com/bytedance/seedance-2.0-fast/api/schema',
        note: 'Reference video for motion, style or editing — refer to it as [Video1] in the prompt.',
    },
    'xai/grok-imagine-video': {
        mode: 'optional',
        field: 'video',
        shape: 'string',
        maxDurationSec: 8.7,
        maxSizeMb: VIDEO_UPLOAD_MAX_MB,
        formats: ['mp4', 'mov', 'webm'],
        evidence: 'https://replicate.com/xai/grok-imagine-video/api/schema',
        note: 'Video editing mode: duration, resolution and aspect ratio are ignored when a video is given.',
    },
};

type ModelLike =
    | string
    | { modelId?: string | null; provider?: string | null; inputSchema?: unknown }
    | null
    | undefined;

/** Capability stored on an AiModel row's inputSchema (`inputSchema.video`). */
function fromInputSchema(schema: unknown): VideoInputCapability | null {
    const v = (schema as { video?: Partial<VideoInputCapability> & { type?: string } } | null)?.video;
    if (!v || v.type !== 'video' || !v.field || (v.mode !== 'required' && v.mode !== 'optional')) return null;
    return {
        mode: v.mode,
        field: v.field,
        shape: v.shape === 'array' ? 'array' : 'string',
        minDurationSec: v.minDurationSec,
        maxDurationSec: v.maxDurationSec,
        ...(v.combinedMaxSec != null ? { combinedMaxSec: v.combinedMaxSec } : {}),
        maxSizeMb: v.maxSizeMb ?? VIDEO_UPLOAD_MAX_MB,
        formats: v.formats?.length ? v.formats : DEFAULT_VIDEO_FORMATS,
        evidence: v.evidence ?? '',
        note: v.note,
    };
}

/** The model's video-input capability, or null when it takes no video. */
export function videoInputFor(model: ModelLike): VideoInputCapability | null {
    if (!model) return null;
    const id = typeof model === 'string' ? model : model.modelId;
    if (!id) return typeof model === 'object' ? fromInputSchema(model.inputSchema) : null;
    if (REPLICATE_VIDEO_INPUTS[id]) return REPLICATE_VIDEO_INPUTS[id];
    if (id.startsWith('higgsfield/')) return getHiggsfieldModel(id)?.videoInput ?? null;
    return typeof model === 'object' ? fromInputSchema(model.inputSchema) : null;
}

/** "MP4, MOV · 3–30s · ≤100 MB" */
export function describeVideoLimits(cap: VideoInputCapability): string {
    const parts = [cap.formats.map((f) => f.toUpperCase()).join(', ')];
    if (cap.minDurationSec != null && cap.maxDurationSec != null) parts.push(`${cap.minDurationSec}–${cap.maxDurationSec}s`);
    else if (cap.maxDurationSec != null) parts.push(`≤${cap.maxDurationSec}s`);
    else if (cap.minDurationSec != null) parts.push(`≥${cap.minDurationSec}s`);
    parts.push(`≤${cap.maxSizeMb} MB`);
    return parts.join(' · ');
}

/** `accept` attribute for a file input. */
export function videoAcceptAttr(cap: VideoInputCapability): string {
    return cap.formats.map((f) => `${VIDEO_FORMAT_MIME[f]},.${f}`).join(',');
}

function formatOf(mime: string | null | undefined, name?: string | null): VideoFormat | null {
    const m = (mime || '').toLowerCase().split(';')[0].trim();
    const byMime = (Object.entries(VIDEO_FORMAT_MIME) as [VideoFormat, string][]).find(([, v]) => v === m)?.[0];
    if (byMime) return byMime;
    const ext = (name || '').toLowerCase().split('?')[0].split('.').pop();
    if (ext === 'mp4' || ext === 'm4v') return 'mp4';
    if (ext === 'mov' || ext === 'qt') return 'mov';
    if (ext === 'webm') return 'webm';
    return null;
}

export interface VideoFileMeta {
    type?: string | null;
    name?: string | null;
    /** bytes */
    size?: number | null;
    /** seconds (from <video> metadata on the client) */
    durationSec?: number | null;
}

/**
 * User-facing reason a video can't be used with this model, or null when it
 * is fine. Unknown size/duration are not errors (checked where known).
 */
export function validateVideoFile(cap: VideoInputCapability, meta: VideoFileMeta): string | null {
    const fmt = formatOf(meta.type, meta.name);
    // Unknown format (no recognisable type or extension) is left to the provider;
    // a known non-video or unsupported type is rejected.
    const declared = (meta.type || '').toLowerCase();
    const unknown = !fmt && (!declared || /octet-stream/.test(declared));
    if (!unknown && (!fmt || !cap.formats.includes(fmt))) {
        return `This model takes ${cap.formats.map((f) => f.toUpperCase()).join(', ')} video.`;
    }
    const maxBytes = Math.min(cap.maxSizeMb, VIDEO_UPLOAD_MAX_MB) * 1024 * 1024;
    if (meta.size != null && meta.size > maxBytes) {
        return `Video is too large — the limit is ${Math.min(cap.maxSizeMb, VIDEO_UPLOAD_MAX_MB)} MB.`;
    }
    const d = meta.durationSec;
    if (d != null && Number.isFinite(d) && d > 0) {
        if (cap.minDurationSec != null && d < cap.minDurationSec - 0.05) {
            return `Video is too short — this model needs at least ${cap.minDurationSec}s (yours is ${d.toFixed(1)}s).`;
        }
        if (cap.maxDurationSec != null && d > cap.maxDurationSec + 0.05) {
            return `Video is too long — this model takes up to ${cap.maxDurationSec}s (yours is ${d.toFixed(1)}s).`;
        }
    }
    return null;
}

export const VIDEO_INPUT_NOT_SUPPORTED = "This model doesn't take a video input — pick a model that does, or remove the video.";
export const VIDEO_INPUT_REQUIRED = 'This model needs a source video (upload one or pick one from your feed).';
export const VIDEO_INPUT_NOT_PUBLIC = 'The source video must be at a public https URL (upload it first).';

const PRIVATE_HOST = /^(localhost|0\.0\.0\.0|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|\[?::1\]?$|.*\.local$|.*\.internal$)/i;

/** True for an https URL a provider can fetch (no data:, no LAN host). */
export function isPublicVideoUrl(url: string | null | undefined): url is string {
    if (!url || typeof url !== 'string') return false;
    try {
        const u = new URL(url);
        return u.protocol === 'https:' && !!u.hostname && !PRIVATE_HOST.test(u.hostname);
    } catch {
        return false;
    }
}

/**
 * Gate a request's video against the model: null when OK, else a user-facing
 * error. A video for a model without video input is rejected (never silently
 * dropped); a required video must be present and public.
 */
export function checkVideoInput(cap: VideoInputCapability | null, videoUrl: string | null | undefined): string | null {
    const given = typeof videoUrl === 'string' && videoUrl.trim() !== '';
    if (!cap) return given ? VIDEO_INPUT_NOT_SUPPORTED : null;
    if (!given) return cap.mode === 'required' ? VIDEO_INPUT_REQUIRED : null;
    return isPublicVideoUrl(videoUrl!.trim()) ? null : VIDEO_INPUT_NOT_PUBLIC;
}

/** `{ [field]: url | [url] }` for a provider body. */
export function videoInputBody(cap: VideoInputCapability, url: string): Record<string, unknown> {
    return { [cap.field]: cap.shape === 'array' ? [url] : url };
}

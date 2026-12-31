/**
 * Upscale-only local jobs ("Upscale to 4K" on a finished result) — server-only
 * registry entries. Hidden from the model picker; the studio submits them to
 * /api/generate/local like any other local model.
 *
 *  local/upscale-image: LoadImage → 4× ESRGAN → exact target → SaveImage (one prompt)
 *  local/upscale-video: no render prompt — the job manager streams the source
 *                       through SeedVR2 / RTX VSR in RAM-bounded segments and
 *                       remuxes its soundtrack (see jobs.ts).
 */

import type { LocalModelDefinition } from '../registry';
import type { BuiltGraph } from '../minimax-h3/graph';
import { isValidAssetName, type LocalAssetRef } from '../minimax-h3/spec';
import { buildImageUpscaleOnlyGraph, IMAGE_UPSCALE_NODES } from './graph';
import {
    normalizeImageUpscale,
    normalizeVideoUpscale,
    UPSCALE_IMAGE_MODEL_ID,
    UPSCALE_VIDEO_MODEL_ID,
    upscaleTargetSize,
    validateImageUpscale,
    validateVideoUpscale,
    type ImageUpscaleRequest,
    type VideoUpscaleRequest,
} from './spec';

export { UPSCALE_IMAGE_MODEL_ID, UPSCALE_VIDEO_MODEL_ID };

export interface UpscaleOnlyRequest {
    source: LocalAssetRef;
    /** Source size as the client knows it (videos are re-probed server-side). */
    width: number;
    height: number;
    /** Videos: frame count hint (re-probed). */
    frames?: number;
    /** Carried into the new gallery row. */
    prompt: string;
    image?: ImageUpscaleRequest;
    video?: VideoUpscaleRequest;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** "16:9"-style label (known shapes within 3%, else reduced w:h). */
function ratioLabel(w: number, h: number): string {
    const known = ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9', '3:2', '2:3'].find((a) => {
        const [aw, ah] = a.split(':').map(Number);
        return Math.abs(aw / ah - w / h) < 0.03;
    });
    if (known) return known;
    const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
    const g = gcd(w, h) || 1;
    return `${w / g}:${h / g}`;
}
const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

function normalize(raw: Record<string, unknown>, kind: 'image' | 'video'): UpscaleOnlyRequest {
    const s = (raw.source && typeof raw.source === 'object' ? raw.source : {}) as Record<string, unknown>;
    return {
        source: {
            name: typeof s.name === 'string' ? s.name.slice(0, 120) : '',
            kind: (typeof s.kind === 'string' ? s.kind : kind) as LocalAssetRef['kind'],
            hasAudio: typeof s.hasAudio === 'boolean' ? s.hasAudio : undefined,
            duration: typeof s.duration === 'number' && Number.isFinite(s.duration) ? s.duration : undefined,
        },
        width: clamp(Math.round(num(raw.width, 1024)), 16, 8192),
        height: clamp(Math.round(num(raw.height, 1024)), 16, 8192),
        frames: kind === 'video' ? clamp(Math.round(num(raw.frames, 124)), 1, 3600) : undefined,
        prompt: typeof raw.prompt === 'string' ? raw.prompt.slice(0, 2000) : '',
        ...(kind === 'image'
            ? { image: normalizeImageUpscale(raw.image ?? {}) }
            : { video: normalizeVideoUpscale(raw.video ?? {}) }),
    };
}

function validate(req: UpscaleOnlyRequest, kind: 'image' | 'video'): string[] {
    const errors: string[] = [];
    if (req.source.kind !== kind) errors.push(`The source must be ${kind === 'image' ? 'an image' : 'a video'}`);
    if (!isValidAssetName(req.source.name)) errors.push('The source has an invalid upload reference');
    if (kind === 'image') {
        if (!req.image) errors.push('Choose an upscale target');
        else if (req.image.method !== 'sharpen') errors.push('Upscaling an existing image uses "Fast sharpen"');
        errors.push(...validateImageUpscale(req.image));
    } else {
        if (!req.video) errors.push('Choose an upscale target');
        errors.push(...validateVideoUpscale(req.video));
    }
    return errors;
}

const upscaleImage: LocalModelDefinition<UpscaleOnlyRequest> = {
    modelId: UPSCALE_IMAGE_MODEL_ID,
    name: 'Upscale image (Local)',
    description: 'Enlarge an existing image on your GPU with a 4× upscaling model.',
    type: 'image',
    family: 'upscale',
    hidden: true,
    requiredNodes: ['LoadImage', 'SaveImage', ...IMAGE_UPSCALE_NODES],
    requiredFiles: [],
    normalize: raw => normalize(raw, 'image'),
    validate: req => validate(req, 'image'),
    build: (req, ctx): BuiltGraph => {
        const built = buildImageUpscaleOnlyGraph({
            source: req.source.name, srcW: req.width, srcH: req.height, upscale: req.image!, filenamePrefix: ctx.filenamePrefix,
        });
        return { ...built, seed: 0, frames: 1 };
    },
    summarize: (req) => {
        const size = upscaleTargetSize(req.width, req.height, req.image?.target ?? '4k', 'image');
        return {
            prompt: req.prompt, mode: 'upscale', width: req.width, height: req.height, frames: 1,
            aspectRatio: ratioLabel(size.width, size.height),
            upscale: { width: size.width, height: size.height, method: 'sharpen' },
        };
    },
    describeNode: (cls) => (cls === 'LoadImage' ? 'Reading your image' : cls === 'SaveImage' ? 'Saving image' : 'Upscaling'),
    inputSchema: { local: true, family: 'upscale', hidden: true },
};

const upscaleVideo: LocalModelDefinition<UpscaleOnlyRequest> = {
    modelId: UPSCALE_VIDEO_MODEL_ID,
    name: 'Upscale video (Local)',
    description: 'Enlarge an existing video on your GPU (SeedVR2 or RTX Video Super Resolution), keeping its soundtrack.',
    type: 'video',
    family: 'upscale',
    hidden: true,
    requiredNodes: ['VHS_LoadVideo', 'VHS_VideoCombine', 'ImageScale', 'ImageFromBatch'],
    requiredFiles: [],
    normalize: raw => normalize(raw, 'video'),
    validate: req => validate(req, 'video'),
    build: (req): BuiltGraph => ({
        graph: {},
        outputNodeId: '',
        seed: 0,
        frames: req.frames ?? 0,
        videoUpscale: {
            upscale: req.video!, srcW: req.width, srcH: req.height, frames: req.frames ?? 0, fps: 24,
            seed: Math.floor(Math.random() * 2 ** 32), source: req.source,
        },
    }),
    summarize: (req) => {
        const size = upscaleTargetSize(req.width, req.height, req.video?.target ?? '4k', 'video');
        return {
            prompt: req.prompt, mode: 'upscale', width: req.width, height: req.height, frames: req.frames ?? 0,
            aspectRatio: ratioLabel(size.width, size.height),
            upscale: { width: size.width, height: size.height, method: req.video?.method ?? 'seedvr2' },
        };
    },
    describeNode: () => 'Upscaling',
    inputSchema: { local: true, family: 'upscale', hidden: true },
};

export const UPSCALE_ONLY_DEFINITIONS = [upscaleImage, upscaleVideo] as LocalModelDefinition<unknown>[];

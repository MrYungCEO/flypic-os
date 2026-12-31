/**
 * One motion-swap selection model shared by every motion surface — the
 * Motion Transfer page and the studio's Motion mode (the generate dock).
 * Client-safe: pure data helpers, no server imports.
 *
 *  - `motionPickerGroups` is the list the picker renders: the FlyPic Desktop
 *    (`local`) group first when the user has local motion models, then the
 *    cloud MOTION_MODELS grouped by provider.
 *  - `resolveMotionSelection` turns a picker key (cloud key or `local:<id>`)
 *    into what the form needs: label, image range, driving-video limits and
 *    the readiness model the generate gate checks.
 *  - `localMotionForm` is the POST /api/motion-transfer body for a local pick;
 *    the route hands it to routeLocalGeneration (kind 'motion-transfer').
 */

import {
    DEFAULT_MOTION_MODEL_KEY,
    MOTION_MODELS,
    getMotionModel,
    motionModelsByProvider,
    type MotionModel,
    type MotionProvider,
} from '../motion-models';
import type { VideoInputCapability } from '../video-input';
import { LOCAL_PROVIDER } from './catalog';
import { isLocalMotionKey, localMotionParams, type LocalMotionModel, type LocalParamValues } from './motion-local';

/**
 * Driving-video limits for local (FlyPic Desktop) motion swap: MiniMax H3
 * reference videos are 2–15 s (longer clips are cut to `durationSeconds`
 * from the start); the file goes through the normal 100 MB direct upload.
 */
export const LOCAL_MOTION_VIDEO: VideoInputCapability = {
    mode: 'required',
    field: 'video',
    shape: 'string',
    minDurationSec: 2,
    maxSizeMb: 100,
    formats: ['mp4', 'mov', 'webm'],
    evidence: 'FlyPic Desktop Motion Swap (MiniMax H3 character replacement)',
    note: 'Up to 15s from the start of the clip is replaced',
};

/** Reference images for a local model: same 10 MB cap as the page's uploader. */
export const LOCAL_MOTION_IMAGE_MAX_MB = 10;

export type MotionPickerEntry =
    | { source: 'local'; key: string; model: LocalMotionModel }
    | { source: 'cloud'; key: string; model: MotionModel };

export interface MotionPickerGroup {
    id: typeof LOCAL_PROVIDER | MotionProvider;
    label: string;
    /** Small print next to the group label. */
    note: string;
    entries: MotionPickerEntry[];
}

/** The picker's groups: FlyPic Desktop first (when present), then cloud providers. */
export function motionPickerGroups(localModels: readonly LocalMotionModel[] = []): MotionPickerGroup[] {
    const groups: MotionPickerGroup[] = [];
    if (localModels.length) {
        groups.push({
            id: LOCAL_PROVIDER,
            label: 'FlyPic Desktop',
            note: 'your GPU, free',
            entries: localModels.map((m) => ({ source: 'local', key: m.key, model: m })),
        });
    }
    for (const g of motionModelsByProvider()) {
        groups.push({
            id: g.provider,
            label: g.label,
            note: `your ${g.label} key`,
            entries: g.models.map((m) => ({ source: 'cloud', key: m.key, model: m })),
        });
    }
    return groups;
}

export interface MotionSelection {
    /** The key the picker shows as selected. */
    key: string;
    /** Set when a local (FlyPic Desktop) model is picked and still listed. */
    local: LocalMotionModel | null;
    /** The cloud model in effect when `local` is null (default model for unknown keys). */
    cloud: MotionModel;
    label: string;
    providerLabel: string;
    images: { min: number; max: number; maxSizeMb: number };
    video: VideoInputCapability;
    prompt: 'optional' | 'required';
    readiness: LocalMotionModel['readiness'] | MotionModel['readiness'];
}

/**
 * A picker key → the selection the form runs. A `local:` key whose model is
 * no longer listed (worker list not loaded yet / model withdrawn) falls back
 * to the default cloud model, so the label and the request never disagree.
 */
export function resolveMotionSelection(key: string | null | undefined, localModels: readonly LocalMotionModel[] = []): MotionSelection {
    const local = isLocalMotionKey(key) ? localModels.find((m) => m.key === key) ?? null : null;
    const cloud = getMotionModel(key) ?? getMotionModel(DEFAULT_MOTION_MODEL_KEY) ?? MOTION_MODELS[0];
    if (local) {
        return {
            key: local.key,
            local,
            cloud,
            label: local.label,
            providerLabel: 'FlyPic Desktop',
            images: { min: local.images.min, max: local.images.max, maxSizeMb: LOCAL_MOTION_IMAGE_MAX_MB },
            video: LOCAL_MOTION_VIDEO,
            prompt: local.prompt,
            readiness: local.readiness,
        };
    }
    return {
        key: cloud.key,
        local: null,
        cloud,
        label: cloud.label,
        providerLabel: cloud.providerLabel,
        images: cloud.images,
        video: cloud.video,
        prompt: cloud.prompt,
        readiness: cloud.readiness,
    };
}

/**
 * POST /api/motion-transfer body for a local motion model: the bare model id
 * (the route sends unknown ids to the local provider), public reference
 * image + driving video URLs, the optional prompt and the schema params
 * (clamped, keyed as the worker names them) as JSON.
 */
export function localMotionForm(
    local: LocalMotionModel,
    input: { imageUrls: readonly string[]; videoUrl: string; prompt?: string | null; values: LocalParamValues }
): FormData {
    const form = new FormData();
    form.append('model', local.modelId);
    input.imageUrls.slice(0, local.images.max).forEach((u) => form.append('imageUrls', u));
    form.append('videoUrl', input.videoUrl);
    const prompt = input.prompt?.trim();
    if (prompt) form.append('prompt', prompt);
    form.append('params', JSON.stringify(localMotionParams(local.fields, input.values)));
    return form;
}

/** Badges for the selected model (resolution · duration · refs) — shown in headers. */
export function motionSelectionFacts(sel: MotionSelection, values: LocalParamValues = {}): string[] {
    if (sel.local) {
        const v = (k: string) => {
            const f = sel.local!.fields.find((x) => x.key === k);
            return f ? values[k] ?? f.default : undefined;
        };
        const facts: string[] = [];
        const res = v('resolution');
        if (res !== undefined) facts.push(String(res));
        const dur = v('durationSeconds');
        if (dur !== undefined) facts.push(`${dur}s`);
        const steps = v('steps');
        if (steps !== undefined) facts.push(`${steps} steps`);
        facts.push(sel.images.max === 1 ? '1 ref' : `${sel.images.min}–${sel.images.max} refs`);
        return facts;
    }
    const m = sel.cloud;
    const facts: string[] = [];
    if (m.resolutions.length) facts.push(m.resolutions.join(' / '));
    if (m.durationRange) facts.push(`${m.durationRange.min}–${m.durationRange.max}s`);
    else if (m.video.maxDurationSec) facts.push(`≤${m.video.maxDurationSec}s`);
    facts.push(m.images.max === 1 ? '1 image' : `1–${m.images.max} images`);
    return facts;
}

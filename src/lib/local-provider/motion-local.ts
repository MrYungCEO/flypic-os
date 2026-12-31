/**
 * Local (FlyPic Desktop) motion-swap models on the Motion Transfer surface.
 * Client-safe — pure data helpers, no server imports.
 *
 * The picker lists MOTION_MODELS (cloud) plus every `local` video model whose
 * inputSchema takes a driving video and reference images (today: Motion Swap,
 * MiniMax H3 character replacement). Its controls are rendered from that
 * schema — the online worker's advertised one when available, else the
 * built-in catalog copy — so they always match the workflow that will run.
 *
 * Schema shape (worker definition.ts / catalog.ts):
 *   { inputs: { video, referenceImages: { min, max }, prompt },
 *     <param>: { type: 'enum'|'number'|'integer'|'string'|'boolean', values?, min?, max?, default?, description? }, … }
 */

import { LOCAL_BADGE, LOCAL_PROVIDER, localHint } from './catalog';

/** Picker key prefix that marks a local model (cloud MOTION_MODELS keys never start with it). */
export const LOCAL_MOTION_KEY_PREFIX = 'local:';

export type LocalParamKind = 'enum' | 'number' | 'integer' | 'string' | 'boolean';

export interface LocalParamField {
    key: string;
    kind: LocalParamKind;
    label: string;
    values?: string[];
    min?: number;
    max?: number;
    default?: string | number | boolean;
    description?: string;
}

export interface LocalMotionModel {
    /** Picker key: `local:<modelId>`. */
    key: string;
    modelId: string;
    label: string;
    description: string | null;
    provider: typeof LOCAL_PROVIDER;
    ready: boolean;
    badge: string;
    hint: string;
    schemaSource: 'worker' | 'catalog' | null;
    images: { min: number; max: number };
    prompt: 'optional' | 'required';
    fields: LocalParamField[];
    readiness: { modelId: string; provider: typeof LOCAL_PROVIDER; type: 'video'; name: string };
}

/** Top-level schema keys that are metadata, not user parameters. */
const META_KEYS = new Set(['local', 'key', 'family', 'modes', 'inputs']);

const LABELS: Record<string, string> = {
    subject: 'Subject to replace',
    resolution: 'Resolution',
    aspect_ratio: 'Aspect ratio',
    aspectRatio: 'Aspect ratio',
    durationSeconds: 'Duration (s)',
    steps: 'Steps',
    sampler: 'Sampler',
    scheduler: 'Scheduler',
    seed: 'Seed (-1 = random)',
    keepAudio: 'Keep original audio',
};

function labelFor(key: string): string {
    if (LABELS[key]) return LABELS[key];
    const spaced = key.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2');
    return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const finite = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

/** Parameter fields of a local schema, in schema order. Unknown types are skipped. */
export function localSchemaFields(schema: Record<string, unknown> | null | undefined): LocalParamField[] {
    if (!isObj(schema)) return [];
    const out: LocalParamField[] = [];
    for (const [key, raw] of Object.entries(schema)) {
        if (META_KEYS.has(key) || !isObj(raw)) continue;
        const type = raw.type;
        if (type !== 'enum' && type !== 'number' && type !== 'integer' && type !== 'string' && type !== 'boolean') continue;
        const field: LocalParamField = { key, kind: type, label: labelFor(key) };
        if (type === 'enum') {
            if (!Array.isArray(raw.values) || !raw.values.length) continue;
            field.values = raw.values.map(String);
        }
        if (finite(raw.min) !== undefined) field.min = finite(raw.min);
        if (finite(raw.max) !== undefined) field.max = finite(raw.max);
        const d = raw.default;
        if (typeof d === 'string' || typeof d === 'number' || typeof d === 'boolean') field.default = type === 'enum' ? String(d) : d;
        if (typeof raw.description === 'string') field.description = raw.description;
        out.push(field);
    }
    return out;
}

function inputsOf(schema: Record<string, unknown> | null | undefined): Record<string, unknown> {
    return isObj(schema) && isObj(schema.inputs) ? schema.inputs : {};
}

/** A local model is a motion swap when its schema takes a driving video and reference image(s). */
export function isLocalMotionSchema(schema: Record<string, unknown> | null | undefined): boolean {
    const inputs = inputsOf(schema);
    return isObj(inputs.video) && (isObj(inputs.referenceImages) || isObj(inputs.referenceImage));
}

/** Rows from GET /api/models?type=video → the local motion models for the picker. */
export function localMotionModelsFrom(rows: readonly unknown[] | null | undefined): LocalMotionModel[] {
    const out: LocalMotionModel[] = [];
    for (const r of rows ?? []) {
        if (!isObj(r) || r.provider !== LOCAL_PROVIDER || r.type !== 'video' || typeof r.modelId !== 'string') continue;
        const schema = isObj(r.inputSchema) ? r.inputSchema : null;
        if (!isLocalMotionSchema(schema)) continue;
        const inputs = inputsOf(schema);
        const refs = isObj(inputs.referenceImages) ? inputs.referenceImages : {};
        const max = Math.max(1, Math.min(8, finite(refs.max) ?? 1));
        const min = Math.max(1, Math.min(max, finite(refs.min) ?? 1));
        const prompt = isObj(inputs.prompt) && inputs.prompt.required === true ? 'required' : 'optional';
        const label = typeof r.name === 'string' && r.name ? r.name : r.modelId;
        const ready = r.ready === true;
        out.push({
            key: `${LOCAL_MOTION_KEY_PREFIX}${r.modelId}`,
            modelId: r.modelId,
            label,
            description: typeof r.description === 'string' ? r.description : null,
            provider: LOCAL_PROVIDER,
            ready,
            badge: typeof r.badge === 'string' ? r.badge : LOCAL_BADGE,
            hint: typeof r.hint === 'string' ? r.hint : localHint(label, ready),
            schemaSource: r.schemaSource === 'worker' || r.schemaSource === 'catalog' ? r.schemaSource : null,
            images: { min, max },
            prompt,
            fields: localSchemaFields(schema),
            readiness: { modelId: r.modelId, provider: LOCAL_PROVIDER, type: 'video', name: label },
        });
    }
    return out;
}

export function isLocalMotionKey(key: string | null | undefined): boolean {
    return typeof key === 'string' && key.startsWith(LOCAL_MOTION_KEY_PREFIX);
}

export type LocalParamValues = Record<string, string | number | boolean>;

export function localParamDefaults(fields: readonly LocalParamField[]): LocalParamValues {
    const out: LocalParamValues = {};
    for (const f of fields) {
        if (f.default !== undefined) out[f.key] = f.default;
        else if (f.kind === 'enum' && f.values?.length) out[f.key] = f.values[0];
        else if (f.kind === 'boolean') out[f.key] = false;
    }
    return out;
}

/**
 * The `params` the desktop worker gets, keyed exactly as the schema names
 * them (subject, resolution, aspect_ratio, durationSeconds, steps, sampler,
 * scheduler, seed, keepAudio). Numbers are clamped to the schema range;
 * empty strings and out-of-list enum values are dropped (the worker default applies).
 */
export function localMotionParams(fields: readonly LocalParamField[], values: LocalParamValues): LocalParamValues {
    const out: LocalParamValues = {};
    for (const f of fields) {
        const raw = values[f.key];
        const v = raw === undefined || raw === '' ? f.default : raw;
        if (v === undefined) continue;
        if (f.kind === 'boolean') out[f.key] = v === true || v === 'true';
        else if (f.kind === 'number' || f.kind === 'integer') {
            let n = typeof v === 'number' ? v : Number(v);
            if (!Number.isFinite(n)) continue;
            if (f.kind === 'integer') n = Math.round(n);
            if (f.min !== undefined) n = Math.max(f.min, n);
            if (f.max !== undefined) n = Math.min(f.max, n);
            out[f.key] = n;
        } else if (f.kind === 'enum') {
            const s = String(v);
            if (f.values?.includes(s)) out[f.key] = s;
        } else {
            const s = String(v).trim();
            if (s) out[f.key] = s.slice(0, 500);
        }
    }
    return out;
}

/**
 * The Motion Transfer form (POST /api/motion-transfer) → the body
 * routeLocalGeneration expects: `video`, `referenceImages[]`, `prompt` and the
 * schema params (JSON in the `params` field). Only string/number/boolean
 * params pass through.
 */
export function localMotionBody(form: { get(k: string): unknown; getAll(k: string): unknown[] }): Record<string, unknown> {
    const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
    const refs = form.getAll('imageUrls').map(str).filter((v): v is string => !!v);
    const single = str(form.get('imageUrl'));
    if (!refs.length && single) refs.push(single);
    const params: Record<string, string | number | boolean> = {};
    const rawParams = str(form.get('params'));
    if (rawParams) {
        try {
            const parsed = JSON.parse(rawParams);
            if (isObj(parsed)) {
                for (const [k, v] of Object.entries(parsed)) {
                    if (typeof v === 'string' || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v))) params[k] = v;
                }
            }
        } catch {
            /* malformed params → worker defaults */
        }
    }
    return {
        video: str(form.get('videoUrl')),
        referenceImages: refs,
        prompt: str(form.get('prompt')),
        params,
    };
}

// ── Motion Swap length (mirror of the desktop worker's math) ────────────────
// flypic-motion-swap-h3 src/lib/local-models/motion-swap/spec.ts:
//   motionSwapDuration = clamp(min(durationSeconds, clip length), 2, 15)
//   motionSwapFrames   = seconds × 24 snapped UP to MiniMax H3's 17k+5 grid
// The same table is asserted in both repos' tests, so the cloud shows what
// the worker will render.

export const LOCAL_MOTION_LENGTH = { minSec: 2, maxSec: 15, fps: 24, frameStep: 17, frameOffset: 5, maxFrames: 362 } as const;

/** Snap a frame count UP to the 17k+5 grid (H3 align_frame_count). */
export function h3AlignFrames(n: number): number {
    let f = Math.max(LOCAL_MOTION_LENGTH.frameOffset, Math.round(n));
    while (f % LOCAL_MOTION_LENGTH.frameStep !== LOCAL_MOTION_LENGTH.frameOffset) f += 1;
    return f;
}

export interface LocalMotionLength {
    /** Seconds of the driving clip replaced (what the worker slices). */
    seconds: number;
    /** Frames H3 renders. */
    frames: number;
    /** Output length in seconds (frames / 24). */
    outputSec: number;
    requested: number;
    /** Requested length changed (clip shorter / outside 2–15s). */
    adjusted: boolean;
    message: string | null;
}

/** Effective Motion Swap length for a requested `durationSeconds` and the driving clip length. */
export function localMotionLength(requested: unknown, clipSec?: number | null): LocalMotionLength {
    const L = LOCAL_MOTION_LENGTH;
    const n = typeof requested === 'number' ? requested : typeof requested === 'string' ? Number(requested) : NaN;
    const req = Number.isFinite(n) && n > 0 ? n : 5;
    const cap = typeof clipSec === 'number' && clipSec > 0 ? clipSec : L.maxSec;
    const seconds = Math.min(L.maxSec, Math.max(L.minSec, Math.min(req, cap)));
    const frames = h3AlignFrames(Math.max(5, Math.round(seconds * L.fps)));
    const adjusted = Math.abs(seconds - req) > 0.001;
    const why = req > cap && cap < L.maxSec
        ? `your driving video is ${cap.toFixed(1)}s`
        : req > L.maxSec ? `Motion Swap replaces at most ${L.maxSec}s` : `the minimum is ${L.minSec}s`;
    return {
        seconds, frames, outputSec: frames / L.fps, requested: req, adjusted,
        message: adjusted ? `Using ${seconds.toFixed(seconds % 1 ? 1 : 0)}s: ${why}.` : null,
    };
}

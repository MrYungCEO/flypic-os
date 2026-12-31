/**
 * Video LENGTH — the ONE place a requested clip length becomes the length a
 * model will actually produce. Client-safe (no server imports): the pickers
 * (UnifiedStudio, Motion Transfer page, studio Motion dock) and the routes
 * (/api/video, /api/motion-transfer, MCP generate_video) all call
 * `resolveVideoDuration` on the same `DurationSpec`, so the range a picker
 * shows is exactly the range the server enforces.
 *
 * A spec is one of:
 *  - set:    a fixed list of lengths (Kling 5|10, Hailuo 6|10, Veo 4|6|8)
 *  - range:  any whole second in [min, max] (Wan 3.0 2–30, Seedance 1.5 2–12),
 *            `presets` are the chips the pickers show (always within range)
 *  - source: the output follows the source video (motion control, video edit)
 *            — there is no length field to send
 *  - none:   the model takes no length at all (fixed-length models)
 *
 * Reference-to-video models that budget reference + output together
 * (`combinedMaxSec`, e.g. Wan 3.0: 15s reference + 15s output ok, 15s + 27s
 * rejected) lower the effective max to `combinedMaxSec - sourceSec`.
 */

export type DurationSpec =
    | { kind: 'set'; values: readonly number[]; default: number }
    | { kind: 'range'; min: number; max: number; default: number; presets: readonly number[] }
    | { kind: 'source'; min?: number; max?: number }
    | { kind: 'none'; seconds?: number };

export interface DurationContext {
    /** Source / reference video length in seconds, when known. */
    sourceSec?: number | null;
    /** Reference + output length cap (seconds), when the model has one. */
    combinedMaxSec?: number | null;
    /** Model name for messages. */
    label?: string | null;
}

export interface ResolvedDuration {
    kind: DurationSpec['kind'];
    /** What the user asked for (parsed), or null when they didn't pick. */
    requested: number | null;
    /** Length the model will produce (null = decided by the model / unknown source). */
    seconds: number | null;
    /** Whether a `duration` field goes in the provider body. */
    send: boolean;
    /** The requested length was changed to fit the model. */
    adjusted: boolean;
    /** No valid length exists (e.g. the reference already uses the combined budget). */
    impossible: boolean;
    /** Effective bounds after the combined cap (null = unbounded / n.a.). */
    min: number | null;
    max: number | null;
    /** User-facing explanation when adjusted / impossible / following the source. */
    message: string | null;
}

/** Finite number from a number or numeric string ("10", "10s", " 6 "), else null. */
export function toDurationNumber(v: unknown): number | null {
    if (typeof v === 'number') return Number.isFinite(v) ? v : null;
    if (typeof v === 'string') {
        const n = parseFloat(v.replace(/[^0-9.+-]/g, ''));
        return Number.isFinite(n) ? n : null;
    }
    return null;
}

function clamp(n: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, n));
}

/** Nearest allowed duration (ties go to the shorter clip). */
export function snapDuration(requested: number | string | null | undefined, allowed: readonly number[]): number {
    const n = toDurationNumber(requested);
    if (n == null) return allowed[0];
    return allowed.reduce((best, d) => (Math.abs(d - n) < Math.abs(best - n) ? d : best), allowed[0]);
}

/** Integer duration clamped to [min, max] (or snapped to a fixed set); null when unset/invalid. */
export function durationIn(v: unknown, range: { min: number; max: number } | readonly number[]): number | null {
    const n = toDurationNumber(v);
    if (n == null || n <= 0) return null;
    if (Array.isArray(range)) return snapDuration(n, range as readonly number[]);
    const r = range as { min: number; max: number };
    return clamp(Math.round(n), r.min, r.max);
}

/** A range spec from {min,max} + picker presets (presets outside the range are dropped, max is always offered). */
export function rangeSpec(range: { min: number; max: number }, presets: readonly number[] = [], def?: number): DurationSpec {
    const inRange = [...new Set([...presets, range.max])].filter((p) => p >= range.min && p <= range.max).sort((a, b) => a - b);
    const d = def != null ? clamp(def, range.min, range.max) : inRange[0] ?? range.min;
    return { kind: 'range', min: range.min, max: range.max, default: d, presets: inRange.length ? inRange : [range.min] };
}

export function setSpec(values: readonly number[], def?: number): DurationSpec {
    const v = [...new Set(values)].filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
    return { kind: 'set', values: v, default: def != null && v.includes(def) ? def : v[0] };
}

const fmt = (n: number) => (Number.isInteger(n) ? `${n}` : n.toFixed(1));
const listOr = (v: readonly number[]) => (v.length <= 1 ? `${v[0]}s` : `${v.slice(0, -1).join(', ')} or ${v[v.length - 1]}s`);

/** Effective upper bound once the combined reference + output cap is applied. */
function combinedRoom(ctx: DurationContext): number {
    const src = ctx.sourceSec;
    const cap = ctx.combinedMaxSec;
    if (cap == null || src == null || !Number.isFinite(src) || src <= 0) return Infinity;
    // Whole seconds only — a 15.4s reference leaves 14s, never 14.6s.
    return Math.floor(cap - src + 1e-6);
}

function combinedWhy(ctx: DurationContext, model: string): string {
    return `your reference video is ${fmt(ctx.sourceSec!)}s and ${model} allows reference + output ≤ ${ctx.combinedMaxSec}s`;
}

/**
 * Resolve a requested length against a model's spec. Never throws: an
 * impossible request comes back with `impossible: true` + a message the route
 * returns as a 400 and the picker shows inline.
 */
export function resolveVideoDuration(spec: DurationSpec | null, requested: unknown, ctx: DurationContext = {}): ResolvedDuration {
    const req = toDurationNumber(requested);
    const reqOk = req != null && req > 0 ? req : null;
    const model = ctx.label || 'This model';
    const base = { requested: reqOk, adjusted: false, impossible: false, message: null as string | null };

    if (!spec) {
        // Unknown model contract: send what was asked (rounded), never invent a default.
        const s = reqOk != null ? Math.max(1, Math.round(reqOk)) : null;
        return { ...base, kind: 'range', seconds: s, send: s != null, min: null, max: null, adjusted: s != null && s !== reqOk };
    }

    if (spec.kind === 'source') {
        const src = ctx.sourceSec != null && ctx.sourceSec > 0 ? ctx.sourceSec : null;
        const seconds = src != null ? (spec.max != null ? Math.min(src, spec.max) : src) : null;
        const adjusted = reqOk != null && seconds != null && Math.abs(reqOk - seconds) >= 0.5;
        return {
            ...base, kind: 'source', seconds, send: false, adjusted,
            min: spec.min ?? null, max: spec.max ?? null,
            message: seconds != null
                ? `Length follows the source video (${fmt(seconds)}s)${adjusted ? ` — ${model} has no length setting, so ${fmt(reqOk!)}s isn't used.` : '.'}`
                : 'Length follows the source video.',
        };
    }

    if (spec.kind === 'none') {
        const seconds = spec.seconds ?? null;
        const adjusted = reqOk != null && (seconds == null || Math.abs(reqOk - seconds) >= 0.5);
        return {
            ...base, kind: 'none', seconds, send: false, adjusted, min: seconds, max: seconds,
            message: adjusted
                ? `${model} has a fixed clip length${seconds != null ? ` (${fmt(seconds)}s)` : ''} — ${fmt(reqOk!)}s can't be chosen.`
                : seconds != null ? `Fixed ${fmt(seconds)}s clip.` : null,
        };
    }

    const room = combinedRoom(ctx);
    if (spec.kind === 'set') {
        const allowed = spec.values.filter((v) => v <= room);
        if (!allowed.length) {
            return {
                ...base, kind: 'set', seconds: null, send: false, impossible: true, min: null, max: null,
                message: `Can't generate: ${combinedWhy(ctx, model)}, and its shortest clip is ${spec.values[0]}s. Trim the reference to ${Math.max(0, ctx.combinedMaxSec! - spec.values[0])}s or less.`,
            };
        }
        const seconds = snapDuration(reqOk ?? spec.default, allowed);
        const adjusted = reqOk != null && seconds !== reqOk;
        const capped = allowed.length < spec.values.length;
        return {
            ...base, kind: 'set', seconds, send: true, adjusted,
            min: allowed[0], max: allowed[allowed.length - 1],
            message: adjusted
                ? capped && reqOk! > allowed[allowed.length - 1]
                    ? `Using ${seconds}s: ${combinedWhy(ctx, model)}.`
                    : `${model} makes ${listOr(spec.values)} clips — using ${seconds}s instead of ${fmt(reqOk!)}s.`
                : null,
        };
    }

    // range
    const hi = Math.min(spec.max, room);
    if (hi < spec.min) {
        return {
            ...base, kind: 'range', seconds: null, send: false, impossible: true, min: spec.min, max: null,
            message: `Can't generate: ${combinedWhy(ctx, model)} and needs at least ${spec.min}s of output. Trim the reference to ${Math.max(0, ctx.combinedMaxSec! - spec.min)}s or less.`,
        };
    }
    const seconds = durationIn(reqOk ?? spec.default, { min: spec.min, max: hi })!;
    const adjusted = reqOk != null && seconds !== reqOk;
    return {
        ...base, kind: 'range', seconds, send: true, adjusted, min: spec.min, max: hi,
        message: adjusted
            ? hi < spec.max && reqOk! > hi
                ? `Using ${seconds}s: ${combinedWhy(ctx, model)}.`
                : `${model} makes ${spec.min}–${spec.max}s clips — using ${seconds}s instead of ${fmt(reqOk!)}s.`
            : null,
    };
}

/** The length chips a picker shows (respecting the combined cap). Empty for source/none specs. */
export function durationChoices(spec: DurationSpec | null, ctx: DurationContext = {}): number[] {
    if (!spec) return [];
    const room = combinedRoom(ctx);
    if (spec.kind === 'set') return spec.values.filter((v) => v <= room);
    if (spec.kind === 'range') {
        const hi = Math.min(spec.max, room);
        if (hi < spec.min) return [];
        const out = spec.presets.filter((p) => p <= hi);
        if (!out.includes(hi) && (!out.length || hi > out[out.length - 1])) out.push(hi);
        return out;
    }
    return [];
}

/** "5 or 10s" · "2–30s" · "follows source" — a one-liner for picker badges. */
export function describeDuration(spec: DurationSpec | null, ctx: DurationContext = {}): string | null {
    if (!spec) return null;
    if (spec.kind === 'source') return spec.max != null ? `follows source (≤${spec.max}s)` : 'follows source';
    if (spec.kind === 'none') return spec.seconds != null ? `fixed ${spec.seconds}s` : 'fixed length';
    const r = resolveVideoDuration(spec, null, ctx);
    if (r.impossible) return 'reference too long';
    if (spec.kind === 'set') return listOr(durationChoices(spec, ctx));
    return `${spec.min}–${r.max}s`;
}

// ── Schema (AiModel.inputSchema.duration) <-> spec ──────────────────────────

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const nums = (v: unknown): number[] =>
    Array.isArray(v) ? v.map(toDurationNumber).filter((n): n is number => n != null && n > 0) : [];

/**
 * `inputSchema.duration` → spec. Accepts every shape stored in AiModel rows /
 * advertised by local workers:
 *  - { type:'enum', values, default }                     → set
 *  - { type:'enum', mode:'range', min, max, values }      → range (values = presets)
 *  - { type:'integer'|'number', min|minimum, max|maximum } → range
 *  - { mode:'source', min?, max? }                         → source
 *  - { mode:'none', seconds? }                             → none
 * Returns null when there is no duration entry (unknown contract).
 */
export function durationSpecFromSchema(schema: unknown): DurationSpec | null {
    if (!isObj(schema) || !isObj(schema.duration)) return null;
    const d = schema.duration;
    const def = toDurationNumber(d.default) ?? undefined;
    if (d.mode === 'source') {
        return { kind: 'source', ...(toDurationNumber(d.min) != null ? { min: toDurationNumber(d.min)! } : {}), ...(toDurationNumber(d.max) != null ? { max: toDurationNumber(d.max)! } : {}) };
    }
    if (d.mode === 'none') return { kind: 'none', ...(toDurationNumber(d.seconds) != null ? { seconds: toDurationNumber(d.seconds)! } : {}) };
    const min = toDurationNumber(d.min ?? d.minimum);
    const max = toDurationNumber(d.max ?? d.maximum);
    if (min != null && max != null && max >= min && (d.mode === 'range' || d.type === 'integer' || d.type === 'number')) {
        return rangeSpec({ min: Math.max(1, min), max }, nums(d.values), def);
    }
    const values = nums(d.values);
    if (values.length) return setSpec(values, def);
    return null;
}

/** JSON-safe `inputSchema.duration` entry (storable in AiModel.inputSchema). */
export type DurationSchema = { [key: string]: string | number | number[] };

/** spec → `inputSchema.duration` (keeps `values` + `default` for older pickers). */
export function durationSchemaOf(spec: DurationSpec, extra: { combinedMaxSec?: number | null } = {}): DurationSchema {
    const combined: DurationSchema = extra.combinedMaxSec != null ? { combinedMaxSec: extra.combinedMaxSec } : {};
    switch (spec.kind) {
        case 'set':
            return { type: 'enum', values: [...spec.values], default: spec.default, ...combined };
        case 'range':
            return { type: 'enum', mode: 'range', min: spec.min, max: spec.max, step: 1, values: [...spec.presets], default: spec.default, ...combined };
        case 'source':
            return { mode: 'source', ...(spec.min != null ? { min: spec.min } : {}), ...(spec.max != null ? { max: spec.max } : {}) };
        case 'none':
            return { mode: 'none', ...(spec.seconds != null ? { seconds: spec.seconds } : {}) };
    }
}

/** `combinedMaxSec` carried on a schema (duration entry or the video capability). */
export function combinedMaxFromSchema(schema: unknown): number | null {
    if (!isObj(schema)) return null;
    const fromDur = isObj(schema.duration) ? toDurationNumber(schema.duration.combinedMaxSec) : null;
    const fromVideo = isObj(schema.video) ? toDurationNumber(schema.video.combinedMaxSec) : null;
    return fromDur ?? fromVideo ?? null;
}

// ── Replicate / Atlas contracts (code beats stale DB rows) ──────────────────
// Taken from each model's https://replicate.com/<owner>/<name>/api/schema
// (fetched 2026-10-04). Several live AiModel rows disagree with the real
// schema (e.g. wan-2.5 fast listed 15s, which the API rejects).

const RS = (m: string) => `https://replicate.com/${m}/api/schema`;

export const KNOWN_VIDEO_DURATIONS: Readonly<Record<string, { spec: DurationSpec; evidence: string }>> = {
    'google/veo-3': { spec: setSpec([4, 6, 8], 8), evidence: RS('google/veo-3') },
    'kwaivgi/kling-v3-video': { spec: rangeSpec({ min: 3, max: 15 }, [5, 10], 5), evidence: RS('kwaivgi/kling-v3-video') },
    'kwaivgi/kling-v2.6': { spec: setSpec([5, 10], 5), evidence: RS('kwaivgi/kling-v2.6') },
    // No duration field: output follows the motion video (≤10s image orientation, ≤30s video orientation).
    'kwaivgi/kling-v2.6-motion-control': { spec: { kind: 'source', min: 3, max: 30 }, evidence: RS('kwaivgi/kling-v2.6-motion-control') },
    // No duration field in the schema. VERIFY: the clip length it returns (~6s).
    'minimax/video-01': { spec: { kind: 'none' }, evidence: RS('minimax/video-01') },
    'wan-video/wan-2.5-i2v-fast': { spec: setSpec([5, 10], 5), evidence: RS('wan-video/wan-2.5-i2v-fast') },
    'wan-video/wan-2.5-t2v-fast': { spec: setSpec([5, 10], 5), evidence: RS('wan-video/wan-2.5-t2v-fast') },
    'wan-video/wan2.6-i2v-flash': { spec: setSpec([5, 10, 15], 5), evidence: RS('wan-video/wan2.6-i2v-flash') },
    'bytedance/seedance-1.5-pro': { spec: rangeSpec({ min: 2, max: 12 }, [5, 8, 10], 5), evidence: RS('bytedance/seedance-1.5-pro') },
    // Schema: minimum -1 (= "intelligent" length), maximum 15. VERIFY: real lower bound for explicit lengths (4 used, as Higgsfield's Seedance 2.0).
    'bytedance/seedance-2.0': { spec: rangeSpec({ min: 4, max: 15 }, [5, 10], 5), evidence: RS('bytedance/seedance-2.0') },
    'bytedance/seedance-2.0-fast': { spec: rangeSpec({ min: 4, max: 15 }, [5, 10], 5), evidence: RS('bytedance/seedance-2.0-fast') },
    'xai/grok-imagine-video': { spec: rangeSpec({ min: 1, max: 15 }, [5, 8, 10], 5), evidence: RS('xai/grok-imagine-video') },
    // VERIFY: schema page did not expose the input schema; [5, 9] is the live AiModel row.
    'luma/ray': { spec: setSpec([5, 9], 5), evidence: 'AiModel row (VERIFY)' },
};

/** The spec for a model: code contract first, then the stored schema; null = unknown. */
export function videoDurationSpecFor(model: { modelId?: string | null; inputSchema?: unknown } | null | undefined): DurationSpec | null {
    const known = model?.modelId ? KNOWN_VIDEO_DURATIONS[model.modelId] : undefined;
    if (known) return known.spec;
    return durationSpecFromSchema(model?.inputSchema);
}

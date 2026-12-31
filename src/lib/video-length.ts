/**
 * Per-model video length contract — what the pickers render and what the
 * generate routes enforce, from the SAME function. Client-safe.
 *
 *   videoLengthContract(model)  → { spec, combinedMaxSec, label }
 *   resolveModelVideoLength(model, requested, { sourceSec })
 *                               → the effective length (+ adjusted / impossible message)
 *
 * Source of truth, in order: the Higgsfield catalog (higgsfieldDurationSpec),
 * the code contracts for Replicate models (KNOWN_VIDEO_DURATIONS), then the
 * stored AiModel.inputSchema.duration (local worker adverts land here too).
 */
import { getHiggsfieldModel, higgsfieldDurationSpec } from './higgsfield-catalog';
import { videoInputFor } from './video-input';
import {
    combinedMaxFromSchema,
    durationSchemaOf,
    resolveVideoDuration,
    videoDurationSpecFor,
    type DurationSpec,
    type ResolvedDuration,
} from './video-duration';

export interface VideoLengthModel {
    modelId?: string | null;
    name?: string | null;
    provider?: string | null;
    inputSchema?: unknown;
}

export interface VideoLengthContract {
    spec: DurationSpec | null;
    combinedMaxSec: number | null;
    label: string;
}

export function videoLengthContract(model: VideoLengthModel | null | undefined): VideoLengthContract {
    const id = model?.modelId ?? null;
    const hf = id && id.startsWith('higgsfield/') ? getHiggsfieldModel(id) : null;
    const spec = hf ? higgsfieldDurationSpec(hf) : videoDurationSpecFor(model);
    const cap = videoInputFor(model ?? null);
    const combinedMaxSec = (hf?.videoInput?.combinedMaxSec ?? cap?.combinedMaxSec ?? combinedMaxFromSchema(model?.inputSchema)) ?? null;
    return { spec, combinedMaxSec, label: model?.name || hf?.name || id || 'This model' };
}

export function resolveModelVideoLength(
    model: VideoLengthModel | null | undefined,
    requested: unknown,
    ctx: { sourceSec?: number | null } = {}
): ResolvedDuration & { contract: VideoLengthContract } {
    const contract = videoLengthContract(model);
    const r = resolveVideoDuration(contract.spec, requested, {
        sourceSec: ctx.sourceSec ?? null,
        combinedMaxSec: contract.combinedMaxSec,
        label: contract.label,
    });
    return { ...r, contract };
}

/** `inputSchema` with the duration entry replaced by the real contract (for /api/models + MCP list_models). */
export function withVideoLengthSchema<T extends VideoLengthModel & { type?: string | null }>(row: T): T {
    if (row.type && row.type !== 'video') return row;
    const { spec, combinedMaxSec } = videoLengthContract(row);
    if (!spec) return row;
    const schema = row.inputSchema && typeof row.inputSchema === 'object' && !Array.isArray(row.inputSchema)
        ? (row.inputSchema as Record<string, unknown>)
        : {};
    return { ...row, inputSchema: { ...schema, duration: durationSchemaOf(spec, { combinedMaxSec }) } };
}

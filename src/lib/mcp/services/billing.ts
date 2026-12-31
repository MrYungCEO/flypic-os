/**
 * Cost-estimate helper for MCP. FlyPic itself charges nothing per generation —
 * every model runs on the user's own provider key — so this only reports the
 * approximate amount the provider will bill the user directly, and whether the
 * user's plan lets them run the model. Takes an already-resolved userId.
 */

import { estimateImageCost, estimateVideoCost } from '@/lib/billingUtils';

export type CostEstimate = {
    /** Always 'unlimited': FlyPic does not meter usage. */
    usage: 'unlimited';
    note: string;
    estimatedProviderCostUsd: number;
    canProceed: boolean;
    blockReason?: string;
    model: { id: string; modelId: string; name: string; type: string; tier?: string | null } | null;
};

export async function getCostEstimate(opts: {
    userId: string;
    modelId: string;
    mediaType: 'image' | 'video';
    durationSeconds?: number;
}): Promise<CostEstimate> {
    const result = opts.mediaType === 'video'
        ? await estimateVideoCost(opts.userId, opts.modelId, Math.max(1, opts.durationSeconds ?? 5))
        : await estimateImageCost(opts.userId, opts.modelId);

    const m = result.model as unknown as
        | { id?: string; modelId?: string; name?: string; type?: string; tier?: string | null }
        | undefined;

    return {
        usage: 'unlimited',
        note: 'FlyPic does not charge per generation. The estimate is roughly what your AI provider bills you directly on your own key.',
        estimatedProviderCostUsd: result.estimatedProviderCost,
        canProceed: result.canProceed,
        blockReason: result.blockReason,
        model: m
            ? {
                  id: m.id ?? '',
                  modelId: m.modelId ?? opts.modelId,
                  name: m.name ?? opts.modelId,
                  type: m.type ?? opts.mediaType,
                  tier: m.tier ?? null,
              }
            : null,
    };
}

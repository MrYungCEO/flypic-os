/**
 * Handoff for callers that still wait inline (MCP tools, visual workflows,
 * the image generation worker): when OUR wait ends while the provider is
 * still running the (billed) job, adopt the request as a durable provider job
 * instead of dropping it. Never resubmits.
 */

import { isHiggsfieldWaitTimeout } from '@/lib/higgsfield';
import { adoptProviderRequest, type ProviderJobOutput, type ProviderJobDeps } from './service';
import type { ProviderJobKind } from './config';

export function handoffMessage(providerName: string, requestId: string, jobId: string): string {
    return `${providerName} is still working on this (request ${requestId}). We stopped waiting here but did NOT resubmit it — it will be saved to your feed automatically when it finishes (job ${jobId}).`;
}

/** If `err` is our Higgsfield wait running out, adopt the request and return a user-facing message. */
export async function handoffHiggsfieldTimeout(
    err: unknown,
    ctx: { userId: string; modelId: string; kind: ProviderJobKind; label?: string; output: ProviderJobOutput; deps?: Partial<ProviderJobDeps> }
): Promise<{ jobId: string; requestId: string; message: string } | null> {
    if (!isHiggsfieldWaitTimeout(err)) return null;
    try {
        const { jobId } = await adoptProviderRequest(
            {
                userId: ctx.userId,
                provider: 'higgsfield',
                modelId: ctx.modelId,
                kind: ctx.kind,
                keySource: 'byok',
                requestId: err.requestId,
                statusUrl: err.statusUrl,
                submittedAt: err.submittedAt,
                attempts: err.attempt ?? 1,
                origin: 'handoff',
                params: { submitModelId: err.modelId ?? ctx.modelId, input: err.input ?? {}, label: ctx.label, output: ctx.output },
            },
            ctx.deps
        );
        return { jobId, requestId: err.requestId, message: handoffMessage('Higgsfield', err.requestId, jobId) };
    } catch (e) {
        console.error(`[provider-jobs] handoff of Higgsfield request ${err.requestId} failed:`, e);
        return null;
    }
}

/** Replicate's waitForPrediction throws a plain "Prediction timed out" — adopt the prediction. */
export async function handoffReplicateTimeout(
    err: unknown,
    ctx: { userId: string; predictionId: string; modelId: string; submitModelId: string; input: Record<string, unknown>; kind: ProviderJobKind; label?: string; output: ProviderJobOutput; submittedAt?: number; deps?: Partial<ProviderJobDeps> }
): Promise<{ jobId: string; requestId: string; message: string } | null> {
    if (!/timed out/i.test((err as Error)?.message ?? '')) return null;
    try {
        const { jobId } = await adoptProviderRequest(
            {
                userId: ctx.userId,
                provider: 'replicate',
                modelId: ctx.modelId,
                kind: ctx.kind,
                keySource: 'byok',
                requestId: ctx.predictionId,
                submittedAt: ctx.submittedAt,
                origin: 'handoff',
                params: { submitModelId: ctx.submitModelId, input: ctx.input, label: ctx.label, output: ctx.output },
            },
            ctx.deps
        );
        return { jobId, requestId: ctx.predictionId, message: handoffMessage('Replicate', ctx.predictionId, jobId) };
    } catch (e) {
        console.error(`[provider-jobs] handoff of Replicate prediction ${ctx.predictionId} failed:`, e);
        return null;
    }
}

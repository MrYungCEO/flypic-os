/**
 * Service-layer wrapper for image generation. Mirrors POST /api/generate but
 * skips the Clerk auth dance — callers pass an already-resolved userId/email
 * (the MCP route does this after `resolveApiToken`).
 *
 * Every code path runs through the same enqueueGeneration → runJob → drain
 * pipeline that the studio uses, so credits, rate limits, and quotas are
 * enforced identically.
 */

import { prisma } from '@/lib/db';
import { enqueueGeneration } from '@/lib/queue/enqueue';
import { runJob } from '@/lib/queue/worker';
import { drainUserQueue } from '@/lib/queue/drain';
import type { GenerationParams } from '@/lib/ai-generation';
import { resolveJobKeySource } from '@/lib/byok/job-source';
import { providerSetupMessage } from '@/lib/byok/policy';
import { getDefaultModelId } from '@/lib/ai-generation';
import { checkReferenceSupport, collectReferenceImages, type ReferenceNotSupported } from '@/lib/model-capabilities';
import { listModels } from './queries';

export interface GenerateInput {
    userId: string;
    userEmail: string;
    prompt: string;
    action?: GenerationParams['action'];
    model?: string;
    aspectRatio?: string;
    quality?: GenerationParams['quality'];
    images?: string[];
    referenceImages?: string[];
    image?: string;
    count?: number;
}

export type GenerateResult =
    | { kind: 'queued'; jobId: string; position: number }
    | { kind: 'rate_limited'; retryAfterSec: number; perMinute: number }
    | { kind: 'failed'; jobId: string; error: string; code?: string }
    | ({ kind: 'reference_not_supported' } & ReferenceNotSupported)
    | { kind: 'image'; jobId: string; imageUrl: string; creditsUsed: number }
    | { kind: 'text'; jobId: string; text: string; creditsUsed: number };

/** Run the same flow as the /api/generate POST handler, sans Clerk. */
export async function runImageGeneration(input: GenerateInput): Promise<GenerateResult> {
    const dbUser = await prisma.user.findUnique({
        where: { id: input.userId },
        select: { credits: true, subscriptionStatus: true },
    });
    if (!dbUser) throw new Error('User not found');
    // `local` models run on the user's FlyPic Desktop (free, no key): queue a
    // durable job (poll_job) or tell the agent to have the user open the app.
    if (input.model) {
        const { routeLocalGeneration } = await import('@/lib/local-provider/route');
        const local = await routeLocalGeneration({
            userId: input.userId,
            modelId: input.model,
            body: { prompt: input.prompt, aspectRatio: input.aspectRatio, referenceImages: input.referenceImages, image: input.image, count: input.count },
        });
        if (local) {
            if (local.status === 202) return { kind: 'queued', jobId: String(local.body.jobId), position: 0 };
            return { kind: 'failed', jobId: '', error: String(local.body.error), code: typeof local.body.code === 'string' ? local.body.code : undefined };
        }
    }
    // References on a text-only model would be silently ignored — refuse up
    // front (before the key gate, any job or provider call) with the models
    // that would actually use them.
    const refusal = await referenceRefusal(input);
    if (refusal) return { kind: 'reference_not_supported', ...refusal };
    // Pure BYOK: runs on the user's own provider key or not at all.
    const keyInfo = await resolveJobKeySource(input.userId, input.model, 'openrouter');
    if (keyInfo.source !== 'byok') {
        return { kind: 'failed', jobId: '', error: providerSetupMessage(keyInfo.provider) + ' Add it in FlyPic → Connect your AI.' };
    }

    const action: GenerationParams['action'] = input.action ?? 'generate';

    const params: GenerationParams = {
        action,
        prompt: input.prompt,
        model: input.model,
        image: input.image,
        images: input.images,
        referenceImages: input.referenceImages,
        aspectRatio: input.aspectRatio,
        count: input.count,
        quality: input.quality,
    };

    const jobType =
        action === 'storyboard' ? 'storyboard'
        : action === 'text' || action === 'enhance' || action === 'adjust' ? 'text'
        : 'image';

    const enq = await enqueueGeneration({
        userId: input.userId,
        planTier: dbUser.subscriptionStatus,
        modelId: params.model ?? 'default',
        type: jobType,
        params,
        creditsReserved: 0,
        provider: keyInfo.rawProvider,
        keySource: keyInfo.source,
    });

    if (enq.kind === 'rate_limited') {
        return { kind: 'rate_limited', retryAfterSec: enq.retryAfterSec, perMinute: enq.perMinute };
    }

    if (enq.kind === 'queued') {
        // Best-effort drain so we don't sit waiting on the cron — but don't
        // block the response on it.
        drainUserQueue(input.userId).catch(() => {});
        return { kind: 'queued', jobId: enq.jobId, position: enq.position };
    }

    // Inline path — execute, then drain other queued work for this user.
    await runJob(enq.jobId, { params, userEmail: input.userEmail });
    drainUserQueue(input.userId).catch(() => {});

    const job = await prisma.job.findUnique({ where: { id: enq.jobId } });
    if (!job || job.status === 'failed') {
        return {
            kind: 'failed',
            jobId: enq.jobId,
            error: job?.error || 'Generation failed',
            code: job?.errorCode ?? undefined,
        };
    }

    if (job.resultUrl) {
        return {
            kind: 'image',
            jobId: enq.jobId,
            imageUrl: job.resultUrl,
            creditsUsed: job.creditsCharged ?? 0,
        };
    }
    if (job.resultText) {
        return {
            kind: 'text',
            jobId: enq.jobId,
            text: job.resultText,
            creditsUsed: job.creditsCharged ?? 0,
        };
    }
    return {
        kind: 'failed',
        jobId: enq.jobId,
        error: 'Generation completed but produced no result',
    };
}

/**
 * The structured reference-not-supported hint when the request carries
 * reference/source images but the target model (explicit or the configured
 * default) can't use them; null otherwise.
 */
export async function referenceRefusal(input: Pick<GenerateInput, 'userId' | 'model' | 'image' | 'images' | 'referenceImages'>): Promise<ReferenceNotSupported | null> {
    const references = collectReferenceImages(input);
    if (!references.length) return null;
    const modelId = input.model || (await getDefaultModelId('image'));
    const row = await prisma.aiModel.findUnique({ where: { modelId }, select: { provider: true } }).catch(() => null);
    const quick = checkReferenceSupport({ modelId, provider: row?.provider, references });
    if (!quick) return null;
    // List the user's real reference-capable image models for the hint.
    const capable = (await listModels('image', { userId: input.userId }).catch(() => []))
        .filter((m) => m.acceptsReference)
        .map((m) => ({ modelId: m.modelId, name: m.name, maxReferences: m.maxReferences }));
    return checkReferenceSupport({ modelId, provider: row?.provider, references, capableModels: capable });
}

/** Poll a previously-queued job to completion. Used for the queued branch. */
export async function pollJob(jobId: string, opts: { timeoutMs?: number; pollMs?: number } = {}): Promise<{
    status: 'queued' | 'running' | 'succeeded' | 'failed' | 'unknown';
    imageUrl?: string;
    text?: string;
    error?: string;
    creditsUsed?: number;
}> {
    const timeoutMs = opts.timeoutMs ?? 60_000;
    const pollMs = opts.pollMs ?? 1500;
    const start = Date.now();

    while (Date.now() - start < timeoutMs) {
        const job = await prisma.job.findUnique({ where: { id: jobId } });
        if (!job) return { status: 'unknown' };
        if (job.status === 'succeeded' || job.status === 'failed') {
            return {
                status: job.status,
                imageUrl: job.resultUrl ?? undefined,
                text: job.resultText ?? undefined,
                error: job.error ?? undefined,
                creditsUsed: job.creditsCharged ?? undefined,
            };
        }
        await new Promise((r) => setTimeout(r, pollMs));
    }
    return { status: 'queued' };
}

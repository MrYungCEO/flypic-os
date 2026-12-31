/**
 * Generation-job lifecycle helpers for MCP. These wrap the same queue
 * primitives the studio uses (`enqueueGeneration` / `drainUserQueue`) plus
 * direct, ownership-scoped reads/writes of the `Job` table. Every function
 * takes an already-resolved `userId` (from the bearer token in /api/mcp) and
 * refuses to touch rows owned by anyone else.
 */

import { prisma } from '@/lib/db';
import { enqueueGeneration } from '@/lib/queue/enqueue';
import { runJob } from '@/lib/queue/worker';
import { drainUserQueue } from '@/lib/queue/drain';
import type { GenerationParams } from '@/lib/ai-generation';

const JOB_SELECT = {
    id: true,
    type: true,
    modelId: true,
    provider: true,
    status: true,
    priority: true,
    creditsReserved: true,
    creditsCharged: true,
    resultUrl: true,
    resultText: true,
    error: true,
    errorCode: true,
    attempts: true,
    createdAt: true,
    startedAt: true,
    finishedAt: true,
} as const;

function serializeJob(j: {
    createdAt: Date;
    startedAt: Date | null;
    finishedAt: Date | null;
    [k: string]: unknown;
}) {
    return {
        ...j,
        createdAt: j.createdAt.toISOString(),
        startedAt: j.startedAt ? j.startedAt.toISOString() : null,
        finishedAt: j.finishedAt ? j.finishedAt.toISOString() : null,
    };
}

export async function getJob(opts: { userId: string; jobId: string }) {
    const job = await prisma.job.findFirst({
        where: { id: opts.jobId, userId: opts.userId },
        select: JOB_SELECT,
    });
    return job ? serializeJob(job) : null;
}

export async function listJobs(opts: {
    userId: string;
    status?: string | null;
    limit?: number;
}) {
    const limit = Math.min(Math.max(opts.limit ?? 20, 1), 100);
    const where: Record<string, unknown> = { userId: opts.userId };
    if (opts.status) where.status = opts.status;
    const rows = await prisma.job.findMany({
        where: where as any,
        orderBy: { createdAt: 'desc' },
        take: limit,
        select: JOB_SELECT,
    });
    return { jobs: rows.map(serializeJob) };
}

export type CancelJobResult =
    | { kind: 'cancelled'; jobId: string }
    | { kind: 'not_found' }
    | { kind: 'not_cancellable'; status: string };

/**
 * Cancel a queued or running job. Finished jobs (succeeded/failed/cancelled)
 * can't be cancelled. We only flip the row's status — the worker checks status
 * defensively, and a zombie sweep eventually frees any slot.
 */
export async function cancelJob(opts: { userId: string; jobId: string }): Promise<CancelJobResult> {
    const job = await prisma.job.findFirst({
        where: { id: opts.jobId, userId: opts.userId },
        select: { id: true, status: true },
    });
    if (!job) return { kind: 'not_found' };
    if (job.status !== 'queued' && job.status !== 'running') {
        return { kind: 'not_cancellable', status: job.status };
    }
    await prisma.job.update({
        where: { id: job.id },
        data: { status: 'cancelled', error: 'Cancelled via MCP', finishedAt: new Date() },
    });
    return { kind: 'cancelled', jobId: job.id };
}

export type RetryJobResult =
    | { kind: 'requeued'; jobId: string; position?: number; inline?: boolean }
    | { kind: 'not_found' }
    | { kind: 'rate_limited'; retryAfterSec: number; perMinute: number }
    | { kind: 'no_params' };

/**
 * Re-run a finished (failed/cancelled) job by re-enqueueing its original
 * params through the same pipeline. Returns the new job id. Mirrors how the
 * studio's "retry" button behaves — a fresh Job row, not an in-place reset.
 */
export async function retryJob(opts: { userId: string; jobId: string; userEmail: string }): Promise<RetryJobResult> {
    const job = await prisma.job.findFirst({
        where: { id: opts.jobId, userId: opts.userId },
        select: { id: true, type: true, modelId: true, params: true },
    });
    if (!job) return { kind: 'not_found' };
    if (!job.params) return { kind: 'no_params' };

    const dbUser = await prisma.user.findUnique({
        where: { id: opts.userId },
        select: { subscriptionStatus: true },
    });

    const params = job.params as unknown as GenerationParams;
    const enq = await enqueueGeneration({
        userId: opts.userId,
        planTier: dbUser?.subscriptionStatus,
        modelId: job.modelId,
        type: job.type,
        params,
        creditsReserved: 0,
    });

    if (enq.kind === 'rate_limited') {
        return { kind: 'rate_limited', retryAfterSec: enq.retryAfterSec, perMinute: enq.perMinute };
    }
    if (enq.kind === 'queued') {
        drainUserQueue(opts.userId).catch(() => {});
        return { kind: 'requeued', jobId: enq.jobId, position: enq.position };
    }
    // inline — execute now, then drain anything else queued for the user.
    await runJob(enq.jobId, { params, userEmail: opts.userEmail });
    drainUserQueue(opts.userId).catch(() => {});
    return { kind: 'requeued', jobId: enq.jobId, inline: true };
}

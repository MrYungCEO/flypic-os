import { prisma } from '@/lib/db';
import { getPlanLimits } from './plan-limits';
import type { GenerationParams } from '@/lib/ai-generation';

const ZOMBIE_RUNNING_MS = 360_000;

export interface EnqueueInput {
  userId: string;
  planTier: string | null | undefined;
  modelId: string;
  type: string;                // 'image' | 'text' | 'storyboard' | ...
  params: GenerationParams;
  creditsReserved: number;     // for the Job row; actual charge happens inside generateContent
  provider?: string;           // provider the model routes to (default 'openrouter')
  keySource?: 'byok' | 'platform' | 'none'; // whose key will run it (worker overwrites with the actual source)
}

export type EnqueueResult =
  | { kind: 'inline'; jobId: string }
  | { kind: 'queued'; jobId: string; position: number }
  | { kind: 'rate_limited'; retryAfterSec: number; perMinute: number };

/**
 * Decide whether a new generation runs immediately or goes to the queue,
 * and persist a Job row in the chosen state.
 *
 * - Rejects if the user is over their per-minute cap.
 * - Runs inline (status=running) if under concurrency cap.
 * - Queues (status=queued) otherwise; caller should return 202 and let the
 *   drainer pick it up.
 *
 * Note: the concurrency check is optimistic — two simultaneous requests from
 * the same user can both observe `inFlight < cap` and both run. For per-plan
 * rate limiting (where a small overshoot is harmless) this is intentional; we
 * trade perfect enforcement for simplicity and avoiding serializable-isolation
 * transactions on every request.
 */
export async function enqueueGeneration(input: EnqueueInput): Promise<EnqueueResult> {
  const limits = getPlanLimits(input.planTier);

  // Free zombie slots before counting — otherwise a function-timeout
  // leftover blocks this user indefinitely.
  const zombieCutoff = new Date(Date.now() - ZOMBIE_RUNNING_MS);
  await prisma.job.updateMany({
    where: {
      userId: input.userId,
      status: 'running',
      OR: [
        { startedAt: { lt: zombieCutoff } },
        { startedAt: null, createdAt: { lt: zombieCutoff } },
      ],
    },
    data: { status: 'failed', error: 'Worker timed out (zombie swept)', finishedAt: new Date() },
  });

  // Per-minute rate limit — rolling 60s window
  const oneMinAgo = new Date(Date.now() - 60_000);
  const recentCount = await prisma.job.count({
    where: { userId: input.userId, createdAt: { gte: oneMinAgo } },
  });
  if (recentCount >= limits.perMinute) {
    return { kind: 'rate_limited', retryAfterSec: 60, perMinute: limits.perMinute };
  }

  // Concurrency check — count in-flight (queued + running)
  const inFlight = await prisma.job.count({
    where: { userId: input.userId, status: { in: ['queued', 'running'] } },
  });

  const runNow = inFlight < limits.concurrency;
  const status = runNow ? 'running' : 'queued';

  const job = await prisma.job.create({
    data: {
      userId: input.userId,
      provider: input.provider ?? 'openrouter',
      keySource: input.keySource && input.keySource !== 'none' ? input.keySource : null,
      modelId: input.modelId,
      type: input.type,
      status,
      priority: limits.priority,
      params: input.params as any,
      creditsReserved: input.creditsReserved,
      startedAt: runNow ? new Date() : null,
    },
    select: { id: true, createdAt: true },
  });

  if (runNow) {
    return { kind: 'inline', jobId: job.id };
  }

  // Approximate queue position for UX — jobs ahead of this one across all users
  // with equal-or-higher priority (desc) and earlier createdAt.
  const ahead = await prisma.job.count({
    where: {
      status: 'queued',
      OR: [
        { priority: { gt: limits.priority } },
        { priority: limits.priority, createdAt: { lt: job.createdAt } },
      ],
    },
  });

  return { kind: 'queued', jobId: job.id, position: ahead + 1 };
}

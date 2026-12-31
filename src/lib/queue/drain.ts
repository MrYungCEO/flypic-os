import { prisma } from '@/lib/db';
import { getPlanLimits } from './plan-limits';
import { runJob } from './worker';

/** Global safety cap so a single drain invocation can't run forever. */
const DRAIN_BUDGET_MS = 240_000; // leave 60s under the 300s function limit

/**
 * A `running` job older than this is a zombie — the Vercel function that
 * owned it timed out or crashed before it could mark the job done. We mark
 * it failed so its concurrency slot frees up.
 *
 * Generations have a 300s function budget, so we use 360s to give a bit of
 * slack for clock skew.
 */
const ZOMBIE_RUNNING_MS = 360_000;

/**
 * Any `queued` job older than this is abandoned — likely from a deploy /
 * schema change or an old code path that no longer processes it. Fail rather
 * than keep occupying concurrency counters forever.
 */
const ZOMBIE_QUEUED_MS = 60 * 60_000; // 1 hour

async function sweepZombies(userId?: string): Promise<number> {
  const now = new Date();
  const runningCutoff = new Date(now.getTime() - ZOMBIE_RUNNING_MS);
  const queuedCutoff = new Date(now.getTime() - ZOMBIE_QUEUED_MS);

  const runningSwept = await prisma.job.updateMany({
    where: {
      ...(userId ? { userId } : {}),
      status: 'running',
      // Either `startedAt` is old OR it was never set (legacy/racey) and the
      // row itself is old — either way it's a zombie.
      OR: [
        { startedAt: { lt: runningCutoff } },
        { startedAt: null, createdAt: { lt: runningCutoff } },
      ],
    },
    data: { status: 'failed', error: 'Worker timed out (zombie swept)', finishedAt: now },
  });

  const queuedSwept = await prisma.job.updateMany({
    where: {
      ...(userId ? { userId } : {}),
      status: 'queued',
      createdAt: { lt: queuedCutoff },
    },
    data: { status: 'failed', error: 'Job expired in queue (zombie swept)', finishedAt: now },
  });

  const total = runningSwept.count + queuedSwept.count;
  if (total > 0) {
    console.log(`[queue/drain] swept ${runningSwept.count} zombie running + ${queuedSwept.count} zombie queued${userId ? ` for user=${userId}` : ''}`);
  }
  return total;
}

/**
 * Drain as many queued jobs for a single user as their plan concurrency cap
 * allows, within the time budget. Safe to call from after() — each claim is
 * atomic via updateMany(status=queued -> running).
 */
export async function drainUserQueue(userId: string, budgetMs: number = DRAIN_BUDGET_MS): Promise<number> {
  const start = Date.now();
  let ran = 0;

  // Free zombie slots before counting concurrency.
  await sweepZombies(userId);

  while (Date.now() - start < budgetMs) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { subscriptionStatus: true },
    });
    const limits = getPlanLimits(user?.subscriptionStatus);

    // Stop if we're already at the concurrency cap for this user.
    const running = await prisma.job.count({
      where: { userId, status: 'running' },
    });
    if (running >= limits.concurrency) {
      console.log(`[queue/drain] user=${userId} at cap (${running}/${limits.concurrency}), stopping`);
      break;
    }

    const next = await prisma.job.findFirst({
      where: { userId, status: 'queued' },
      orderBy: [{ priority: 'desc' }, { createdAt: 'asc' }],
      select: { id: true },
    });
    if (!next) {
      break;
    }

    const claimed = await prisma.job.updateMany({
      where: { id: next.id, status: 'queued' },
      data: { status: 'running', startedAt: new Date() },
    });
    if (claimed.count === 0) continue; // someone else claimed it

    console.log(`[queue/drain] user=${userId} running job=${next.id} (ran so far=${ran})`);
    await runJob(next.id);
    ran += 1;
  }

  if (ran > 0) console.log(`[queue/drain] user=${userId} drained ${ran} job(s)`);
  return ran;
}

/**
 * Global drain — used by the safety-net cron. Picks up users with any queued
 * jobs and drains each within a bounded budget. Bounded by DRAIN_BUDGET_MS
 * total regardless of users.
 */
export async function drainAllQueues(): Promise<{ users: number; ran: number; swept: number }> {
  const start = Date.now();
  let totalRan = 0;

  // Global zombie sweep up front — also recycles slots for users who aren't
  // currently online to trigger their own drain.
  const swept = await sweepZombies();

  const usersWithQueued = await prisma.job.findMany({
    where: { status: 'queued' },
    distinct: ['userId'],
    select: { userId: true },
    take: 50, // bound fan-out
  });

  for (const { userId } of usersWithQueued) {
    if (Date.now() - start > DRAIN_BUDGET_MS) break;
    totalRan += await drainUserQueue(userId);
  }

  return { users: usersWithQueued.length, ran: totalRan, swept };
}

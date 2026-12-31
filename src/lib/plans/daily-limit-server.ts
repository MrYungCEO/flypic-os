/**
 * Server side of the free daily image allowance (see ./daily-limit.ts).
 *
 * Counting uses existing Generation rows — no extra table. The query is
 * `userId = ? AND createdAt >= <UTC midnight>` (served by the
 * Generation @@index([userId, createdAt])) with keySource/type as filters.
 */

import { prisma } from '@/lib/db';
import { resolveProviderKeyUnrestricted, type ResolvedKey } from '@/lib/byok/resolve';
import type { ProviderId } from '@/lib/byok/providers';
import {
  decideImageAccess,
  utcDayStart,
  nextUtcDayStart,
  FREE_DAILY_IMAGE_LIMIT,
  type ImageAccess,
} from './daily-limit';
import { getUserPlan, type PlanTier } from './features';

/** Successful platform-key images the user generated since UTC midnight. */
export async function countPlatformImagesToday(userId: string, now: Date = new Date()): Promise<number> {
  return prisma.generation.count({
    where: {
      userId,
      createdAt: { gte: utcDayStart(now) },
      keySource: 'platform',
      type: 'image',
    },
  });
}

/** Platform-key image jobs that are queued / running (not yet a Generation row). */
export async function countInFlightPlatformImageJobs(userId: string): Promise<number> {
  return prisma.job.count({
    where: { userId, status: { in: ['queued', 'running'] }, keySource: 'platform', type: 'image' },
  });
}

export interface ImageKeyAccess {
  access: ImageAccess;
  /** Key to run the job with (user's own, or platform within the allowance); null otherwise */
  key: string | null;
  /** 'byok' | 'platform' when runnable, else 'none' */
  source: ResolvedKey['source'];
}

export interface ResolveImageAccessOptions {
  /** Image generation (only images can use the free allowance) */
  isImage: boolean;
  /** Known plan; looked up when omitted */
  plan?: PlanTier;
  /**
   * Also count this user's queued/running platform image jobs. Use BEFORE a
   * job is created (the route); the worker re-checks without it because its
   * own job is one of the in-flight rows.
   */
  includeInFlight?: boolean;
  now?: Date;
}

export interface ImageAccessDeps {
  resolveKey: (userId: string, provider: ProviderId) => Promise<ResolvedKey>;
  getPlan: (userId: string) => Promise<PlanTier>;
  countToday: (userId: string, now?: Date) => Promise<number>;
  countInFlight: (userId: string) => Promise<number>;
}

const defaultDeps: ImageAccessDeps = {
  resolveKey: resolveProviderKeyUnrestricted,
  async getPlan(userId) {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { subscriptionStatus: true, role: true } });
    return getUserPlan(user);
  },
  countToday: countPlatformImagesToday,
  countInFlight: countInFlightPlatformImageJobs,
};

/** Rule + lookups with injected deps (unit-tested without a DB). */
export async function resolveImageKeyAccessWith(
  deps: ImageAccessDeps,
  userId: string,
  provider: ProviderId,
  opts: ResolveImageAccessOptions
): Promise<ImageKeyAccess> {
  const raw = await deps.resolveKey(userId, provider);
  if (raw.source === 'byok' && raw.key) {
    return { access: { kind: 'byok' }, key: raw.key, source: 'byok' };
  }

  const plan = opts.plan ?? (await deps.getPlan(userId));

  // Only free-tier image jobs can use the allowance — skip the counts otherwise.
  let usedToday = 0;
  if (opts.isImage && plan === 'free' && raw.source === 'platform') {
    const [done, inFlight] = await Promise.all([
      deps.countToday(userId, opts.now),
      opts.includeInFlight ? deps.countInFlight(userId) : Promise.resolve(0),
    ]);
    usedToday = done + inFlight;
  }

  const access = decideImageAccess({
    plan,
    keySource: raw.source,
    platformKeyAvailable: raw.source === 'platform' && !!raw.key,
    usedToday,
    isImage: opts.isImage,
  });
  return access.kind === 'platform'
    ? { access, key: raw.key, source: 'platform' }
    : { access, key: null, source: 'none' };
}

/**
 * Which key may run this job? BYOK → unlimited. Otherwise the free tier gets
 * the platform key until FREE_DAILY_IMAGE_LIMIT images today.
 */
export function resolveImageKeyAccess(
  userId: string,
  provider: ProviderId,
  opts: ResolveImageAccessOptions
): Promise<ImageKeyAccess> {
  return resolveImageKeyAccessWith(defaultDeps, userId, provider, opts);
}

export interface DailyUsage {
  /** Is the user on the free allowance (free tier)? */
  eligible: boolean;
  used: number;
  limit: number;
  remaining: number;
  resetsAt: string;
}

/** Today's free-allowance usage for display ("5/7 free images left today"). */
export async function getDailyImageUsage(userId: string, plan: PlanTier, now: Date = new Date()): Promise<DailyUsage> {
  const limit = FREE_DAILY_IMAGE_LIMIT;
  const eligible = plan === 'free';
  const used = eligible ? Math.min(limit, await countPlatformImagesToday(userId, now)) : 0;
  return { eligible, used, limit, remaining: eligible ? limit - used : 0, resetsAt: nextUtcDayStart(now).toISOString() };
}

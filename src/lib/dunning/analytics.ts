/**
 * Dunning — recovery analytics.
 *
 * Questions answered:
 *   – How much MRR is currently in dunning (at-risk)?
 *   – Of closed dunning events in period, what % recovered?
 *   – Average attempts-to-recover, average time-to-recover.
 *   – Recovery by plan + by failure reason (spot cards-declined vs expired).
 */

import { prisma } from '@/lib/db';

export interface DunningAnalytics {
  atRiskMrrUsd: number;
  openFailures: number;
  inGrace: number;
  retrying: number;
  suspended: number;
  recoveredInPeriod: number;
  abandonedInPeriod: number;
  suspendedInPeriod: number;
  recoveryRatePct: number;
  avgAttemptsToRecover: number;
  avgTimeToRecoverHours: number;
  totalRecoveredRevenueUsd: number;
  failureByReason: Array<{ reason: string; count: number; recoveredPct: number }>;
  failureByPlan: Array<{ planId: string; count: number; recoveredPct: number; amountUsd: number }>;
  dailyVolume: Array<{ date: string; failures: number; recovered: number; suspended: number }>;
}

export async function getDunningAnalytics(periodDays: number = 30): Promise<DunningAnalytics> {
  const now = new Date();
  const periodStart = new Date(now.getTime() - periodDays * 24 * 60 * 60 * 1000);

  const [open, closedInPeriod, createdInPeriod] = await Promise.all([
    prisma.failedPayment.findMany({
      where: { status: { in: ['pending', 'retrying', 'suspended'] } },
      select: { id: true, status: true, amountCents: true, planId: true },
    }),
    prisma.failedPayment.findMany({
      where: {
        status: { in: ['recovered', 'abandoned', 'suspended'] },
        resolvedAt: { gte: periodStart, lte: now },
      },
      select: {
        id: true,
        status: true,
        amountCents: true,
        attemptCount: true,
        planId: true,
        failureCode: true,
        firstFailedAt: true,
        resolvedAt: true,
      },
    }),
    prisma.failedPayment.findMany({
      where: { firstFailedAt: { gte: periodStart, lte: now } },
      select: {
        id: true,
        status: true,
        amountCents: true,
        planId: true,
        failureCode: true,
        firstFailedAt: true,
        resolvedAt: true,
      },
    }),
  ]);

  const inGrace = open.filter(o => o.status === 'pending').length;
  const retrying = open.filter(o => o.status === 'retrying').length;
  const suspended = open.filter(o => o.status === 'suspended').length;
  const atRiskMrrUsd = open.reduce((sum, o) => sum + (o.amountCents || 0), 0) / 100;

  const recovered = closedInPeriod.filter(c => c.status === 'recovered');
  const abandoned = closedInPeriod.filter(c => c.status === 'abandoned');
  const suspendedClosed = closedInPeriod.filter(c => c.status === 'suspended');

  const recoveredInPeriod = recovered.length;
  const abandonedInPeriod = abandoned.length;
  const suspendedInPeriod = suspendedClosed.length;
  const totalClosed = closedInPeriod.length;
  const recoveryRatePct = totalClosed > 0 ? Math.round((recoveredInPeriod / totalClosed) * 100) : 0;

  const avgAttemptsToRecover =
    recovered.length > 0
      ? Math.round((recovered.reduce((s, r) => s + (r.attemptCount || 0), 0) / recovered.length) * 10) / 10
      : 0;

  const avgTimeToRecoverHours =
    recovered.length > 0
      ? Math.round(
          (recovered.reduce((s, r) => {
            if (!r.resolvedAt) return s;
            return s + (r.resolvedAt.getTime() - r.firstFailedAt.getTime()) / 3600_000;
          }, 0) /
            recovered.length) *
            10
        ) / 10
      : 0;

  const totalRecoveredRevenueUsd = recovered.reduce((s, r) => s + (r.amountCents || 0), 0) / 100;

  // Failure by reason (from in-period failures)
  const reasonMap = new Map<string, { count: number; recovered: number }>();
  for (const fp of createdInPeriod) {
    const key = fp.failureCode || 'unknown';
    const bucket = reasonMap.get(key) || { count: 0, recovered: 0 };
    bucket.count++;
    if (fp.status === 'recovered') bucket.recovered++;
    reasonMap.set(key, bucket);
  }
  const failureByReason = Array.from(reasonMap.entries())
    .map(([reason, v]) => ({
      reason,
      count: v.count,
      recoveredPct: v.count > 0 ? Math.round((v.recovered / v.count) * 100) : 0,
    }))
    .sort((a, b) => b.count - a.count);

  // Failure by plan
  const planMap = new Map<string, { count: number; recovered: number; amountCents: number }>();
  for (const fp of createdInPeriod) {
    const key = fp.planId || 'unknown';
    const bucket = planMap.get(key) || { count: 0, recovered: 0, amountCents: 0 };
    bucket.count++;
    bucket.amountCents += fp.amountCents || 0;
    if (fp.status === 'recovered') bucket.recovered++;
    planMap.set(key, bucket);
  }
  const failureByPlan = Array.from(planMap.entries())
    .map(([planId, v]) => ({
      planId,
      count: v.count,
      recoveredPct: v.count > 0 ? Math.round((v.recovered / v.count) * 100) : 0,
      amountUsd: v.amountCents / 100,
    }))
    .sort((a, b) => b.count - a.count);

  // Daily volume: failures, recovered, suspended — bucketed by day
  const dailyMap = new Map<string, { failures: number; recovered: number; suspended: number }>();
  for (let i = periodDays - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
    const key = d.toISOString().slice(0, 10);
    dailyMap.set(key, { failures: 0, recovered: 0, suspended: 0 });
  }
  for (const fp of createdInPeriod) {
    const key = fp.firstFailedAt.toISOString().slice(0, 10);
    const bucket = dailyMap.get(key);
    if (bucket) bucket.failures++;
  }
  for (const fp of closedInPeriod) {
    if (!fp.resolvedAt) continue;
    const key = fp.resolvedAt.toISOString().slice(0, 10);
    const bucket = dailyMap.get(key);
    if (!bucket) continue;
    if (fp.status === 'recovered') bucket.recovered++;
    else if (fp.status === 'suspended') bucket.suspended++;
  }
  const dailyVolume = Array.from(dailyMap.entries()).map(([date, v]) => ({ date, ...v }));

  return {
    atRiskMrrUsd,
    openFailures: open.length,
    inGrace,
    retrying,
    suspended,
    recoveredInPeriod,
    abandonedInPeriod,
    suspendedInPeriod,
    recoveryRatePct,
    avgAttemptsToRecover,
    avgTimeToRecoverHours,
    totalRecoveredRevenueUsd,
    failureByReason,
    failureByPlan,
    dailyVolume,
  };
}

/** Admin list endpoint — paginated failed payments with user and attempt history. */
export async function listFailedPayments(args: {
  status?: string;
  limit?: number;
  offset?: number;
}) {
  const where: Record<string, unknown> = {};
  if (args.status && args.status !== 'all') {
    where.status = args.status;
  }

  const [rows, total] = await Promise.all([
    prisma.failedPayment.findMany({
      where,
      include: {
        user: { select: { id: true, email: true, displayName: true, subscriptionStatus: true, suspendedAt: true } },
        attempts: { orderBy: { attemptNumber: 'asc' } },
        emails: { orderBy: { sentAt: 'desc' }, take: 5 },
      },
      orderBy: [{ status: 'asc' }, { nextRetryAt: 'asc' }, { createdAt: 'desc' }],
      take: args.limit ?? 50,
      skip: args.offset ?? 0,
    }),
    prisma.failedPayment.count({ where }),
  ]);

  return { rows, total };
}

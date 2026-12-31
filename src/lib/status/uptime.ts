import { prisma } from '@/lib/db';
import { ServiceStatus } from './constants';

export interface DayUptime {
  date: string; // YYYY-MM-DD
  status: ServiceStatus | 'no_data';
  uptimePct: number;
  totalChecks: number;
  badChecks: number;
}

function ymd(d: Date): string {
  return d.toISOString().slice(0, 10);
}

// Returns last `days` days of uptime rollup for a single service.
export async function getServiceUptime(serviceId: string, days = 90): Promise<DayUptime[]> {
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  since.setUTCHours(0, 0, 0, 0);

  const checks = await prisma.statusCheck.findMany({
    where: { serviceId, checkedAt: { gte: since } },
    select: { status: true, checkedAt: true },
    orderBy: { checkedAt: 'asc' },
  });

  const buckets = new Map<string, { total: number; bad: number; worst: ServiceStatus | 'no_data' }>();
  for (let i = 0; i < days; i++) {
    const d = new Date(since.getTime() + i * 24 * 60 * 60 * 1000);
    buckets.set(ymd(d), { total: 0, bad: 0, worst: 'no_data' });
  }

  for (const c of checks) {
    const key = ymd(c.checkedAt);
    const bucket = buckets.get(key);
    if (!bucket) continue;
    bucket.total += 1;
    const s = c.status as ServiceStatus;
    if (s !== 'operational') bucket.bad += 1;
    if (bucket.worst === 'no_data') bucket.worst = s;
    else {
      // Mark the day with the worst status observed.
      const rank: Record<string, number> = {
        operational: 0,
        maintenance: 1,
        degraded: 2,
        partial_outage: 3,
        major_outage: 4,
        no_data: -1,
      };
      if (rank[s] > rank[bucket.worst]) bucket.worst = s;
    }
  }

  return Array.from(buckets.entries()).map(([date, b]) => ({
    date,
    status: b.worst,
    totalChecks: b.total,
    badChecks: b.bad,
    uptimePct: b.total === 0 ? 100 : Math.max(0, Math.round(((b.total - b.bad) / b.total) * 10000) / 100),
  }));
}

export async function getOverallUptime(days = 90): Promise<number> {
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const result = await prisma.statusCheck.groupBy({
    by: ['status'],
    where: { checkedAt: { gte: since } },
    _count: { _all: true },
  });
  const total = result.reduce((acc, r) => acc + r._count._all, 0);
  const bad = result.reduce((acc, r) => (r.status === 'operational' ? acc : acc + r._count._all), 0);
  if (total === 0) return 100;
  return Math.round(((total - bad) / total) * 10000) / 100;
}

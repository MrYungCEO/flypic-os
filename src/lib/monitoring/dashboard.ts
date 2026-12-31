/**
 * Data loader for the /admin/monitoring dashboard. Aggregates the
 * ErrorEvent table into buckets the UI can render without further work.
 */
import { prisma } from '@/lib/db';

export type BucketPoint = { t: string; count: number };

export interface DashboardData {
  windowHours: number;
  totals: {
    errors: number;
    warnings: number;
    fatals: number;
    uniqueFingerprints: number;
    affectedUsers: number;
  };
  timeline: BucketPoint[];
  bySurface: Array<{ surface: string; count: number; fatals: number }>;
  byProvider: Array<{ provider: string; count: number }>;
  byLevel: Array<{ level: string; count: number }>;
  topFingerprints: Array<{
    fingerprint: string;
    surface: string;
    message: string;
    errorName: string | null;
    count: number;
    lastSeenAt: string;
    firstSeenAt: string;
    affectedUsers: number;
  }>;
  recentErrors: Array<{
    id: string;
    surface: string;
    level: string;
    message: string;
    userId: string | null;
    provider: string | null;
    model: string | null;
    eventType: string | null;
    statusCode: number | null;
    createdAt: string;
  }>;
  generationFailures: {
    total: number;
    byModel: Array<{ model: string; count: number }>;
    byProvider: Array<{ provider: string; count: number }>;
  };
  webhookFailures: {
    total: number;
    byProvider: Array<{ provider: string; count: number }>;
    byEventType: Array<{ eventType: string; count: number }>;
  };
  openAlerts: Array<{
    id: string;
    rule: string;
    title: string;
    description: string | null;
    severity: string;
    status: string;
    count: number;
    threshold: number;
    windowMinutes: number;
    firstSeenAt: string;
    lastSeenAt: string;
    surface: string | null;
  }>;
}

function groupCounts<T>(rows: T[], key: (r: T) => string | null | undefined): Array<{ key: string; count: number }> {
  const map = new Map<string, number>();
  for (const r of rows) {
    const k = key(r);
    if (!k) continue;
    map.set(k, (map.get(k) ?? 0) + 1);
  }
  return Array.from(map.entries())
    .map(([k, count]) => ({ key: k, count }))
    .sort((a, b) => b.count - a.count);
}

export async function loadDashboardData(windowHours = 24): Promise<DashboardData> {
  const since = new Date(Date.now() - windowHours * 60 * 60_000);

  const [allEvents, openAlerts] = await Promise.all([
    prisma.errorEvent.findMany({
      where: { createdAt: { gte: since } },
      orderBy: { createdAt: 'desc' },
      take: 5000,
    }),
    prisma.monitorAlert.findMany({
      where: { status: 'open' },
      orderBy: { lastSeenAt: 'desc' },
    }),
  ]);

  const totals = {
    errors: allEvents.filter((e) => e.level === 'error').length,
    warnings: allEvents.filter((e) => e.level === 'warning').length,
    fatals: allEvents.filter((e) => e.level === 'fatal').length,
    uniqueFingerprints: new Set(allEvents.map((e) => e.fingerprint)).size,
    affectedUsers: new Set(allEvents.map((e) => e.userId).filter(Boolean)).size,
  };

  // Timeline buckets — hourly, newest-last so the chart reads left-to-right.
  const buckets = new Map<string, number>();
  for (let i = windowHours - 1; i >= 0; i--) {
    const bucket = new Date(Date.now() - i * 60 * 60_000);
    bucket.setMinutes(0, 0, 0);
    buckets.set(bucket.toISOString(), 0);
  }
  for (const e of allEvents) {
    const b = new Date(e.createdAt);
    b.setMinutes(0, 0, 0);
    const key = b.toISOString();
    if (buckets.has(key)) buckets.set(key, (buckets.get(key) ?? 0) + 1);
  }
  const timeline: BucketPoint[] = Array.from(buckets.entries()).map(([t, count]) => ({ t, count }));

  // By surface / provider / level
  const surfaceMap = new Map<string, { count: number; fatals: number }>();
  for (const e of allEvents) {
    const agg = surfaceMap.get(e.surface) ?? { count: 0, fatals: 0 };
    agg.count += 1;
    if (e.level === 'fatal') agg.fatals += 1;
    surfaceMap.set(e.surface, agg);
  }
  const bySurface = Array.from(surfaceMap.entries())
    .map(([surface, v]) => ({ surface, count: v.count, fatals: v.fatals }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 12);

  const byProvider = groupCounts(allEvents, (e) => e.provider).map((x) => ({
    provider: x.key,
    count: x.count,
  })).slice(0, 10);

  const byLevel = groupCounts(allEvents, (e) => e.level).map((x) => ({
    level: x.key,
    count: x.count,
  }));

  // Top fingerprints
  const fpMap = new Map<
    string,
    {
      surface: string;
      message: string;
      errorName: string | null;
      count: number;
      firstSeenAt: Date;
      lastSeenAt: Date;
      users: Set<string>;
    }
  >();
  for (const e of allEvents) {
    const agg = fpMap.get(e.fingerprint);
    if (agg) {
      agg.count += 1;
      if (e.createdAt < agg.firstSeenAt) agg.firstSeenAt = e.createdAt;
      if (e.createdAt > agg.lastSeenAt) agg.lastSeenAt = e.createdAt;
      if (e.userId) agg.users.add(e.userId);
    } else {
      fpMap.set(e.fingerprint, {
        surface: e.surface,
        message: e.message,
        errorName: e.errorName,
        count: 1,
        firstSeenAt: e.createdAt,
        lastSeenAt: e.createdAt,
        users: new Set(e.userId ? [e.userId] : []),
      });
    }
  }
  const topFingerprints = Array.from(fpMap.entries())
    .map(([fingerprint, v]) => ({
      fingerprint,
      surface: v.surface,
      message: v.message,
      errorName: v.errorName,
      count: v.count,
      firstSeenAt: v.firstSeenAt.toISOString(),
      lastSeenAt: v.lastSeenAt.toISOString(),
      affectedUsers: v.users.size,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  const recentErrors = allEvents.slice(0, 50).map((e) => ({
    id: e.id,
    surface: e.surface,
    level: e.level,
    message: e.message,
    userId: e.userId,
    provider: e.provider,
    model: e.model,
    eventType: e.eventType,
    statusCode: e.statusCode,
    createdAt: e.createdAt.toISOString(),
  }));

  const generationEvents = allEvents.filter((e) => e.surface === 'generation');
  const generationFailures = {
    total: generationEvents.length,
    byModel: groupCounts(generationEvents, (e) => e.model).map((x) => ({
      model: x.key,
      count: x.count,
    })).slice(0, 8),
    byProvider: groupCounts(generationEvents, (e) => e.provider).map((x) => ({
      provider: x.key,
      count: x.count,
    })).slice(0, 8),
  };

  const webhookEvents = allEvents.filter((e) => e.surface.startsWith('webhook.'));
  const webhookFailures = {
    total: webhookEvents.length,
    byProvider: groupCounts(webhookEvents, (e) => e.provider ?? e.surface.replace(/^webhook\./, '')).map((x) => ({
      provider: x.key,
      count: x.count,
    })).slice(0, 8),
    byEventType: groupCounts(webhookEvents, (e) => e.eventType).map((x) => ({
      eventType: x.key,
      count: x.count,
    })).slice(0, 8),
  };

  return {
    windowHours,
    totals,
    timeline,
    bySurface,
    byProvider,
    byLevel,
    topFingerprints,
    recentErrors,
    generationFailures,
    webhookFailures,
    openAlerts: openAlerts.map((a) => ({
      id: a.id,
      rule: a.rule,
      title: a.title,
      description: a.description,
      severity: a.severity,
      status: a.status,
      count: a.count,
      threshold: a.threshold,
      windowMinutes: a.windowMinutes,
      firstSeenAt: a.firstSeenAt.toISOString(),
      lastSeenAt: a.lastSeenAt.toISOString(),
      surface: a.surface,
    })),
  };
}

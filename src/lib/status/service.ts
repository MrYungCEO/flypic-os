import { prisma } from '@/lib/db';
import { DEFAULT_SERVICES, rollupStatus, ServiceStatus } from './constants';
import { getServiceUptime, getOverallUptime } from './uptime';

export async function ensureDefaultServices() {
  for (const def of DEFAULT_SERVICES) {
    await prisma.statusService.upsert({
      where: { key: def.key },
      update: {
        name: def.name,
        description: def.description,
        group: def.group,
        probeKind: def.probeKind,
        probeTarget: def.probeTarget ?? null,
        sortOrder: def.sortOrder,
      },
      create: {
        key: def.key,
        name: def.name,
        description: def.description,
        group: def.group,
        probeKind: def.probeKind,
        probeTarget: def.probeTarget ?? null,
        sortOrder: def.sortOrder,
        isPublic: true,
      },
    });
  }
}

export async function getPublicServices() {
  return prisma.statusService.findMany({
    where: { isPublic: true },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
  });
}

export async function getActiveIncidents() {
  return prisma.incident.findMany({
    where: { status: { notIn: ['resolved', 'completed'] } },
    orderBy: { startedAt: 'desc' },
    include: {
      services: { include: { service: true } },
      updates: { orderBy: { createdAt: 'desc' } },
    },
  });
}

export async function getRecentResolvedIncidents(days = 14) {
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  return prisma.incident.findMany({
    where: {
      status: { in: ['resolved', 'completed'] },
      startedAt: { gte: since },
    },
    orderBy: { startedAt: 'desc' },
    include: {
      services: { include: { service: true } },
      updates: { orderBy: { createdAt: 'desc' } },
    },
  });
}

export async function getScheduledMaintenance() {
  return prisma.incident.findMany({
    where: {
      isMaintenance: true,
      status: { in: ['scheduled', 'in_progress'] },
    },
    orderBy: { scheduledFor: 'asc' },
    include: {
      services: { include: { service: true } },
      updates: { orderBy: { createdAt: 'desc' } },
    },
  });
}

export interface PublicStatusSnapshot {
  overall: ServiceStatus;
  overallUptime: number;
  generatedAt: string;
  services: Array<{
    id: string;
    key: string;
    name: string;
    description: string | null;
    group: string | null;
    status: ServiceStatus;
    lastCheckAt: string | null;
    lastCheckMs: number | null;
    lastError: string | null;
    uptime: Array<{ date: string; status: string; uptimePct: number }>;
  }>;
  activeIncidents: any[];
  recentIncidents: any[];
  scheduledMaintenance: any[];
}

export async function getPublicSnapshot(uptimeDays = 90): Promise<PublicStatusSnapshot> {
  const [services, active, recent, scheduled, overallUptime] = await Promise.all([
    getPublicServices(),
    getActiveIncidents(),
    getRecentResolvedIncidents(),
    getScheduledMaintenance(),
    getOverallUptime(uptimeDays),
  ]);

  const uptimes = await Promise.all(
    services.map(async (s) => ({ id: s.id, days: await getServiceUptime(s.id, uptimeDays) })),
  );
  const uptimeById = new Map(uptimes.map((u) => [u.id, u.days]));

  const overall = rollupStatus(services.map((s) => s.status as ServiceStatus));
  return {
    overall,
    overallUptime,
    generatedAt: new Date().toISOString(),
    services: services.map((s) => ({
      id: s.id,
      key: s.key,
      name: s.name,
      description: s.description,
      group: s.group,
      status: s.status as ServiceStatus,
      lastCheckAt: s.lastCheckAt?.toISOString() ?? null,
      lastCheckMs: s.lastCheckMs,
      lastError: s.lastError,
      uptime: uptimeById.get(s.id) ?? [],
    })),
    activeIncidents: active,
    recentIncidents: recent,
    scheduledMaintenance: scheduled,
  };
}

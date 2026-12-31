'use server';

import { prisma } from '@/lib/db';
import { revalidatePath } from 'next/cache';
import { currentUser } from '@clerk/nextjs/server';
import { logAdminAction } from '@/lib/audit';
import { dispatchIncidentUpdate } from '@/lib/status/notify';
import { ensureDefaultServices } from '@/lib/status/service';
import { isBootstrapAdminEmail } from '@/lib/auth/admin-email';

async function requireAdmin() {
  const user = await currentUser();
  if (!user) throw new Error('Unauthorized');
  const email = user.emailAddresses[0]?.emailAddress;
  if (!email) throw new Error('No email');
  const dbUser = await prisma.user.findUnique({ where: { email } });
  if (!dbUser || dbUser.role !== 'admin') {
    if (!isBootstrapAdminEmail(email)) throw new Error('Admin only');
  }
  return { email, id: dbUser?.id ?? user.id };
}

function revalidateStatus() {
  revalidatePath('/status');
  revalidatePath('/admin/status');
}

export async function loadAdminStatusData() {
  await requireAdmin();
  await ensureDefaultServices();
  const [services, incidents, subscribers] = await Promise.all([
    prisma.statusService.findMany({ orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] }),
    prisma.incident.findMany({
      orderBy: { startedAt: 'desc' },
      take: 50,
      include: {
        services: { include: { service: true } },
        updates: { orderBy: { createdAt: 'desc' } },
      },
    }),
    prisma.statusSubscriber.findMany({ orderBy: { createdAt: 'desc' }, take: 200 }),
  ]);
  return { services, incidents, subscribers };
}

export async function updateServiceStatus(serviceId: string, status: string, note?: string) {
  const admin = await requireAdmin();
  const before = await prisma.statusService.findUnique({ where: { id: serviceId } });
  if (!before) throw new Error('Service not found');
  const updated = await prisma.statusService.update({
    where: { id: serviceId },
    data: {
      status,
      lastError: status === 'operational' ? null : note || before.lastError,
      lastCheckAt: new Date(),
    },
  });
  await logAdminAction({
    adminId: admin.id,
    adminEmail: admin.email,
    action: 'status.service.update',
    entityType: 'status_service',
    entityId: serviceId,
    oldValue: { status: before.status },
    newValue: { status: updated.status },
  });
  revalidateStatus();
  return updated;
}

export async function createIncident(input: {
  title: string;
  impact: string;
  status: string;
  message: string;
  serviceIds: string[];
  isMaintenance?: boolean;
  scheduledFor?: string;
  scheduledUntil?: string;
  notify?: boolean;
}) {
  const admin = await requireAdmin();
  const incident = await prisma.incident.create({
    data: {
      title: input.title,
      impact: input.impact,
      status: input.status,
      isMaintenance: !!input.isMaintenance,
      scheduledFor: input.scheduledFor ? new Date(input.scheduledFor) : null,
      scheduledUntil: input.scheduledUntil ? new Date(input.scheduledUntil) : null,
      createdByEmail: admin.email,
      services: {
        create: input.serviceIds.map((serviceId) => ({ serviceId })),
      },
      updates: {
        create: {
          status: input.status,
          message: input.message,
          authorEmail: admin.email,
          notifySubscribers: input.notify !== false,
        },
      },
    },
    include: { updates: true },
  });

  // Auto-update service statuses when impact suggests it.
  if (input.impact === 'major' || input.impact === 'critical') {
    const probableStatus = input.impact === 'critical' ? 'major_outage' : 'partial_outage';
    await prisma.statusService.updateMany({
      where: { id: { in: input.serviceIds } },
      data: { status: probableStatus },
    });
  } else if (input.isMaintenance) {
    await prisma.statusService.updateMany({
      where: { id: { in: input.serviceIds } },
      data: { status: 'maintenance' },
    });
  }

  const firstUpdate = incident.updates[0];
  if (firstUpdate && input.notify !== false) {
    await dispatchIncidentUpdate(incident.id, firstUpdate.id);
  }

  await logAdminAction({
    adminId: admin.id,
    adminEmail: admin.email,
    action: 'status.incident.create',
    entityType: 'incident',
    entityId: incident.id,
    newValue: { title: input.title, impact: input.impact, status: input.status },
  });
  revalidateStatus();
  return incident;
}

export async function addIncidentUpdate(input: {
  incidentId: string;
  status: string;
  message: string;
  notify?: boolean;
}) {
  const admin = await requireAdmin();
  const update = await prisma.incidentUpdate.create({
    data: {
      incidentId: input.incidentId,
      status: input.status,
      message: input.message,
      authorEmail: admin.email,
      notifySubscribers: input.notify !== false,
    },
  });
  const resolvingStatus = input.status === 'resolved' || input.status === 'completed';
  await prisma.incident.update({
    where: { id: input.incidentId },
    data: {
      status: input.status,
      resolvedAt: resolvingStatus ? new Date() : undefined,
    },
  });

  if (resolvingStatus) {
    const incident = await prisma.incident.findUnique({
      where: { id: input.incidentId },
      include: { services: true },
    });
    if (incident) {
      await prisma.statusService.updateMany({
        where: { id: { in: incident.services.map((s) => s.serviceId) } },
        data: { status: 'operational', lastError: null },
      });
    }
  }

  if (input.notify !== false) {
    await dispatchIncidentUpdate(input.incidentId, update.id);
  }

  await logAdminAction({
    adminId: admin.id,
    adminEmail: admin.email,
    action: 'status.incident.update',
    entityType: 'incident',
    entityId: input.incidentId,
    newValue: { status: input.status, message: input.message.slice(0, 500) },
  });
  revalidateStatus();
  return update;
}

export async function deleteIncident(incidentId: string) {
  const admin = await requireAdmin();
  await prisma.incident.delete({ where: { id: incidentId } });
  await logAdminAction({
    adminId: admin.id,
    adminEmail: admin.email,
    action: 'status.incident.delete',
    entityType: 'incident',
    entityId: incidentId,
  });
  revalidateStatus();
}

export async function deleteSubscriber(subscriberId: string) {
  const admin = await requireAdmin();
  await prisma.statusSubscriber.delete({ where: { id: subscriberId } });
  await logAdminAction({
    adminId: admin.id,
    adminEmail: admin.email,
    action: 'status.subscriber.delete',
    entityType: 'status_subscriber',
    entityId: subscriberId,
  });
  revalidateStatus();
}

export async function runStatusProbesNow() {
  await requireAdmin();
  // Trigger the same work the cron does — inline so the admin can force a refresh.
  const { runProbe } = await import('@/lib/status/probes');
  await ensureDefaultServices();
  const services = await prisma.statusService.findMany({ where: { probeKind: { not: 'manual' } } });
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://flypic.ai';
  for (const service of services) {
    const probe = await runProbe(service, baseUrl);
    await prisma.statusCheck.create({
      data: {
        serviceId: service.id,
        status: probe.status,
        latencyMs: probe.latencyMs ?? null,
        statusCode: probe.statusCode ?? null,
        error: probe.error ?? null,
      },
    });
    const nextStatus =
      service.status === 'maintenance' && probe.status === 'operational'
        ? 'maintenance'
        : probe.status;
    await prisma.statusService.update({
      where: { id: service.id },
      data: {
        status: nextStatus,
        lastCheckAt: new Date(),
        lastCheckMs: probe.latencyMs ?? null,
        lastError: probe.error ?? null,
      },
    });
  }
  revalidateStatus();
}

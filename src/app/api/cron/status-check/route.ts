import { rejectUnauthorizedCron } from '@/lib/cron-auth';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { runProbe } from '@/lib/status/probes';
import { ensureDefaultServices } from '@/lib/status/service';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Runs every few minutes via Vercel Cron to check every StatusService
// with an automated probe and record the result in StatusCheck + update
// the current status on the service row.
export async function GET(request: Request) {
  const unauthorized = rejectUnauthorizedCron(request);
  if (unauthorized) return unauthorized;

  await ensureDefaultServices();

  const services = await prisma.statusService.findMany({
    where: { probeKind: { not: 'manual' } },
  });

  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://flypic.ai';
  const results: any[] = [];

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
    // Don't stomp on manually-set maintenance state unless probe says worse.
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
    results.push({ key: service.key, ...probe });
  }

  // Retention: keep 90 days of checks.
  const cutoff = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
  await prisma.statusCheck.deleteMany({ where: { checkedAt: { lt: cutoff } } });

  return NextResponse.json({ ok: true, checked: results.length, results });
}

import { prisma } from '@/lib/db';
import type { ServiceStatus } from './constants';

// Webhook sources we track. The string is recorded in StatusCheck.error when
// a failure occurs so the admin UI shows which integration is flaking.
export type WebhookSource =
  | 'stripe'
  | 'whop'
  | 'clerk'
  | 'telegram-design-agent'
  | 'payments';

const WEBHOOKS_SERVICE_KEY = 'webhooks';

// Write a StatusCheck row tagged against the "webhooks" StatusService. We keep
// the service row itself in sync lazily in the probe so this path stays fast
// (webhooks handlers should never block on status bookkeeping).
export async function recordWebhookHealth(
  source: WebhookSource,
  ok: boolean,
  opts?: { latencyMs?: number; statusCode?: number; error?: string },
): Promise<void> {
  try {
    const service = await prisma.statusService.findUnique({
      where: { key: WEBHOOKS_SERVICE_KEY },
      select: { id: true },
    });
    if (!service) return;

    const status: ServiceStatus = ok ? 'operational' : 'major_outage';
    const error = ok ? undefined : `${source}: ${opts?.error ?? 'webhook failed'}`;

    await prisma.statusCheck.create({
      data: {
        serviceId: service.id,
        status,
        latencyMs: opts?.latencyMs ?? null,
        statusCode: opts?.statusCode ?? null,
        error: error ?? null,
      },
    });
  } catch (err) {
    // Never let status bookkeeping break a webhook handler.
    console.error('[webhook-health] failed to record check', err);
  }
}

// Roll up recent webhook checks into a ServiceStatus for the internal probe.
export async function computeRecentWebhookHealth(
  windowMinutes = 15,
): Promise<{ status: ServiceStatus; total: number; failed: number; lastError?: string }> {
  const since = new Date(Date.now() - windowMinutes * 60 * 1000);
  const service = await prisma.statusService.findUnique({
    where: { key: WEBHOOKS_SERVICE_KEY },
    select: { id: true },
  });
  if (!service) return { status: 'operational', total: 0, failed: 0 };

  const checks = await prisma.statusCheck.findMany({
    where: { serviceId: service.id, checkedAt: { gte: since } },
    select: { status: true, error: true, checkedAt: true },
    orderBy: { checkedAt: 'desc' },
  });

  const total = checks.length;
  const failed = checks.filter((c) => c.status !== 'operational').length;
  const lastError = checks.find((c) => c.status !== 'operational' && c.error)?.error ?? undefined;

  if (total === 0) return { status: 'operational', total: 0, failed: 0 };
  const failRate = failed / total;
  let status: ServiceStatus = 'operational';
  if (failRate >= 0.5) status = 'major_outage';
  else if (failRate >= 0.2) status = 'partial_outage';
  else if (failRate >= 0.05) status = 'degraded';
  return { status, total, failed, lastError };
}

/**
 * Threshold-based alert evaluator.
 *
 * Reads recent ErrorEvent rows, compares them against a static rule list,
 * opens / closes MonitorAlert rows, and dispatches notifications (email +
 * optional Slack webhook) the first time each alert fires and again if it
 * stays open past the re-notify cooldown.
 *
 * Invoked on a cron (every few minutes) so we don't need a queue.
 */
import { prisma } from '@/lib/db';
import { getEmailProvider } from '@/lib/email';
import { getDefaultAlertEmail } from '@/lib/auth/admin-email';

export type AlertSeverity = 'info' | 'warning' | 'critical';

export interface AlertRule {
  /** Stable key — used as the unique row id for an open alert. */
  key: string;
  title: string;
  description: string;
  severity: AlertSeverity;
  windowMinutes: number;
  threshold: number;
  /** Filter applied to the ErrorEvent count. */
  filter: {
    surface?: string;
    surfacePrefix?: string;
    level?: 'fatal' | 'error' | 'warning';
    minStatusCode?: number;
  };
}

/**
 * The baseline rule set. Tuned to mirror the Sentry alerts documented in
 * `docs/SENTRY.md` so ops get paged whether Sentry is reachable or not.
 */
export const ALERT_RULES: AlertRule[] = [
  {
    key: 'webhook.stripe.failing',
    title: 'Stripe webhook failing',
    description: 'Stripe webhook handler is throwing — payments may not be recording.',
    severity: 'critical',
    windowMinutes: 10,
    threshold: 3,
    filter: { surface: 'webhook.stripe' },
  },
  {
    key: 'webhook.payments.failing',
    title: 'Payments webhook failing',
    description: 'Unified payments webhook (Whop/Stripe) is failing.',
    severity: 'critical',
    windowMinutes: 10,
    threshold: 3,
    filter: { surface: 'webhook.payments' },
  },
  {
    key: 'webhook.clerk.failing',
    title: 'Clerk signup webhook failing',
    description: 'New user signups are not being provisioned.',
    severity: 'critical',
    windowMinutes: 15,
    threshold: 3,
    filter: { surface: 'webhook.clerk' },
  },
  {
    key: 'billing.refund.fatal',
    title: 'Refund failed after paid generation',
    description: 'A user paid but the refund path also failed — manual credit required.',
    severity: 'critical',
    windowMinutes: 60,
    threshold: 1,
    filter: { surface: 'billing.refund', level: 'fatal' },
  },
  {
    key: 'generation.spike',
    title: 'Generation failure spike',
    description: 'Elevated image/video generation failures — likely provider outage.',
    severity: 'warning',
    windowMinutes: 10,
    threshold: 10,
    filter: { surface: 'generation' },
  },
  {
    key: 'external.replicate',
    title: 'Replicate API errors',
    description: 'Replicate requests are failing.',
    severity: 'warning',
    windowMinutes: 5,
    threshold: 10,
    filter: { surface: 'external.replicate' },
  },
  {
    key: 'external.openrouter',
    title: 'OpenRouter API errors',
    description: 'OpenRouter requests are failing.',
    severity: 'warning',
    windowMinutes: 5,
    threshold: 10,
    filter: { surface: 'external.openrouter' },
  },
  {
    key: 'global.spike',
    title: 'Global error spike',
    description: 'Overall error rate is elevated across all surfaces.',
    severity: 'warning',
    windowMinutes: 5,
    threshold: 50,
    filter: {},
  },
];

const RE_NOTIFY_AFTER_MINUTES = 30;

export interface EvaluationResult {
  checkedRules: number;
  openedAlerts: string[];
  updatedAlerts: string[];
  resolvedAlerts: string[];
  notifications: number;
}

async function countMatching(rule: AlertRule, since: Date): Promise<number> {
  const where: Record<string, unknown> = { createdAt: { gte: since } };
  if (rule.filter.surface) where.surface = rule.filter.surface;
  if (rule.filter.surfacePrefix) where.surface = { startsWith: rule.filter.surfacePrefix };
  if (rule.filter.level) where.level = rule.filter.level;
  if (rule.filter.minStatusCode) where.statusCode = { gte: rule.filter.minStatusCode };
  return prisma.errorEvent.count({ where: where as never });
}

async function postSlackNotification(title: string, body: string, severity: AlertSeverity): Promise<void> {
  const webhook = process.env.SLACK_ALERT_WEBHOOK_URL;
  if (!webhook) return;
  const color = severity === 'critical' ? '#dc2626' : severity === 'warning' ? '#f59e0b' : '#3b82f6';
  try {
    await fetch(webhook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        attachments: [
          {
            color,
            title: `[${severity.toUpperCase()}] ${title}`,
            text: body,
            ts: Math.floor(Date.now() / 1000),
          },
        ],
      }),
      signal: AbortSignal.timeout(5000),
    });
  } catch (err) {
    // Alerts channel failing must never break the evaluator.
    console.error('[alerts] slack dispatch failed', err);
  }
}

async function sendAlertEmail(
  to: string,
  rule: AlertRule,
  count: number,
  dashboardUrl: string
): Promise<void> {
  try {
    const provider = getEmailProvider();
    const subject = `[flypic ${rule.severity}] ${rule.title}`;
    const text = [
      rule.description,
      '',
      `Events in the last ${rule.windowMinutes}m: ${count} (threshold ${rule.threshold})`,
      `Dashboard: ${dashboardUrl}`,
    ].join('\n');
    const html = `
      <div style="font-family:-apple-system,Segoe UI,sans-serif;max-width:560px">
        <h2 style="margin:0 0 8px 0">⚠️ ${rule.title}</h2>
        <p style="color:#475569;margin:0 0 16px 0">${rule.description}</p>
        <p><strong>${count}</strong> events in the last <strong>${rule.windowMinutes} minutes</strong> (threshold ${rule.threshold}).</p>
        <p><a href="${dashboardUrl}" style="background:#6366f1;color:white;padding:10px 16px;border-radius:8px;text-decoration:none">Open monitoring dashboard</a></p>
      </div>
    `;
    await provider.send({
      to,
      subject,
      text,
      html,
      tag: `alert:${rule.key}`,
      idempotencyKey: `alert:${rule.key}:${Math.floor(Date.now() / (RE_NOTIFY_AFTER_MINUTES * 60_000))}`,
    });
  } catch (err) {
    console.error('[alerts] email dispatch failed', err);
  }
}

async function dispatchNotifications(rule: AlertRule, count: number): Promise<void> {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || process.env.APP_URL || 'https://flypic.ai';
  const dashboardUrl = `${baseUrl.replace(/\/$/, '')}/admin/monitoring`;
  const to = getDefaultAlertEmail();
  const body = `${rule.description}\n\nEvents: ${count} in ${rule.windowMinutes}m (threshold ${rule.threshold})\nDashboard: ${dashboardUrl}`;
  const tasks: Promise<void>[] = [
    postSlackNotification(rule.title, body, rule.severity),
  ];
  if (to) {
    tasks.unshift(sendAlertEmail(to, rule, count, dashboardUrl));
  }
  await Promise.allSettled(tasks);
}

/**
 * Evaluate every rule against recent events, open/update/close alerts, and
 * send notifications when state transitions or the re-notify cooldown
 * expires. Safe to call repeatedly; DB uniqueness keeps alerts deduped.
 */
export async function evaluateAlerts(): Promise<EvaluationResult> {
  const result: EvaluationResult = {
    checkedRules: 0,
    openedAlerts: [],
    updatedAlerts: [],
    resolvedAlerts: [],
    notifications: 0,
  };
  const now = new Date();

  for (const rule of ALERT_RULES) {
    result.checkedRules += 1;
    const since = new Date(now.getTime() - rule.windowMinutes * 60_000);
    const count = await countMatching(rule, since);
    const existing = await prisma.monitorAlert.findFirst({
      where: { rule: rule.key, status: 'open' },
    });

    if (count >= rule.threshold) {
      if (!existing) {
        await prisma.monitorAlert.create({
          data: {
            rule: rule.key,
            surface: rule.filter.surface ?? null,
            status: 'open',
            severity: rule.severity,
            title: rule.title,
            description: rule.description,
            count,
            threshold: rule.threshold,
            windowMinutes: rule.windowMinutes,
            firstSeenAt: now,
            lastSeenAt: now,
            lastNotifiedAt: now,
          },
        });
        await dispatchNotifications(rule, count);
        result.openedAlerts.push(rule.key);
        result.notifications += 1;
      } else {
        const shouldRenotify =
          !existing.lastNotifiedAt ||
          now.getTime() - existing.lastNotifiedAt.getTime() > RE_NOTIFY_AFTER_MINUTES * 60_000;
        await prisma.monitorAlert.update({
          where: { id: existing.id },
          data: {
            count,
            lastSeenAt: now,
            lastNotifiedAt: shouldRenotify ? now : existing.lastNotifiedAt,
          },
        });
        if (shouldRenotify) {
          await dispatchNotifications(rule, count);
          result.notifications += 1;
        }
        result.updatedAlerts.push(rule.key);
      }
    } else if (existing) {
      // Clear the alert — condition no longer tripping.
      await prisma.monitorAlert.update({
        where: { id: existing.id },
        data: { status: 'resolved', resolvedAt: now, count },
      });
      result.resolvedAlerts.push(rule.key);
    }
  }

  return result;
}

/**
 * Prune old ErrorEvent rows to keep the table bounded. 30-day default keeps
 * the dashboard snappy and matches Sentry's free-tier retention.
 */
export async function pruneErrorEvents(days = 30): Promise<number> {
  const cutoff = new Date(Date.now() - days * 24 * 60 * 60_000);
  const res = await prisma.errorEvent.deleteMany({ where: { createdAt: { lt: cutoff } } });
  return res.count;
}

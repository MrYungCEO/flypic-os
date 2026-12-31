/**
 * DB-backed email queue with exponential-backoff retries.
 *
 * `enqueueEmail` writes an `EmailLog` row and (best effort) dispatches
 * immediately. When the immediate dispatch fails, the row stays `queued`
 * and the cron worker (`/api/cron/email-queue`) picks it up later.
 *
 * Retry policy:
 *   attempt 1 failed → retry in ~1 min
 *   attempt 2 failed → retry in ~2 min
 *   ...
 *   attempt 5 failed → mark `failed` (dead letter)
 *
 * Permanent errors (retriable=false) go straight to `failed` regardless
 * of remaining attempts — no point retrying an invalid address.
 */

import { prisma } from '@/lib/db';
import type { EmailMessage, EmailTemplate, SendResult } from './types';
import { getEmailProvider } from './index';

/** Max seconds between attempts — keeps worst-case retry window bounded. */
const MAX_BACKOFF_SECONDS = 30 * 60; // 30 minutes
const BASE_BACKOFF_SECONDS = 60;

export interface EnqueueParams {
  userId?: string | null;
  email: string;
  template: EmailTemplate;
  subject: string;
  html: string;
  text: string;
  payload: Record<string, unknown>;
  /** Set to true to skip the inline dispatch and let the cron handle it. */
  deferUntilCron?: boolean;
  maxAttempts?: number;
  /** Earliest time to attempt send — defaults to now. */
  scheduledFor?: Date;
  /** Idempotency key forwarded to the provider. */
  idempotencyKey?: string;
}

export async function enqueueEmail(params: EnqueueParams): Promise<{ id: string; sent: boolean; error?: string }> {
  const log = await prisma.emailLog.create({
    data: {
      userId: params.userId ?? null,
      email: params.email,
      template: params.template,
      subject: params.subject,
      status: 'queued',
      attempts: 0,
      maxAttempts: params.maxAttempts ?? 5,
      payload: {
        ...params.payload,
        _html: params.html,
        _text: params.text,
        _idempotencyKey: params.idempotencyKey || `${params.template}:${params.userId || params.email}:${Date.now()}`,
      } as unknown as object,
      scheduledFor: params.scheduledFor ?? new Date(),
    },
  });

  if (params.deferUntilCron) {
    return { id: log.id, sent: false };
  }

  // Best-effort immediate dispatch — cron will retry on failure.
  const result = await attemptSend(log.id);
  return { id: log.id, sent: result.success, error: result.success ? undefined : result.error };
}

/**
 * Send a single email without queueing. Only for cases where a failure to
 * deliver is acceptable (and you don't want a DB row). Most callers should
 * use `enqueueEmail` instead.
 */
export async function sendNow(message: EmailMessage): Promise<SendResult> {
  const provider = getEmailProvider();
  return provider.send(message);
}

/**
 * Work-loop entry point: pick up to `batchSize` due emails and attempt them.
 * Returns a summary of what happened. Safe to call from a cron endpoint.
 */
export async function processEmailQueue(batchSize = 25): Promise<{
  picked: number;
  sent: number;
  failed: number;
  retried: number;
  errors: Array<{ id: string; error: string }>;
}> {
  const now = new Date();

  // Claim a batch by flipping status to 'sending'. Using updateMany + select
  // isn't atomic per-row in Postgres, but the combined WHERE filters
  // (status='queued' AND scheduledFor <= now) give us at-least-once semantics
  // which is fine — providers carry their own dedup on idempotencyKey.
  const due = await prisma.emailLog.findMany({
    where: {
      status: 'queued',
      scheduledFor: { lte: now },
    },
    orderBy: { scheduledFor: 'asc' },
    take: batchSize,
    select: { id: true },
  });

  if (due.length === 0) {
    return { picked: 0, sent: 0, failed: 0, retried: 0, errors: [] };
  }

  const ids = due.map((d) => d.id);
  await prisma.emailLog.updateMany({
    where: { id: { in: ids }, status: 'queued' },
    data: { status: 'sending' },
  });

  let sent = 0;
  let failed = 0;
  let retried = 0;
  const errors: Array<{ id: string; error: string }> = [];

  for (const id of ids) {
    const result = await attemptSend(id);
    if (result.success) {
      sent++;
    } else if (result.movedToFailed) {
      failed++;
      if (result.error) errors.push({ id, error: result.error });
    } else {
      retried++;
      if (result.error) errors.push({ id, error: result.error });
    }
  }

  return { picked: ids.length, sent, failed, retried, errors };
}

interface AttemptResult {
  success: boolean;
  error?: string;
  movedToFailed?: boolean;
}

async function attemptSend(logId: string): Promise<AttemptResult> {
  const log = await prisma.emailLog.findUnique({ where: { id: logId } });
  if (!log) return { success: false, error: 'EmailLog not found' };
  if (log.status === 'sent') return { success: true };

  const payload = (log.payload || {}) as Record<string, unknown>;
  const html = String(payload._html || '');
  const text = String(payload._text || '');
  const idempotencyKey = typeof payload._idempotencyKey === 'string' ? payload._idempotencyKey : undefined;

  const provider = getEmailProvider();
  const message: EmailMessage = {
    to: log.email,
    subject: log.subject,
    html,
    text,
    tag: log.template,
    idempotencyKey,
  };

  const attempt = log.attempts + 1;
  let result: SendResult;
  try {
    result = await provider.send(message);
  } catch (err) {
    result = {
      success: false,
      error: err instanceof Error ? err.message : String(err),
      retriable: true,
    };
  }

  if (result.success) {
    await prisma.emailLog.update({
      where: { id: logId },
      data: {
        status: 'sent',
        attempts: attempt,
        provider: provider.name,
        providerMessageId: result.providerMessageId,
        sentAt: new Date(),
        lastError: null,
      },
    });
    return { success: true };
  }

  const exhausted = attempt >= log.maxAttempts;
  const permanent = result.retriable === false;
  const moveToFailed = exhausted || permanent;

  if (moveToFailed) {
    await prisma.emailLog.update({
      where: { id: logId },
      data: {
        status: 'failed',
        attempts: attempt,
        provider: provider.name,
        lastError: result.error?.slice(0, 2000),
      },
    });
    console.error(
      `[email:queue] ${log.template} → ${log.email} permanently failed after ${attempt} attempt(s): ${result.error}`
    );
    return { success: false, error: result.error, movedToFailed: true };
  }

  const delay = Math.min(BASE_BACKOFF_SECONDS * 2 ** (attempt - 1), MAX_BACKOFF_SECONDS);
  const nextAt = new Date(Date.now() + delay * 1000);
  await prisma.emailLog.update({
    where: { id: logId },
    data: {
      status: 'queued',
      attempts: attempt,
      provider: provider.name,
      lastError: result.error?.slice(0, 2000),
      scheduledFor: nextAt,
    },
  });
  console.warn(
    `[email:queue] ${log.template} → ${log.email} attempt ${attempt} failed, retrying at ${nextAt.toISOString()}: ${result.error}`
  );
  return { success: false, error: result.error, movedToFailed: false };
}

/**
 * Dunning — core service
 *
 * Three entry points drive the state machine:
 *
 *  • recordPaymentFailure(...)   — called by webhooks + Stripe on `invoice.payment_failed`.
 *                                   Opens (or updates) a FailedPayment, sends the initial
 *                                   notification email, schedules the first retry.
 *
 *  • recordPaymentRecovered(...) — called by webhooks on `payment.succeeded` / `invoice.paid`.
 *                                   Closes any open FailedPayment for the user, unsuspends
 *                                   the account, sends the recovered confirmation email.
 *
 *  • processDueRetries()         — called by cron. Walks all FailedPayment rows whose
 *                                   nextRetryAt ≤ now, sends the appropriate email, increments
 *                                   the attempt counter, and if we've hit maxAttempts the
 *                                   account is suspended.
 *
 * The service deliberately does NOT attempt provider-side charge retries — Whop and
 * Stripe already run their own retry schedules on the underlying invoice. Our job is
 * to nudge the customer to update their card so the provider's next attempt succeeds.
 */

import { prisma } from '@/lib/db';
import { logPlatformEvent } from '@/lib/audit';
import {
  MAX_ATTEMPTS,
  RETRY_INTERVALS_MS,
  attemptLabel,
  computeNextRetry,
} from './scheduler';
import { sendDunningEmail } from './emails';
import { emailTypeForAttempt, type DunningEmailVars } from './templates';
import { suspendAccount, unsuspendAccount } from './suspension';

const PLAN_PRICES_USD: Record<string, number> = {
  starter: 9,
  creator: 29,
  pro: 59,
  studio: 149,
};

const PLAN_NAMES: Record<string, string> = {
  starter: 'Starter Plan',
  creator: 'Creator Plan',
  pro: 'Pro Plan',
  studio: 'Studio Plan',
};

// ─── PUBLIC API ──────────────────────────────────────────────────

export interface PaymentFailureInput {
  userId?: string;
  userEmail?: string;
  provider: 'whop' | 'stripe';
  providerPaymentId?: string;
  providerMembershipId?: string;
  planId?: string;
  amountCents?: number;
  failureCode?: string;
  failureMessage?: string;
  raw?: unknown;
}

export interface PaymentRecoveredInput {
  userId?: string;
  userEmail?: string;
  provider: 'whop' | 'stripe';
  providerPaymentId?: string;
  planId?: string;
}

/** Webhook entry — a charge failed at the provider. */
export async function recordPaymentFailure(input: PaymentFailureInput) {
  const user = await resolveUser(input);
  if (!user) {
    console.warn('[dunning] recordPaymentFailure: could not resolve user', {
      userEmail: input.userEmail,
      userId: input.userId,
    });
    return null;
  }

  const planId = input.planId || user.subscriptionStatus;
  const planName = PLAN_NAMES[planId || ''] || planId || 'subscription';
  const amountCents = input.amountCents ?? (PLAN_PRICES_USD[planId || ''] ?? 0) * 100;

  // Collapse duplicate failures: if we already have an open row for this user/membership, update it.
  const existing = await prisma.failedPayment.findFirst({
    where: {
      userId: user.id,
      provider: input.provider,
      status: { in: ['pending', 'retrying'] },
      ...(input.providerMembershipId ? { providerMembershipId: input.providerMembershipId } : {}),
    },
    orderBy: { createdAt: 'desc' },
  });

  const now = new Date();

  if (existing) {
    // Don't reset attempt count — provider retried and failed again.
    await prisma.failedPayment.update({
      where: { id: existing.id },
      data: {
        failureCode: input.failureCode ?? existing.failureCode,
        failureMessage: input.failureMessage ?? existing.failureMessage,
        providerPaymentId: input.providerPaymentId ?? existing.providerPaymentId,
        rawWebhookData: (input.raw ?? existing.rawWebhookData) as object,
      },
    });
    logPlatformEvent({
      action: 'dunning.failure.duplicate',
      entityType: 'failed_payment',
      entityId: existing.id,
      userId: user.id,
      userEmail: user.email,
      newValue: { failureCode: input.failureCode },
    }).catch(() => {});
    return existing;
  }

  const failed = await prisma.failedPayment.create({
    data: {
      userId: user.id,
      provider: input.provider,
      providerPaymentId: input.providerPaymentId,
      providerMembershipId: input.providerMembershipId,
      planId,
      planName,
      amountCents,
      status: 'pending',
      attemptCount: 0,
      maxAttempts: MAX_ATTEMPTS,
      nextRetryAt: computeNextRetry(now, 0),
      firstFailedAt: now,
      failureCode: input.failureCode,
      failureMessage: input.failureMessage,
      rawWebhookData: input.raw as object | undefined,
    },
  });

  await prisma.user.update({
    where: { id: user.id },
    data: { dunningState: 'grace' },
  });

  logPlatformEvent({
    action: 'dunning.failure.opened',
    entityType: 'failed_payment',
    entityId: failed.id,
    userId: user.id,
    userEmail: user.email,
    newValue: { planId, amountCents, failureCode: input.failureCode },
  }).catch(() => {});

  // Fire the initial email + first attempt inline so the user hears from us immediately.
  await executeAttempt(failed.id);

  return failed;
}

/** Webhook entry — a charge succeeded after a failure. */
export async function recordPaymentRecovered(input: PaymentRecoveredInput) {
  const user = await resolveUser(input);
  if (!user) return null;

  const open = await prisma.failedPayment.findFirst({
    where: {
      userId: user.id,
      status: { in: ['pending', 'retrying', 'suspended'] },
    },
    orderBy: { createdAt: 'desc' },
  });
  if (!open) return null;

  const wasSuspended = open.status === 'suspended' || user.suspendedAt !== null;

  await prisma.failedPayment.update({
    where: { id: open.id },
    data: {
      status: 'recovered',
      resolvedAt: new Date(),
      recoveryPaymentId: input.providerPaymentId,
      nextRetryAt: null,
    },
  });

  if (wasSuspended) {
    await unsuspendAccount(user.id, input.planId || open.planId || 'starter');
  } else {
    await prisma.user.update({
      where: { id: user.id },
      data: { dunningState: 'recovered' },
    });
  }

  logPlatformEvent({
    action: 'dunning.recovered',
    entityType: 'failed_payment',
    entityId: open.id,
    userId: user.id,
    userEmail: user.email,
    newValue: {
      attempts: open.attemptCount,
      durationMs: Date.now() - open.firstFailedAt.getTime(),
      wasSuspended,
    },
  }).catch(() => {});

  const planName = PLAN_NAMES[open.planId || ''] || open.planName || 'subscription';
  await sendDunningEmail({
    failedPaymentId: open.id,
    userId: user.id,
    recipient: user.email,
    type: 'recovered',
    vars: buildVars(user, open, planName),
  });

  return open;
}

/** Cron entry — process any failed payments whose nextRetryAt has elapsed. */
export async function processDueRetries(limit: number = 100): Promise<{
  processed: number;
  suspended: number;
  emailed: number;
  errors: number;
}> {
  const now = new Date();
  const due = await prisma.failedPayment.findMany({
    where: {
      status: { in: ['pending', 'retrying'] },
      nextRetryAt: { lte: now },
    },
    orderBy: { nextRetryAt: 'asc' },
    take: limit,
  });

  let processed = 0;
  let suspended = 0;
  let emailed = 0;
  let errors = 0;

  for (const fp of due) {
    try {
      const result = await executeAttempt(fp.id);
      processed++;
      if (result.emailed) emailed++;
      if (result.suspended) suspended++;
    } catch (err) {
      errors++;
      console.error('[dunning] processDueRetries attempt failed', fp.id, err);
    }
  }

  return { processed, suspended, emailed, errors };
}

/** Admin/manual entry — force a retry attempt for a specific FailedPayment. */
export async function triggerManualRetry(failedPaymentId: string): Promise<void> {
  await prisma.failedPayment.update({
    where: { id: failedPaymentId },
    data: { nextRetryAt: new Date() },
  });
  await executeAttempt(failedPaymentId);
}

/** Admin entry — mark a failed payment as abandoned (stop dunning, don't suspend). */
export async function markAbandoned(failedPaymentId: string, reason: string): Promise<void> {
  const fp = await prisma.failedPayment.findUnique({ where: { id: failedPaymentId } });
  if (!fp) return;
  await prisma.failedPayment.update({
    where: { id: failedPaymentId },
    data: {
      status: 'abandoned',
      resolvedAt: new Date(),
      nextRetryAt: null,
    },
  });
  logPlatformEvent({
    action: 'dunning.abandoned',
    entityType: 'failed_payment',
    entityId: failedPaymentId,
    userId: fp.userId,
    newValue: { reason, attempts: fp.attemptCount },
  }).catch(() => {});
}

// ─── INTERNALS ───────────────────────────────────────────────────

async function executeAttempt(failedPaymentId: string): Promise<{ emailed: boolean; suspended: boolean }> {
  const fp = await prisma.failedPayment.findUnique({
    where: { id: failedPaymentId },
    include: { user: true },
  });
  if (!fp || (fp.status !== 'pending' && fp.status !== 'retrying')) {
    return { emailed: false, suspended: false };
  }

  const attemptNumber = fp.attemptCount + 1;
  const now = new Date();

  const attempt = await prisma.dunningAttempt.create({
    data: {
      failedPaymentId: fp.id,
      attemptNumber,
      scheduledFor: fp.nextRetryAt ?? now,
      executedAt: now,
      outcome: 'pending',
    },
  });

  const isFinalRetryBeforeSuspension = attemptNumber >= fp.maxAttempts;
  const emailType = emailTypeForAttempt(attemptNumber, fp.maxAttempts);
  const planName = PLAN_NAMES[fp.planId || ''] || fp.planName || 'subscription';

  // Send the notification email for this step.
  let emailOk = false;
  if (fp.user?.email) {
    const days = daysUntilSuspension(fp.firstFailedAt, attemptNumber, fp.maxAttempts);
    const result = await sendDunningEmail({
      failedPaymentId: fp.id,
      userId: fp.userId,
      recipient: fp.user.email,
      type: emailType,
      vars: buildVars(fp.user, fp, planName, attemptNumber, days),
    });
    emailOk = result.ok;
  }

  // Update FailedPayment state — schedule next retry or suspend.
  const shouldSuspend = isFinalRetryBeforeSuspension;
  const nextRetry = shouldSuspend
    ? null
    : computeNextRetry(fp.firstFailedAt, attemptNumber);

  await prisma.failedPayment.update({
    where: { id: fp.id },
    data: {
      status: shouldSuspend ? 'suspended' : 'retrying',
      attemptCount: attemptNumber,
      lastAttemptAt: now,
      nextRetryAt: nextRetry,
      resolvedAt: shouldSuspend ? now : null,
    },
  });

  await prisma.user.update({
    where: { id: fp.userId },
    data: { dunningState: shouldSuspend ? 'suspended' : 'retrying' },
  });

  let suspendedNow = false;
  if (shouldSuspend) {
    await suspendAccount(fp.userId, 'dunning');
    // In addition to final_warning we just sent, send the suspension confirmation.
    if (fp.user?.email) {
      await sendDunningEmail({
        failedPaymentId: fp.id,
        userId: fp.userId,
        recipient: fp.user.email,
        type: 'suspension',
        vars: buildVars(fp.user, fp, planName, attemptNumber, 0),
      });
    }
    suspendedNow = true;
  }

  await prisma.dunningAttempt.update({
    where: { id: attempt.id },
    data: {
      outcome: shouldSuspend ? 'suspended' : emailOk ? 'email_sent' : 'error',
      notes: attemptLabel(attemptNumber),
    },
  });

  logPlatformEvent({
    action: shouldSuspend ? 'dunning.suspended' : 'dunning.attempt',
    entityType: 'failed_payment',
    entityId: fp.id,
    userId: fp.userId,
    userEmail: fp.user?.email,
    newValue: { attemptNumber, emailType, emailOk, nextRetryAt: nextRetry },
  }).catch(() => {});

  return { emailed: emailOk, suspended: suspendedNow };
}

function daysUntilSuspension(firstFailedAt: Date, completedAttempts: number, maxAttempts: number): number {
  if (completedAttempts >= maxAttempts) return 0;
  const finalOffset = RETRY_INTERVALS_MS[maxAttempts - 1];
  const suspendAt = firstFailedAt.getTime() + finalOffset;
  const days = Math.max(0, Math.ceil((suspendAt - Date.now()) / (24 * 60 * 60 * 1000)));
  return days;
}

function buildVars(
  user: { email: string; displayName?: string | null },
  fp: { planId: string | null; planName: string | null; amountCents: number; nextRetryAt: Date | null; suspendedAt?: Date | null; failureMessage?: string | null },
  planName: string,
  attemptNumber: number = 0,
  daysUntilSuspension: number = 0
): DunningEmailVars {
  return {
    displayName: user.displayName ?? null,
    email: user.email,
    planName,
    amountUsd: fp.amountCents / 100,
    attemptNumber,
    nextRetryAt: fp.nextRetryAt ?? null,
    daysUntilSuspension,
    failureMessage: fp.failureMessage ?? null,
  };
}

async function resolveUser(input: { userId?: string; userEmail?: string }) {
  if (input.userId) {
    const byId = await prisma.user.findUnique({
      where: { id: input.userId },
      select: {
        id: true,
        email: true,
        displayName: true,
        subscriptionStatus: true,
        suspendedAt: true,
      },
    });
    if (byId) return byId;
  }
  if (input.userEmail) {
    return prisma.user.findFirst({
      where: { email: input.userEmail },
      select: {
        id: true,
        email: true,
        displayName: true,
        subscriptionStatus: true,
        suspendedAt: true,
      },
    });
  }
  return null;
}

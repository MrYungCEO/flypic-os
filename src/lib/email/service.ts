/**
 * High-level email actions — call these from webhooks, cron, business logic.
 *
 * Each action:
 *   1. Renders its template
 *   2. Respects user `emailPreferences` (transactional always send)
 *   3. Enqueues via `enqueueEmail` (which handles retry)
 *
 * Errors are caught and logged — email failures must never block the
 * calling webhook or API response.
 */

import { prisma } from '@/lib/db';
import { enqueueEmail } from './queue';
import { renderWelcome } from './templates/welcome';
import { renderPaymentReceipt } from './templates/payment-receipt';
import { renderWeeklySummary } from './templates/weekly-summary';
import { renderSupportReply } from './templates/support-reply';
import { renderBugUpdate, type BugUpdateVars } from './templates/bug-update';
import { renderAnnouncement, type AnnouncementVars } from './templates/announcement';

type EmailPrefs = {
  marketing?: boolean;
  weeklySummary?: boolean;
  lowCredits?: boolean;
};

function readPrefs(raw: unknown): EmailPrefs {
  if (!raw || typeof raw !== 'object') return {};
  return raw as EmailPrefs;
}

// ─── Welcome ───────────────────────────────────────────────────────────

export async function sendWelcomeEmail(params: {
  userId: string;
  email: string;
  displayName?: string | null;
  credits: number;
}): Promise<void> {
  try {
    const { subject, html, text } = renderWelcome({
      displayName: params.displayName,
      email: params.email,
      credits: params.credits,
    });

    await enqueueEmail({
      userId: params.userId,
      email: params.email,
      template: 'welcome',
      subject,
      html,
      text,
      payload: { userId: params.userId, credits: params.credits },
      idempotencyKey: `welcome:${params.userId}`,
    });
  } catch (err) {
    console.error('[email:service] sendWelcomeEmail failed:', err);
  }
}

// ─── Payment receipt ───────────────────────────────────────────────────

export async function sendPaymentReceiptEmail(params: {
  userId: string;
  email: string;
  displayName?: string | null;
  planName: string;
  planId: string;
  creditsGranted: number;
  amountUsd: number;
  paidAt?: Date;
  receiptNumber?: string;
  isCreditPack: boolean;
}): Promise<void> {
  try {
    const paidAt = params.paidAt ?? new Date();
    const { subject, html, text } = renderPaymentReceipt({
      displayName: params.displayName,
      email: params.email,
      planName: params.planName,
      planId: params.planId,
      creditsGranted: params.creditsGranted,
      amountUsd: params.amountUsd,
      paidAt,
      receiptNumber: params.receiptNumber,
      isCreditPack: params.isCreditPack,
    });

    await enqueueEmail({
      userId: params.userId,
      email: params.email,
      template: 'payment-receipt',
      subject,
      html,
      text,
      payload: {
        planId: params.planId,
        planName: params.planName,
        amountUsd: params.amountUsd,
        creditsGranted: params.creditsGranted,
        receiptNumber: params.receiptNumber,
      },
      idempotencyKey: params.receiptNumber
        ? `receipt:${params.receiptNumber}`
        : `receipt:${params.userId}:${params.planId}:${paidAt.getTime()}`,
    });
  } catch (err) {
    console.error('[email:service] sendPaymentReceiptEmail failed:', err);
  }
}

// ─── Low credit warning (retired) ──────────────────────────────────────
//
// FlyPic no longer has credits: every model runs on the user's own AI keys,
// so there is no balance to run low. These exports are kept so existing
// callers compile; they intentionally send nothing.

type LowCreditThreshold = 20 | 10 | 5;

/** No-op: there is no credit balance, so no low-credit email is ever sent. */
export async function checkLowCreditThreshold(_params: {
  userId: string;
  currentCredits: number;
  previousCredits: number;
}): Promise<void> {
  return;
}

/** No-op: the low-credit email is retired. */
export async function sendLowCreditEmail(_params: {
  userId: string;
  email: string;
  displayName?: string | null;
  creditsRemaining: number;
  thresholdPercent: LowCreditThreshold;
  subscriptionStatus: string;
}): Promise<void> {
  return;
}

// ─── Support reply ─────────────────────────────────────────────────────

export async function sendSupportReplyEmail(params: {
  userId: string;
  email: string;
  displayName?: string | null;
  ticketId: string;
  ticketSubject: string;
  replyBody: string;
  messageId: string;
  staffName?: string | null;
}): Promise<void> {
  try {
    const { subject, html, text } = renderSupportReply({
      displayName: params.displayName,
      email: params.email,
      ticketSubject: params.ticketSubject,
      ticketId: params.ticketId,
      replyBody: params.replyBody,
      staffName: params.staffName,
    });

    await enqueueEmail({
      userId: params.userId,
      email: params.email,
      template: 'support-reply',
      subject,
      html,
      text,
      payload: {
        ticketId: params.ticketId,
        messageId: params.messageId,
      },
      idempotencyKey: `support-reply:${params.messageId}`,
    });
  } catch (err) {
    console.error('[email:service] sendSupportReplyEmail failed:', err);
  }
}

// ─── Bug update broadcast ──────────────────────────────────────────────

export async function sendBugUpdateEmail(params: {
  userId: string;
  email: string;
  displayName?: string | null;
  broadcastId: string;
} & BugUpdateVars): Promise<void> {
  try {
    const { subject, html, text } = renderBugUpdate(params);
    await enqueueEmail({
      userId: params.userId,
      email: params.email,
      template: 'bug-update',
      subject,
      html,
      text,
      payload: {
        broadcastId: params.broadcastId,
        bugId: params.bugId,
        statusTone: params.statusTone,
      },
      idempotencyKey: `bug-update:${params.broadcastId}:${params.userId}`,
    });
  } catch (err) {
    console.error('[email:service] sendBugUpdateEmail failed:', err);
  }
}

// ─── Announcement broadcast ────────────────────────────────────────────

export async function sendAnnouncementEmail(params: {
  userId: string;
  email: string;
  displayName?: string | null;
  broadcastId: string;
} & AnnouncementVars): Promise<void> {
  try {
    const { subject, html, text } = renderAnnouncement(params);
    await enqueueEmail({
      userId: params.userId,
      email: params.email,
      template: 'announcement',
      subject,
      html,
      text,
      payload: {
        broadcastId: params.broadcastId,
      },
      idempotencyKey: `announcement:${params.broadcastId}:${params.userId}`,
    });
  } catch (err) {
    console.error('[email:service] sendAnnouncementEmail failed:', err);
  }
}

// ─── Weekly summary ────────────────────────────────────────────────────

export async function sendWeeklySummaryEmail(params: {
  userId: string;
  email: string;
  displayName?: string | null;
  weekStart: Date;
  weekEnd: Date;
  totalGenerations: number;
  imagesGenerated: number;
  videosGenerated: number;
  creditsUsed: number;
  creditsRemaining: number;
  topModel?: string | null;
  topPromptSnippet?: string | null;
  currentStreak: number;
}): Promise<void> {
  try {
    // Respect opt-out
    const user = await prisma.user.findUnique({
      where: { id: params.userId },
      select: { emailPreferences: true },
    });
    const prefs = readPrefs(user?.emailPreferences);
    if (prefs.weeklySummary === false) return;

    const { subject, html, text } = renderWeeklySummary(params);

    await enqueueEmail({
      userId: params.userId,
      email: params.email,
      template: 'weekly-summary',
      subject,
      html,
      text,
      payload: {
        weekStart: params.weekStart.toISOString(),
        weekEnd: params.weekEnd.toISOString(),
        totalGenerations: params.totalGenerations,
        creditsUsed: params.creditsUsed,
      },
      idempotencyKey: `weekly:${params.userId}:${params.weekStart.toISOString().slice(0, 10)}`,
    });

    await prisma.user.update({
      where: { id: params.userId },
      data: { lastWeeklySummaryAt: new Date() },
    });
  } catch (err) {
    console.error('[email:service] sendWeeklySummaryEmail failed:', err);
  }
}

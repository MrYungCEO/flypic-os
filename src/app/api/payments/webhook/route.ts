/**
 * FlyPic Unified Payment Webhook Handler
 *
 * Handles webhooks from all payment providers. Pure BYOK: a payment sets the
 * user's PLAN TIER (which unlocks features — src/lib/plans/features.ts). No
 * credits are granted; usage runs on the user's own provider keys.
 * Includes referral commission tracking for affiliate system.
 */

import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { getProvider } from '@/lib/payments';
import type { PaymentProviderType } from '@/lib/payments/types';
import { ReferralService } from '@/lib/referral';
import { logPlatformEvent } from '@/lib/audit';
import { captureWebhookFailure, captureMessage } from '@/lib/monitoring/sentry';
import { sendPaymentReceiptEmail } from '@/lib/email';
import { recordPaymentFailure, recordPaymentRecovered } from '@/lib/dunning';
import { recordWebhookHealth, type WebhookSource } from '@/lib/status/webhook-health';
import { resolvePurchase, providerPaymentIdFromRaw } from '@/lib/plans/purchase';

/** Canonical plan prices in USD (dollars, not cents) */
const PLAN_PRICES_USD: Record<string, number> = {
  starter: 9,
  pro: 29,
  // Archived plans (existing subscribers only)
  creator: 99,
  studio: 149,
  // Grand opening credit packs
  'starter-drop': 9,
  'creator-pack': 29,
  'studio-bundle': 99,
  'founders-vault': 199,
};

const PLAN_NAMES: Record<string, string> = {
  starter: 'Starter Plan',
  creator: 'Creator Plan',
  pro: 'Pro Plan',
  studio: 'Studio Plan',
  // Grand opening credit packs
  'starter-drop': 'Starter Drop (Grand Opening)',
  'creator-pack': 'Creator Pack (Grand Opening)',
  'studio-bundle': 'Studio Bundle (Grand Opening)',
  'founders-vault': "Founder's Vault (Grand Opening)",
};

export async function POST(request: Request) {
  const started = Date.now();
  try {
    // Determine provider from request headers or path
    const provider = detectProvider(request);

    if (!provider) {
      captureMessage('Could not determine payment provider', {
        surface: 'webhook.payments',
        level: 'error',
        extras: { url: request.url, headers: Object.fromEntries(request.headers) },
      });
      recordWebhookHealth('payments', false, {
        error: 'unknown provider',
        latencyMs: Date.now() - started,
      });
      return NextResponse.json({ error: 'Unknown provider' }, { status: 400 });
    }

    console.log(`[Webhook] Processing ${provider} webhook`);

    // Get the provider instance and handle the webhook
    const paymentProvider = getProvider(provider);
    const event = await paymentProvider.handleWebhook(request.clone());

    console.log(`[Webhook] Event type: ${event.type}`, {
      userId: event.data.userId,
      planId: event.data.planId,
      credits: event.data.credits,
      amountUsd: event.data.amountUsd,
    });

    // Process the event
    switch (event.type) {
      case 'payment.succeeded':
        await handlePaymentSucceeded(event.data);
        // If this payment recovered an open failure, close the dunning record.
        await recordPaymentRecovered({
          userId: event.data.userId,
          userEmail: event.data.userEmail,
          provider: event.provider === 'stripe' ? 'stripe' : 'whop',
          providerPaymentId: (event.data.raw as { id?: string })?.id,
          planId: event.data.planId,
        }).catch(err => console.error('[Webhook] dunning recovered error', err));
        break;

      case 'payment.failed':
        await handlePaymentFailed(event.data, event.provider);
        break;

      case 'membership.activated':
        await handleMembershipActivated(event.data);
        break;

      case 'payment.refunded':
        await handlePaymentRefunded(event.data);
        break;

      case 'membership.deactivated':
        await handleMembershipDeactivated(event.data);
        break;

      default:
        console.log(`[Webhook] Unhandled event type: ${event.type}`);
    }

    recordWebhookHealth((provider === 'stripe' ? 'stripe' : 'whop') as WebhookSource, true, {
      latencyMs: Date.now() - started,
    });
    return NextResponse.json({ received: true });
  } catch (error) {
    // Determine provider for better Sentry grouping even in the error path.
    let provider: string | undefined;
    try {
      provider = detectProvider(request) || undefined;
    } catch {
      /* ignore */
    }
    captureWebhookFailure(provider || 'payments', error, {
      extras: { url: request.url },
    });
    recordWebhookHealth((provider === 'stripe' ? 'stripe' : provider === 'whop' ? 'whop' : 'payments') as WebhookSource, false, {
      error: (error as any)?.message ?? 'handler failed',
      latencyMs: Date.now() - started,
    });
    return NextResponse.json(
      { error: 'Webhook processing failed' },
      { status: 500 }
    );
  }
}

/**
 * Detect which payment provider sent the webhook
 */
function detectProvider(request: Request): PaymentProviderType | null {
  const url = new URL(request.url);

  const providerParam = url.searchParams.get('provider');
  if (providerParam) return providerParam as PaymentProviderType;

  if (request.headers.get('whop-signature')) return 'whop';
  if (request.headers.get('stripe-signature')) return 'stripe';

  return 'whop';
}

/**
 * Resolve the actual USD amount for a payment.
 * Whop may send amount in dollars or not at all — we always
 * cross-reference against our canonical plan prices.
 */
function resolveAmountUsd(rawAmount: number | undefined, planId: string | undefined): number {
  const canonical = planId ? PLAN_PRICES_USD[planId] : undefined;

  // If Whop sent a value and it looks reasonable (within 2x of plan price), use it
  if (rawAmount && rawAmount > 0) {
    // Guard against cents-vs-dollars confusion: if value > 10x canonical, it's probably cents
    if (canonical && rawAmount > canonical * 5) {
      console.warn(`[Webhook] amountUsd ${rawAmount} looks like cents for ${planId} ($${canonical}), dividing by 100`);
      return rawAmount / 100;
    }
    return rawAmount;
  }

  // Fallback to canonical plan price
  if (canonical) return canonical;

  console.warn(`[Webhook] Could not resolve amountUsd for planId=${planId}, rawAmount=${rawAmount}`);
  return 0;
}

/**
 * Handle successful payment - set the plan tier and record referral commission
 */
async function handlePaymentSucceeded(data: {
  userId?: string;
  userEmail?: string;
  planId?: string;
  credits?: number;
  membershipId?: string;
  amountUsd?: number;
  raw: unknown;
}) {
  const { userEmail, credits, planId, membershipId } = data;

  if (!userEmail) {
    console.error('[Webhook] No user email in payment event');
    return;
  }

  // Pure BYOK: a payment unlocks a plan tier, never credits.
  void credits;

  // Resolve accurate USD amount
  const amountUsd = resolveAmountUsd(data.amountUsd, planId);
  const planName = PLAN_NAMES[planId || ''] || planId || 'Unknown';

  console.log(`[Webhook] Payment for ${userEmail} (${planId} @ $${amountUsd})`);

  // Find or create user by email
  let user = await prisma.user.findFirst({
    where: { email: userEmail },
  });

  const isNewUser = !user;

  if (!user) {
    console.log(`[Webhook] Creating new user for ${userEmail}`);
    user = await prisma.user.create({
      data: {
        id: `whop_${Date.now()}`,
        email: userEmail,
        // Tier is set below (free until then).
        subscriptionStatus: 'free',
        role: 'user',
      },
    });
  }

  // Determine if this is a first payment or renewal
  const previousStatus = user.subscriptionStatus;
  const isFirstPayment = previousStatus === 'free' || isNewUser;

  // Plan id → tier. A subscription plan sets the tier (which unlocks its
  // features — see src/lib/plans/features.ts). Legacy credit packs are no
  // longer sold; one that still arrives (or an unmapped id) is recorded but
  // changes nothing.
  const purchase = resolvePurchase(planId, previousStatus);
  const isCreditPack = purchase.isCreditPack;
  const whopPaymentId = providerPaymentIdFromRaw(data.raw);
  const paymentRow = {
    userId: user.id,
    provider: 'whop',
    providerMembershipId: membershipId,
    planId: planId || 'unknown',
    planName,
    type: isCreditPack ? 'credit-pack' : (isFirstPayment ? 'subscription' : 'renewal'),
    status: 'succeeded',
    amountCents: Math.round(amountUsd * 100),
    creditsGranted: 0,
    isFirstPayment,
    isRecurring: !isFirstPayment,
    rawWebhookData: data.raw as object,
  };

  // Idempotent grant: claim the payment id and apply credits + tier in ONE
  // transaction. Payment.providerPaymentId is unique, so a redelivered or
  // concurrent webhook for the same payment cannot grant twice — and if the
  // grant fails the claim rolls back so the provider's retry can succeed.
  const userId = user.id;
  const applied = await prisma.$transaction(async (tx) => {
    if (whopPaymentId) {
      const existing = await tx.payment.findUnique({
        where: { providerPaymentId: whopPaymentId },
        select: { id: true, status: true },
      });
      if (existing && existing.status !== 'failed') {
        return false; // already processed (succeeded / refunded)
      }
      if (existing) {
        // A previously failed attempt for this payment has now succeeded.
        const claimed = await tx.payment.updateMany({
          where: { id: existing.id, status: 'failed' },
          data: paymentRow,
        });
        if (claimed.count === 0) return false;
      } else {
        await tx.payment.create({ data: { ...paymentRow, providerPaymentId: whopPaymentId } });
      }
    } else {
      // No payment id to dedupe on — record it and grant, as before.
      await tx.payment.create({ data: paymentRow });
    }

    // Set the plan tier — this is what unlocks the plan's features.
    await tx.user.update({
      where: { id: userId },
      data: {
        ...(purchase.tier && { subscriptionStatus: purchase.tier }),
        defaultPrivate: true,
        whopMembershipId: membershipId || undefined,
      },
    });
    return true;
  }).catch((err: any) => {
    // Unique-constraint race: another delivery of the same payment won.
    if (err?.code === 'P2002') return false;
    throw err;
  });

  if (!applied) {
    console.log(`[Webhook] Duplicate payment ${whopPaymentId} for ${userEmail} — already processed, skipping`);
    return;
  }

  console.log(purchase.tier ? `[Webhook] Set plan to ${purchase.tier} for user ${user.id}` : `[Webhook] Payment recorded for user ${user.id} — no plan tier for "${planId}"`);

  // Enqueue payment receipt email (queued, retried by cron on failure)
  try {
    await sendPaymentReceiptEmail({
      userId: user.id,
      email: userEmail,
      displayName: user.displayName,
      planName,
      planId: planId || 'unknown',
      creditsGranted: 0,
      amountUsd,
      receiptNumber: whopPaymentId,
      isCreditPack,
    });
  } catch (emailError) {
    console.error('[Webhook] Failed to enqueue receipt email:', emailError);
  }

  // Log payment event
  logPlatformEvent({
    action: isCreditPack ? 'payment.credit_pack' : isFirstPayment ? 'payment.subscription' : 'payment.renewal',
    entityType: 'payment',
    entityId: user.id,
    userId: user.id,
    userEmail,
    newValue: { plan: planName, tier: purchase.tier, amountUsd },
    metadata: { planId, membershipId, isCreditPack, isFirstPayment, tier: purchase.tier },
  }).catch(() => {});

  console.log(`[Webhook] Payment recorded: $${amountUsd} for ${planName}`);

  // Activate + convert referral on first payment
  if (isFirstPayment) {
    try {
      const activation = await ReferralService.activateReferral(user.id);
      if (activation) {
        console.log(`[Webhook] Referral activated for ${user.id}`);
      }
      const conversion = await ReferralService.convertReferral(user.id, amountUsd);
      if (conversion) {
        console.log(`[Webhook] Referral converted for ${user.id}`);
      }
    } catch (error) {
      console.error('[Webhook] Error activating/converting referral:', error);
    }
  }

  // Record referral commission with accurate plan amount
  if (amountUsd > 0) {
    try {
      const transactionType = isFirstPayment ? 'subscription' : 'renewal';

      const commissionResult = await ReferralService.recordCommission(
        user.id,
        amountUsd,
        transactionType,
        {
          planId,
          planName,
          whopPaymentId,
          whopMembershipId: membershipId,
        }
      );

      if (commissionResult) {
        console.log(
          `[Webhook] Commission: $${commissionResult.commissionUsd.toFixed(2)} (${(commissionResult.commissionRate * 100).toFixed(0)}% of profit on $${amountUsd}) for ${planName}`
        );
      }
    } catch (error) {
      console.error('[Webhook] Error recording referral commission:', error);
    }
  }
}

/**
 * Handle membership activation
 */
async function handleMembershipActivated(data: {
  userId?: string;
  userEmail?: string;
  membershipId?: string;
  raw: unknown;
}) {
  const { userEmail, membershipId } = data;
  if (!userEmail) return;

  console.log(`[Webhook] Membership activated for ${userEmail}`);

  await prisma.user.updateMany({
    where: { email: userEmail },
    data: { whopMembershipId: membershipId },
  });
}

/**
 * Handle payment refund — reverse affiliate commission
 */
async function handlePaymentRefunded(data: {
  userId?: string;
  userEmail?: string;
  membershipId?: string;
  amountUsd?: number;
  raw: unknown;
}) {
  const whopPaymentId = providerPaymentIdFromRaw(data.raw);
  if (!whopPaymentId) {
    console.warn('[Webhook] Refund event missing payment ID, cannot reverse commission');
    return;
  }

  console.log(`[Webhook] Processing refund for payment ${whopPaymentId}`);

  try {
    const reversed = await ReferralService.reverseCommission(whopPaymentId, 'payment refunded');
    if (reversed) {
      console.log(`[Webhook] Commission reversed for refunded payment ${whopPaymentId}`);
    }
  } catch (error) {
    console.error('[Webhook] Error reversing commission on refund:', error);
  }

  // Update payment record if exists
  try {
    await prisma.payment.updateMany({
      where: { providerPaymentId: whopPaymentId },
      data: { status: 'refunded' },
    });
  } catch (error) {
    console.error('[Webhook] Error updating payment status on refund:', error);
  }
}

/**
 * Handle a failed charge — opens/updates a FailedPayment, emails the user,
 * schedules the next retry, and suspends the account if max attempts are hit.
 */
async function handlePaymentFailed(
  data: {
    userId?: string;
    userEmail?: string;
    planId?: string;
    membershipId?: string;
    amountUsd?: number;
    providerPaymentId?: string;
    failureCode?: string;
    failureMessage?: string;
    raw: unknown;
  },
  provider: PaymentProviderType
) {
  const amountUsd = resolveAmountUsd(data.amountUsd, data.planId);

  console.log(
    `[Webhook] Payment failed: ${data.userEmail} ${data.planId} ($${amountUsd}) — ${data.failureCode || 'unknown'}`
  );

  try {
    await recordPaymentFailure({
      userId: data.userId,
      userEmail: data.userEmail,
      provider: provider === 'stripe' ? 'stripe' : 'whop',
      providerPaymentId: data.providerPaymentId,
      providerMembershipId: data.membershipId,
      planId: data.planId,
      amountCents: Math.round(amountUsd * 100),
      failureCode: data.failureCode,
      failureMessage: data.failureMessage,
      raw: data.raw,
    });
  } catch (err) {
    console.error('[Webhook] Dunning recordPaymentFailure failed', err);
  }

  // Also record a Payment row so revenue analytics reflect the failed attempt.
  try {
    const user = data.userEmail
      ? await prisma.user.findFirst({ where: { email: data.userEmail }, select: { id: true } })
      : null;
    if (user) {
      await prisma.payment.create({
        data: {
          userId: user.id,
          provider,
          providerPaymentId: data.providerPaymentId,
          providerMembershipId: data.membershipId,
          planId: data.planId || 'unknown',
          planName: PLAN_NAMES[data.planId || ''] || data.planId || 'Unknown',
          type: 'subscription',
          status: 'failed',
          amountCents: Math.round(amountUsd * 100),
          creditsGranted: 0,
          rawWebhookData: data.raw as object,
          metadata: { failureCode: data.failureCode, failureMessage: data.failureMessage },
        },
      });
    }
  } catch (err) {
    // Non-fatal — duplicate providerPaymentId collisions are expected when Whop retries.
    console.warn('[Webhook] Failed to record Payment row for failure', err);
  }
}

/**
 * Handle membership deactivation (cancellation, failed payment)
 */
async function handleMembershipDeactivated(data: {
  userId?: string;
  userEmail?: string;
  membershipId?: string;
  raw: unknown;
}) {
  const { userEmail } = data;
  if (!userEmail) return;

  console.log(`[Webhook] Membership deactivated for ${userEmail}`);

  await prisma.user.updateMany({
    where: { email: userEmail },
    data: { subscriptionStatus: 'free' },
  });
}

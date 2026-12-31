/**
 * What a successful payment does to a user's plan.
 *
 * Pure — used by the payments webhook and unit-tested, so the
 * "checkout → webhook → tier → features unlock" line can't silently drift.
 */

import { PLAN_FEATURES, tierForPlanId, type Feature, type PlanTier } from './features';

export interface PurchaseEffect {
  /** Tier to store on User.subscriptionStatus; null = leave the tier as it is */
  tier: PlanTier | null;
  /** Retired one-time credit pack — no longer sold; grants nothing */
  isCreditPack: boolean;
  /** Features the user has after this purchase */
  unlocks: Feature[];
}

const CREDIT_PACK_IDS = ['starter-drop', 'creator-pack', 'studio-bundle', 'founders-vault'];

export function isCreditPackId(planId: string | null | undefined): boolean {
  return !!planId && CREDIT_PACK_IDS.includes(planId.toLowerCase());
}

/**
 * @param planId  internal plan id from the payment provider mapping
 * @param currentStatus the user's current User.subscriptionStatus
 */
export function resolvePurchase(planId: string | null | undefined, currentStatus?: string | null): PurchaseEffect {
  const isCreditPack = isCreditPackId(planId);
  const tier = isCreditPack ? null : tierForPlanId(planId);
  const effective = tier ?? tierForPlanId(currentStatus) ?? 'free';
  return { tier, isCreditPack, unlocks: PLAN_FEATURES[effective] };
}

/**
 * Stable id for a payment, used as the idempotency key (Payment.providerPaymentId).
 * Prefers the payment object's own id (`data.id`, e.g. `pay_…`) — the same
 * across redeliveries and across succeeded/failed/refunded events for that
 * payment — and falls back to the envelope id.
 */
export function providerPaymentIdFromRaw(raw: unknown): string | undefined {
  const payload = raw as { id?: unknown; data?: { id?: unknown } } | null | undefined;
  const id = payload?.data?.id ?? payload?.id;
  return typeof id === 'string' && id.length > 0 ? id : undefined;
}

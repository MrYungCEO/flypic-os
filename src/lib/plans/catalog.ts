/**
 * Sales catalog: what every pricing / upgrade surface shows.
 *
 * Only the SELLABLE tiers (Free, Starter $9, Pro $29) are ever listed. The
 * archived Creator/Studio plans are filtered out here even if a payment
 * provider still reports them, so no surface can show a $99/$149 card.
 *
 * Pure (no server imports) — shared by /api/plans and the client modals.
 */

import {
  FREE_DAILY_IMAGE_LIMIT,
  PLAN_FEATURES,
  PLAN_LABELS,
  PLAN_PRICES,
  PLAN_TIERS,
  featureLabel,
  isPlanTier,
  type PlanTier,
} from './features';

/** Shown on every plan: usage on the user's own keys is never metered. */
export const BYOK_UNLIMITED_LABEL = 'Unlimited generations with your own AI keys';
export const FREE_DAILY_LABEL = `${FREE_DAILY_IMAGE_LIMIT} free images a day — no key needed`;

/** The plan highlighted as "Most popular". */
export const POPULAR_TIER: PlanTier = 'pro';

export const PLAN_DESCRIPTIONS: Record<PlanTier, string> = {
  free: `Try it free — ${FREE_DAILY_IMAGE_LIMIT} images a day`,
  starter: 'Workflows, batch & premium providers',
  pro: 'Everything — visual builder, MCP, Higgsfield',
};

/** What a plan unlocks, as display strings — derived from PLAN_FEATURES. */
export function planFeatureList(tier: PlanTier): string[] {
  const features = PLAN_FEATURES[tier].map(featureLabel);
  return tier === 'free'
    ? [FREE_DAILY_LABEL, BYOK_UNLIMITED_LABEL, ...features]
    : [BYOK_UNLIMITED_LABEL, ...features];
}

export interface CatalogPlan {
  id: PlanTier;
  name: string;
  /** USD per month */
  price: number;
  interval: 'month';
  description: string;
  features: string[];
  popular: boolean;
}

export function catalogPlan(tier: PlanTier, priceUsd: number = PLAN_PRICES[tier]): CatalogPlan {
  return {
    id: tier,
    name: PLAN_LABELS[tier],
    price: priceUsd,
    interval: 'month',
    description: PLAN_DESCRIPTIONS[tier],
    features: planFeatureList(tier),
    popular: tier === POPULAR_TIER,
  };
}

/** Static catalog (client surfaces) — Free, Starter, Pro. */
export const CATALOG_PLANS: CatalogPlan[] = PLAN_TIERS.map((tier) => catalogPlan(tier));

/**
 * Build the plan list from the payment provider's sellable plans
 * (`{ internalId, priceUsd (cents) }`). Anything that isn't a sellable tier —
 * archived Creator/Studio, credit packs — is dropped.
 */
export function buildPlanList(providerPlans: ReadonlyArray<{ internalId: string; priceUsd: number }>): CatalogPlan[] {
  const priceByTier = new Map<PlanTier, number>();
  for (const p of providerPlans) {
    if (isPlanTier(p.internalId) && p.internalId !== 'free') priceByTier.set(p.internalId, p.priceUsd / 100);
  }
  return PLAN_TIERS
    .filter((tier) => tier === 'free' || priceByTier.has(tier))
    .map((tier) => catalogPlan(tier, tier === 'free' ? 0 : priceByTier.get(tier)!));
}

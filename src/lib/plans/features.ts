/**
 * Plan → feature map.
 *
 * Plans sell FEATURE ACCESS, not usage volume. A tier unlocks surfaces (MCP,
 * workflows, scheduling, batch, premium providers…). Usage is unlimited on
 * every plan because every job runs on the user's own keys (pure BYOK —
 * there is no credit system).
 *
 * Tiers are the Whop subscription plans (src/lib/payments/providers/
 * whop.ts → internalId), which the payment webhook stores on
 * `User.subscriptionStatus`. Only Starter ($9) and Pro ($29) are sold; the
 * archived Creator/Studio plans resolve to Pro for existing subscribers. The old one-time credit packs are retired
 * (checkout refuses them); their ids stay mapped to `null` so a stray
 * webhook for one is recorded without changing the tier.
 *
 * This file is pure (no server imports) so the client can share it.
 */

/**
 * SELLABLE tiers, cheapest first. These are the only plans shown on any
 * pricing / upgrade surface: Free, Starter ($9/mo) and Pro ($29/mo).
 */
export const PLAN_TIERS = ['free', 'starter', 'pro'] as const;
export type PlanTier = (typeof PLAN_TIERS)[number];

/**
 * Archived Whop plans (no longer sold). Existing subscribers keep full Pro
 * access: their stored `subscriptionStatus` and any webhook for these plan ids
 * resolve to the tier here. Never list these on a sales surface.
 */
export const LEGACY_TIER_ALIASES: Record<string, PlanTier> = {
  creator: 'pro',
  studio: 'pro',
};

export type BaseFeature =
  | 'workflows'            // run template workflows
  | 'visualWorkflows'      // visual workflow builder (create / edit / run)
  | 'batch'                // multi-image batch generation
  | 'scheduledWorkflows'   // schedule workflows to run later
  | 'mcp'                  // MCP server / API tokens
  | 'premiumProviders'     // premium providers (Kling, Runway, Veo, Hedra direct)
  | 'higgsfield'           // Higgsfield models
  | 'localModels';         // FlyPic Desktop: local models (MiniMax H3 Motion Swap) on your own GPU

export type ConcurrencyFeature = `concurrency:${number}`;
export type Feature = BaseFeature | ConcurrencyFeature;

/** The matrix. Edit here to move a feature between plans. */
export const PLAN_FEATURES: Record<PlanTier, Feature[]> = {
  free:    ['concurrency:1', 'localModels'],
  starter: ['concurrency:3', 'workflows', 'batch', 'premiumProviders', 'localModels'],
  pro:     ['concurrency:5', 'workflows', 'visualWorkflows', 'batch', 'scheduledWorkflows', 'mcp', 'premiumProviders', 'higgsfield', 'localModels'],
};

export const PLAN_LABELS: Record<PlanTier, string> = {
  free: 'Free',
  starter: 'Starter',
  pro: 'Pro',
};

/** Monthly price in USD (matches the Whop plans in payments/providers/whop.ts). */
export const PLAN_PRICES: Record<PlanTier, number> = {
  free: 0,
  starter: 9,
  pro: 29,
};

/**
 * Free-tier teaser: image generations per UTC day on the PLATFORM key. Using
 * your own key (BYOK) is unlimited on every tier. See ./daily-limit.ts.
 */
export const FREE_DAILY_IMAGE_LIMIT = 7;

export const FEATURE_LABELS: Record<BaseFeature, string> = {
  workflows: 'Workflows',
  visualWorkflows: 'Visual workflow builder',
  batch: 'Batch generation',
  scheduledWorkflows: 'Scheduled workflows',
  mcp: 'MCP & API access',
  premiumProviders: 'Premium providers',
  higgsfield: 'Higgsfield',
  localModels: 'FlyPic Desktop (local models)',
};

/**
 * Every Whop plan id the webhook can deliver → the tier it grants.
 * Archived Creator/Studio map to Pro so existing subscribers keep full access.
 * `null` = retired one-time credit pack (nothing granted, tier unchanged).
 * Keep in sync with getPlanMappings()/getCreditPackMappings() in whop.ts —
 * a unit test asserts every id there is mapped here.
 */
export const WHOP_PLAN_TIERS: Record<string, PlanTier | null> = {
  starter: 'starter',
  pro: 'pro',
  // Archived plans — existing subscribers keep Pro.
  creator: 'pro',
  studio: 'pro',
  'starter-drop': null,
  'creator-pack': null,
  'studio-bundle': null,
  'founders-vault': null,
};

/** Tier granted by a Whop/internal plan id; null for retired credit packs / unknown ids. */
export function tierForPlanId(planId: string | null | undefined): PlanTier | null {
  if (!planId) return null;
  const key = planId.toLowerCase();
  return Object.prototype.hasOwnProperty.call(WHOP_PLAN_TIERS, key) ? WHOP_PLAN_TIERS[key] : null;
}

export function isPlanTier(value: unknown): value is PlanTier {
  return typeof value === 'string' && (PLAN_TIERS as readonly string[]).includes(value);
}

export interface PlanUser {
  subscriptionStatus?: string | null;
  role?: string | null;
}

/**
 * The user's effective tier. Admins get the top tier; unknown / missing
 * subscription values fall back to free.
 */
export function getUserPlan(user: PlanUser | null | undefined): PlanTier {
  if (!user) return 'free';
  if (user.role === 'admin') return 'pro';
  return normalizeTier(user.subscriptionStatus);
}

/** A stored subscription value → sellable tier (archived Creator/Studio → Pro, unknown → free). */
export function normalizeTier(value: string | null | undefined): PlanTier {
  const status = (value || 'free').toLowerCase();
  if (isPlanTier(status)) return status;
  return LEGACY_TIER_ALIASES[status] ?? 'free';
}

/** Max concurrent jobs for a tier (from its `concurrency:<n>` feature). */
export function getConcurrency(plan: PlanTier): number {
  for (const f of PLAN_FEATURES[plan] ?? PLAN_FEATURES.free) {
    if (f.startsWith('concurrency:')) {
      const n = parseInt(f.slice('concurrency:'.length), 10);
      if (Number.isFinite(n) && n > 0) return n;
    }
  }
  return 1;
}

/**
 * Does the plan include the feature? `concurrency:<n>` is satisfied when the
 * plan's concurrency is at least n.
 */
export function hasFeature(plan: PlanTier | string | null | undefined, feature: Feature): boolean {
  const tier: PlanTier = normalizeTier(plan);
  if (feature.startsWith('concurrency:')) {
    const wanted = parseInt(feature.slice('concurrency:'.length), 10);
    return Number.isFinite(wanted) && getConcurrency(tier) >= wanted;
  }
  return PLAN_FEATURES[tier].includes(feature);
}

/** Cheapest plan that includes the feature (what to upgrade to), or null. */
export function minimumPlanFor(feature: Feature): PlanTier | null {
  for (const tier of PLAN_TIERS) {
    if (hasFeature(tier, feature)) return tier;
  }
  return null;
}

export function featureLabel(feature: Feature): string {
  if (feature.startsWith('concurrency:')) {
    const n = feature.slice('concurrency:'.length);
    return `${n} generation${n === '1' ? '' : 's'} at once`;
  }
  return FEATURE_LABELS[feature as BaseFeature] ?? feature;
}

/** Providers (AiModel.provider) that sit behind a plan feature. */
const PROVIDER_FEATURES: Record<string, BaseFeature> = {
  higgsfield: 'higgsfield',
  kling: 'premiumProviders',
  runway: 'premiumProviders',
  veo: 'premiumProviders',
  hedra: 'premiumProviders',
};

/** Feature needed to select a model from this provider, or null if ungated. */
export function requiredFeatureForProvider(provider: string | null | undefined): BaseFeature | null {
  if (!provider) return null;
  return PROVIDER_FEATURES[provider.toLowerCase()] ?? null;
}

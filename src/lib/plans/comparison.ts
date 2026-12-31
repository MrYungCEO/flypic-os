/**
 * Pricing copy + the per-plan feature comparison matrix.
 *
 * Everything plan-specific is DERIVED from the matrix in ./features.ts
 * (PLAN_FEATURES / getConcurrency / FREE_DAILY_IMAGE_LIMIT / PLAN_PRICES), so
 * moving a feature between plans there moves it here too. The only static
 * rows are capabilities that are deliberately ungated on every plan (core
 * models, video trim) — see the comments on each.
 *
 * Honesty rule: no invented stats, ratings, user counts or testimonials.
 *
 * Pure (no server imports) — shared by every pricing / upgrade surface.
 */

import {
  FREE_DAILY_IMAGE_LIMIT,
  PLAN_PRICES,
  PLAN_TIERS,
  featureLabel,
  getConcurrency,
  hasFeature,
  type BaseFeature,
  type PlanTier,
} from './features';

/** A comparison cell: true = included, false = not included, string = a value/limit. */
export type ComparisonCell = boolean | string;

export interface ComparisonRow {
  id: string;
  label: string;
  /** Short clarifier shown under the label. */
  hint?: string;
  /** Optional link for the hint (e.g. the desktop download page). */
  href?: string;
  /** The plan feature behind the row (for gated rows). */
  feature?: BaseFeature;
  values: Record<PlanTier, ComparisonCell>;
}

export interface ComparisonGroup {
  id: string;
  label: string;
  rows: ComparisonRow[];
}

const everyPlan = (value: ComparisonCell): Record<PlanTier, ComparisonCell> =>
  Object.fromEntries(PLAN_TIERS.map((t) => [t, value])) as Record<PlanTier, ComparisonCell>;

const byPlan = (fn: (tier: PlanTier) => ComparisonCell): Record<PlanTier, ComparisonCell> =>
  Object.fromEntries(PLAN_TIERS.map((t) => [t, fn(t)])) as Record<PlanTier, ComparisonCell>;

function featureRow(feature: BaseFeature, hint?: string, label: string = featureLabel(feature)): ComparisonRow {
  return { id: feature, label, hint, feature, values: byPlan((t) => hasFeature(t, feature)) };
}

/** The full Free / Starter / Pro comparison, grouped. */
export function buildComparison(): ComparisonGroup[] {
  return [
    {
      id: 'usage',
      label: 'Usage & cost',
      rows: [
        // Pure BYOK: usage on the user's own key is never metered (see features.ts).
        { id: 'byok', label: 'Generations on your own AI keys', hint: 'Never metered by FlyPic', values: everyPlan('Unlimited') },
        { id: 'markup', label: 'FlyPic markup on generations', hint: 'Your provider bills you at its own rate', values: everyPlan('$0') },
        // daily-limit.ts: only the free tier gets platform-key images; paid tiers run on their own key.
        {
          id: 'platform',
          label: 'Images with no key needed',
          hint: 'Paid plans run on your own keys',
          values: byPlan((t) => (t === 'free' ? `${FREE_DAILY_IMAGE_LIMIT} / day` : false)),
        },
        { id: 'concurrency', label: 'Generations at once', values: byPlan((t) => String(getConcurrency(t))) },
      ],
    },
    {
      id: 'models',
      label: 'Models & tools',
      rows: [
        // Ungated: models whose provider has no plan feature (requiredFeatureForProvider → null).
        { id: 'core', label: 'Image & video generation', hint: 'Every ungated model in the studio', values: everyPlan(true) },
        // /api/video/trim has no plan gate.
        { id: 'trim', label: 'Video trim', values: everyPlan(true) },
        featureRow('premiumProviders', 'Kling, Runway, Veo, Hedra'),
        featureRow('higgsfield', undefined, 'Higgsfield models'),
        // Included on every plan (Free local-first desktop + BYOK).
        { ...featureRow('localModels', 'Local Motion Swap (MiniMax H3) on your own GPU — beta', 'FlyPic Desktop (local models)'), href: '/download' },
      ],
    },
    {
      id: 'automation',
      label: 'Automation',
      rows: [
        featureRow('workflows', 'Ready-made multi-step templates'),
        featureRow('batch', 'Many images from one prompt'),
        featureRow('visualWorkflows', 'Build your own pipelines'),
        featureRow('scheduledWorkflows', 'Run workflows on a timer'),
        featureRow('mcp', 'Let your AI agent drive FlyPic'),
      ],
    },
  ];
}

/** Monthly price spread over a 30-day month, e.g. 29 → "$0.97". Anchors the price to a daily cost. */
export function perDayLabel(tier: PlanTier): string | null {
  const price = PLAN_PRICES[tier];
  if (price <= 0) return null;
  return `$${(Math.round((price / 30) * 100) / 100).toFixed(2)}`;
}

// ─── Pain → relief copy ──────────────────────────────────────────

export interface PainRelief {
  pain: string;
  relief: string;
  /** Plan feature that delivers the relief (asserted in tests). */
  feature?: BaseFeature | 'concurrency';
}

/** Why BYOK at all — shown at the top of pricing surfaces. True on every plan. */
export const BYOK_PAINS: PainRelief[] = [
  { pain: 'Credits draining your wallet?', relief: 'Pay your AI provider directly. FlyPic adds $0 markup.' },
  { pain: 'Hitting caps mid-project?', relief: 'Generate as much as you like on your own keys — every plan.' },
  { pain: 'Surprise bills?', relief: 'Your provider bills you, so you see and control every cent.' },
];

export interface PlanPitch {
  /** Who the plan is for. */
  audience: string;
  /** Pain points this plan solves, in priority order. */
  pains: PainRelief[];
  /** Short CTA label. */
  cta: string;
}

export const PLAN_PITCH: Record<PlanTier, PlanPitch> = {
  free: {
    audience: 'Try FlyPic with no card',
    cta: 'Start free',
    pains: [
      { pain: 'Not ready to commit?', relief: `${FREE_DAILY_IMAGE_LIMIT} images a day with no key needed` },
      { pain: 'Already have a key?', relief: 'Generate unlimited on it — free' },
      { pain: 'Want to run models on your own GPU?', relief: 'FlyPic Desktop — local models, free on your hardware', feature: 'localModels' },
    ],
  },
  starter: {
    audience: 'For creators shipping every week',
    cta: 'Get Starter',
    pains: [
      { pain: 'Waiting on one render at a time?', relief: `${getConcurrency('starter')} at once, plus batch generation`, feature: 'batch' },
      { pain: 'Locked out of Kling, Runway or Veo?', relief: 'Premium providers unlocked', feature: 'premiumProviders' },
      { pain: 'Repeating the same steps?', relief: 'Run ready-made workflows', feature: 'workflows' },
    ],
  },
  pro: {
    audience: 'For automators and power users',
    cta: 'Go Pro',
    pains: [
      { pain: 'Still clicking every step by hand?', relief: 'Build and schedule your own workflows', feature: 'visualWorkflows' },
      { pain: 'Want your AI agent to drive FlyPic?', relief: 'MCP & API access', feature: 'mcp' },
      { pain: 'Need Higgsfield?', relief: `Higgsfield models, ${getConcurrency('pro')} at once`, feature: 'higgsfield' },
      { pain: 'Want to run models on your own GPU?', relief: 'FlyPic Desktop — local Motion Swap, free on your hardware', feature: 'localModels' },
    ],
  },
};

/** "Everything in <previous plan>, plus" — the features a tier adds over the one below it. */
export function planAdds(tier: PlanTier): { base: PlanTier | null; added: string[] } {
  const i = PLAN_TIERS.indexOf(tier);
  const base = i > 0 ? PLAN_TIERS[i - 1] : null;
  const added: string[] = [];
  if (!base || getConcurrency(tier) > getConcurrency(base)) added.push(featureLabel(`concurrency:${getConcurrency(tier)}`));
  for (const group of buildComparison()) {
    for (const row of group.rows) {
      if (!row.feature) continue;
      if (row.values[tier] === true && (!base || row.values[base] !== true)) added.push(row.label);
    }
  }
  return { base, added };
}

/** Objection handling — every answer is true of the current product. */
export const PRICING_FAQ: { q: string; a: string }[] = [
  {
    q: 'Do I pay FlyPic for every generation?',
    a: 'No. Generations run on your own AI provider key and your provider bills you at its own price. Your FlyPic plan is a flat monthly fee for features.',
  },
  {
    q: "What if I don't have an API key yet?",
    a: `Start on Free — you get ${FREE_DAILY_IMAGE_LIMIT} images a day with no key. When you're ready, a guided setup walks you through adding one.`,
  },
  {
    q: 'Can I cancel anytime?',
    a: 'Yes. Payments are handled securely by Whop, and you can manage or cancel your subscription from the billing portal at any time.',
  },
];

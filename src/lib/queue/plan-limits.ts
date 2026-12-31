/**
 * Per-plan generation queue limits.
 *
 * concurrency: max jobs a single user can have in `running` state at once
 * perMinute:   rolling-60s cap on jobs submitted by the user
 * priority:    higher value = drained first when the queue backs up
 *
 * Tune freely here — the values are read at call time, no restarts needed
 * beyond a normal deploy.
 */

import { getConcurrency, normalizeTier, type PlanTier } from '@/lib/plans/features';

export type { PlanTier };

export interface PlanLimits {
  concurrency: number;
  perMinute: number;
  priority: number;
}

// Concurrency comes from the plan feature map (`concurrency:<n>` in
// src/lib/plans/features.ts) so there is one source of truth per tier.
export const PLAN_LIMITS: Record<PlanTier, PlanLimits> = {
  free:    { concurrency: getConcurrency('free'),    perMinute: 5,   priority: 0 },
  starter: { concurrency: getConcurrency('starter'), perMinute: 30,  priority: 10 },
  pro:     { concurrency: getConcurrency('pro'),     perMinute: 60,  priority: 30 },
};

export function getPlanLimits(tier: string | null | undefined): PlanLimits {
  // Archived Creator/Studio subscribers get Pro limits.
  return PLAN_LIMITS[normalizeTier(tier)] ?? PLAN_LIMITS.free;
}

/**
 * Free daily image allowance (pure — shared by server and client).
 *
 * FlyPic is pure BYOK, with ONE exception: a FREE-tier user without their
 * own key may generate up to FREE_DAILY_IMAGE_LIMIT images per UTC day on the
 * platform key, as a teaser.
 *
 *   own key (BYOK), any tier      → unlimited, never counted
 *   free tier, no key             → platform key, 7 successful images / UTC day
 *   paid tier (starter/pro), no key → provider setup required (no platform use)
 *   non-image jobs, no key        → provider setup required
 *
 * Usage is counted from Generation rows (keySource='platform', type='image')
 * — see ./daily-limit-server.ts.
 */

import { FREE_DAILY_IMAGE_LIMIT, normalizeTier, type PlanTier } from './features';
import type { KeySource } from '../byok/resolve';

export { FREE_DAILY_IMAGE_LIMIT };

export const DAILY_LIMIT_CODE = 'daily_limit_reached';
/** 429 Too Many Requests — the free allowance is used up until the next UTC day. */
export const DAILY_LIMIT_STATUS = 429;

/** Start of the UTC day containing `now`. */
export function utcDayStart(now: Date = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

/** Start of the next UTC day (when the allowance resets). */
export function nextUtcDayStart(now: Date = new Date()): Date {
  return new Date(utcDayStart(now).getTime() + 24 * 60 * 60 * 1000);
}

export type ImageAccess =
  /** The user's own key — unlimited, not counted */
  | { kind: 'byok' }
  /** Free allowance on the platform key; `remaining` is before this job */
  | { kind: 'platform'; used: number; limit: number; remaining: number }
  /** Free allowance used up for today */
  | { kind: 'limit_reached'; used: number; limit: number }
  /** Needs the user's own key (paid tier, non-image job, or no platform key) */
  | { kind: 'setup_required' };

export interface ImageAccessInput {
  /** User's tier (any stored value; archived tiers normalise to Pro) */
  plan: PlanTier | string | null | undefined;
  /** Source of the user's key for the provider BEFORE the pure-BYOK policy */
  keySource: KeySource;
  /** Is a platform key configured for the provider? */
  platformKeyAvailable: boolean;
  /** Platform images counted against today's allowance */
  usedToday: number;
  /** Image generation (vs text / enhance / storyboard) */
  isImage: boolean;
  limit?: number;
}

/** The rule. BYOK always wins; the platform allowance is free-tier images only. */
export function decideImageAccess(input: ImageAccessInput): ImageAccess {
  if (input.keySource === 'byok') return { kind: 'byok' };
  const limit = input.limit ?? FREE_DAILY_IMAGE_LIMIT;
  if (!input.isImage || normalizeTier(input.plan) !== 'free' || !input.platformKeyAvailable) {
    return { kind: 'setup_required' };
  }
  const used = Math.max(0, input.usedToday);
  if (used >= limit) return { kind: 'limit_reached', used: Math.min(used, limit), limit };
  return { kind: 'platform', used, limit, remaining: limit - used };
}

export const DAILY_LIMIT_MESSAGE =
  `You've used your ${FREE_DAILY_IMAGE_LIMIT} free images today — add your own API key for unlimited, or upgrade.`;

export interface DailyLimitPayload {
  error: string;
  code: typeof DAILY_LIMIT_CODE;
  used: number;
  limit: number;
  remaining: 0;
  upgradeTo: 'starter';
  /** ISO time the allowance resets (next UTC midnight) */
  resetsAt: string;
}

/** JSON body for a refused job. Pair with DAILY_LIMIT_STATUS. */
export function dailyLimitPayload(used: number, limit: number = FREE_DAILY_IMAGE_LIMIT, now: Date = new Date()): DailyLimitPayload {
  return {
    error: DAILY_LIMIT_MESSAGE,
    code: DAILY_LIMIT_CODE,
    used,
    limit,
    remaining: 0,
    upgradeTo: 'starter',
    resetsAt: nextUtcDayStart(now).toISOString(),
  };
}

export function isDailyLimitBody(body: unknown): body is Partial<DailyLimitPayload> & { code: typeof DAILY_LIMIT_CODE } {
  return !!body && typeof body === 'object' && (body as { code?: unknown }).code === DAILY_LIMIT_CODE;
}

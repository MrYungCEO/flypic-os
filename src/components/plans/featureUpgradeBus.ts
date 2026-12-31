'use client';

/**
 * Tiny event bus so any component (or fetch wrapper) can open the shared
 * upgrade modal without prop-drilling. <FeatureUpgradeHost /> listens.
 */

import type { Feature, PlanTier } from '@/lib/plans/features';
import { DAILY_LIMIT_CODE, FREE_DAILY_IMAGE_LIMIT } from '@/lib/plans/daily-limit';

/** Must match LOCAL_PRO_REQUIRED_CODE in src/lib/local-provider/entitlement.ts (server-only module). */
const LOCAL_PRO_REQUIRED_CODE = 'local_pro_required';

export interface FeatureUpgradeRequest {
  kind?: 'feature';
  feature: Feature;
  upgradeTo?: PlanTier | null;
  /** Optional server-provided message */
  message?: string;
}

/** The free tier's 7 platform images for today are used up. */
export interface DailyLimitUpgradeRequest {
  kind: 'daily_limit';
  used: number;
  limit: number;
  /** ISO time the allowance resets */
  resetsAt?: string;
}

export type UpgradeRequest = FeatureUpgradeRequest | DailyLimitUpgradeRequest;

const EVENT = 'flypic:feature-upgrade';

function dispatch(request: UpgradeRequest): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<UpgradeRequest>(EVENT, { detail: request }));
}

export function openFeatureUpgrade(request: FeatureUpgradeRequest): void {
  dispatch({ ...request, kind: 'feature' });
}

/** Open the "you've used your free images today" panel. */
export function openDailyLimitUpgrade(request: Omit<DailyLimitUpgradeRequest, 'kind'> = { used: FREE_DAILY_IMAGE_LIMIT, limit: FREE_DAILY_IMAGE_LIMIT }): void {
  dispatch({ ...request, kind: 'daily_limit' });
}

export function onFeatureUpgrade(handler: (request: UpgradeRequest) => void): () => void {
  const listener = (e: Event) => handler((e as CustomEvent<UpgradeRequest>).detail);
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}

/**
 * If a response body is a server `feature_locked` / `local_pro_required`
 * payload (HTTP 402), open the upgrade modal and return true so the caller can stop.
 */
export function handleFeatureLocked(body: unknown): boolean {
  const b = body as { code?: string; feature?: Feature; upgradeTo?: PlanTier | null; error?: string } | null;
  if (!b || (b.code !== 'feature_locked' && b.code !== LOCAL_PRO_REQUIRED_CODE) || !b.feature) return false;
  openFeatureUpgrade({ feature: b.feature, upgradeTo: b.upgradeTo ?? null, message: b.error });
  return true;
}

/**
 * Server actions can only throw an Error message. Map the guard's
 * "<Feature> needs the <Plan> plan." message back to an upgrade prompt.
 */
export function handleFeatureLockedMessage(message: string | null | undefined, feature: Feature): boolean {
  if (!message || !/needs the .+ plan|isn't available on your plan/i.test(message)) return false;
  openFeatureUpgrade({ feature, message });
  return true;
}

/**
 * If a response body / job error is a `daily_limit_reached` payload (HTTP
 * 429), open the daily-limit upgrade panel and return true.
 */
export function handleDailyLimit(body: unknown): boolean {
  const b = body as { code?: string; used?: number; limit?: number; resetsAt?: string } | null;
  if (!b || b.code !== DAILY_LIMIT_CODE) return false;
  const limit = typeof b.limit === 'number' ? b.limit : FREE_DAILY_IMAGE_LIMIT;
  openDailyLimitUpgrade({ used: typeof b.used === 'number' ? b.used : limit, limit, resetsAt: b.resetsAt });
  return true;
}

/** Any upgrade gate (feature lock or daily limit) → open its panel. */
export function handleUpgradeGate(body: unknown): boolean {
  return handleDailyLimit(body) || handleFeatureLocked(body);
}

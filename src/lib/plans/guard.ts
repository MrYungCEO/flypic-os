/**
 * Server-side feature guard.
 *
 *   const gate = await requireFeature('mcp');
 *   if (!gate.ok) return gate.response;       // 401 / 402 JSON { error, upgradeTo }
 *
 * Gates the FEATURE SURFACE only — never how many times a user runs it.
 */

import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { hasFlypicProLicense } from '@/lib/suite-license';
import {
  featureLabel,
  getUserPlan,
  hasFeature,
  minimumPlanFor,
  requiredFeatureForProvider,
  PLAN_LABELS,
  type Feature,
  type PlanTier,
} from './features';

export interface FeatureCheck {
  allowed: boolean;
  plan: PlanTier;
  feature: Feature;
  /** Plan to upgrade to when not allowed */
  upgradeTo: PlanTier | null;
  /** Friendly message when not allowed */
  error?: string;
}

export function buildFeatureCheck(plan: PlanTier, feature: Feature): FeatureCheck {
  if (hasFeature(plan, feature)) return { allowed: true, plan, feature, upgradeTo: null };
  const upgradeTo = minimumPlanFor(feature);
  return {
    allowed: false,
    plan,
    feature,
    upgradeTo,
    error: upgradeTo
      ? `${featureLabel(feature)} needs the ${PLAN_LABELS[upgradeTo]} plan.`
      : `${featureLabel(feature)} isn't available on your plan.`,
  };
}

/** Check a feature for a known user id (MCP tokens, server actions, services). */
export async function checkFeatureForUser(userId: string, feature: Feature): Promise<FeatureCheck> {
  if (hasFlypicProLicense()) {
    return buildFeatureCheck('pro', feature);
  }
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { subscriptionStatus: true, role: true },
  });
  return buildFeatureCheck(getUserPlan(user), feature);
}

/** JSON body for a locked feature. */
export function featureLockedBody(check: FeatureCheck) {
  return {
    error: check.error || 'Upgrade required',
    code: 'feature_locked' as const,
    feature: check.feature,
    plan: check.plan,
    upgradeTo: check.upgradeTo,
  };
}

export function featureLockedResponse(check: FeatureCheck, headers?: HeadersInit): NextResponse {
  return NextResponse.json(featureLockedBody(check), { status: 402, headers });
}

export type RequireFeatureResult =
  | { ok: true; userId: string; plan: PlanTier }
  | { ok: false; response: NextResponse; check?: FeatureCheck };

/**
 * Route guard. Resolves the signed-in Clerk user (or the `userId` passed for
 * token-authenticated surfaces like MCP) and returns a 401/402 response when
 * the feature isn't on their plan.
 */
export async function requireFeature(
  feature: Feature,
  opts: { userId?: string | null; headers?: HeadersInit } = {}
): Promise<RequireFeatureResult> {
  if (hasFlypicProLicense()) {
    let resolvedUserId = opts.userId ?? null;
    if (!resolvedUserId) {
      try {
        const { auth } = await import('@/lib/auth/request-auth');
        resolvedUserId = (await auth()).userId;
      } catch {
        // Offline / local-only mode without Clerk session.
      }
    }
    const check = buildFeatureCheck('pro', feature);
    if (!check.allowed) {
      return { ok: false, check, response: featureLockedResponse(check, opts.headers) };
    }
    return { ok: true, userId: resolvedUserId ?? 'local-suite-license', plan: 'pro' };
  }

  let userId = opts.userId ?? null;
  if (!userId) {
    const { auth } = await import('@/lib/auth/request-auth'); // Clerk session or OAuth bearer
    userId = (await auth()).userId;
  }
  if (!userId) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: opts.headers }),
    };
  }

  const check = await checkFeatureForUser(userId, feature);
  if (!check.allowed) {
    return { ok: false, check, response: featureLockedResponse(check, opts.headers) };
  }
  return { ok: true, userId, plan: check.plan };
}

/** Thrown from server actions / services when a feature is locked. */
export class FeatureLockedError extends Error {
  readonly code = 'feature_locked';
  constructor(public readonly check: FeatureCheck) {
    super(check.error || 'Upgrade required');
    this.name = 'FeatureLockedError';
  }
}

/** Server-action flavour: throws FeatureLockedError instead of returning a Response. */
export async function assertFeatureForUser(userId: string, feature: Feature): Promise<PlanTier> {
  const check = await checkFeatureForUser(userId, feature);
  if (!check.allowed) throw new FeatureLockedError(check);
  return check.plan;
}

/**
 * Premium-provider selection gate: is this user allowed to pick a model from
 * `provider`? Returns null when allowed (or the provider isn't gated).
 */
export async function checkProviderAccess(userId: string, provider: string | null | undefined): Promise<FeatureCheck | null> {
  const feature = requiredFeatureForProvider(provider);
  if (!feature) return null;
  const check = await checkFeatureForUser(userId, feature);
  return check.allowed ? null : check;
}

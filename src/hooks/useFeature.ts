'use client';

/**
 * Client-side plan feature checks.
 *
 *   const { allowed, requireFeature } = useFeature('batch');
 *   if (!requireFeature()) return;   // opens the upgrade modal when locked
 *
 * The server is always the source of truth (routes return 402
 * `feature_locked`); this hook only drives lock icons and upgrade prompts.
 */

import { useCallback, useEffect, useSyncExternalStore } from 'react';
import {
  PLAN_FEATURES,
  hasFeature,
  minimumPlanFor,
  type Feature,
  type PlanTier,
} from '@/lib/plans/features';
import { openFeatureUpgrade } from '@/components/plans/featureUpgradeBus';

export interface PlanState {
  loading: boolean;
  plan: PlanTier;
  features: Feature[];
  byokEnabled: boolean;
  licenseActive: boolean;
}

const INITIAL: PlanState = {
  loading: true,
  plan: 'free',
  features: PLAN_FEATURES.free,
  byokEnabled: false,
  licenseActive: false,
};

let state: PlanState = INITIAL;
let inflight: Promise<void> | null = null;
const listeners = new Set<() => void>();

function setState(next: PlanState) {
  state = next;
  listeners.forEach((l) => l());
}

/** (Re)load the plan from the server (with offline /api/license fallback). Safe to call repeatedly. */
export function refreshPlanFeatures(): Promise<void> {
  if (inflight) return inflight;
  inflight = fetch('/api/plans/features')
    .then(async (res) => {
      if (!res.ok) throw new Error(String(res.status));
      const data = await res.json();
      const plan: PlanTier = data.plan ?? 'free';
      setState({
        loading: false,
        plan,
        features: Array.isArray(data.features) ? data.features : PLAN_FEATURES[plan],
        byokEnabled: !!data.byokEnabled,
        licenseActive: !!data.licenseActive,
      });
    })
    .catch(async () => {
      // Signed out or offline desktop mode — check local Ed25519 Suite license before defaulting to Free.
      try {
        const res = await fetch('/api/license');
        if (res.ok) {
          const lic = await res.json();
          if (lic?.active) {
            setState({
              loading: false,
              plan: 'pro',
              features: PLAN_FEATURES.pro,
              byokEnabled: true,
              licenseActive: true,
            });
            return;
          }
        }
      } catch {
        // Ignore offline/network errors and fall back to Free.
      }
      setState({
        loading: false,
        plan: 'free',
        features: PLAN_FEATURES.free,
        byokEnabled: false,
        licenseActive: false,
      });
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const getSnapshot = () => state;
const getServerSnapshot = () => INITIAL;

/** The current user's plan + feature list (shared across components). */
export function usePlanFeatures() {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  useEffect(() => {
    if (state.loading) void refreshPlanFeatures();
  }, []);

  const can = useCallback((feature: Feature) => hasFeature(snapshot.plan, feature), [snapshot.plan]);

  return { ...snapshot, can, refresh: refreshPlanFeatures };
}

/** Single-feature check with an upgrade prompt helper. */
export function useFeature(feature: Feature) {
  const { loading, plan, can } = usePlanFeatures();
  const allowed = can(feature);
  const upgradeTo = allowed ? null : minimumPlanFor(feature);

  /** Returns true when allowed; otherwise opens the upgrade modal and returns false. */
  const requireFeature = useCallback(() => {
    if (loading || allowed) return true; // while loading, let the server decide
    openFeatureUpgrade({ feature, upgradeTo });
    return false;
  }, [loading, allowed, feature, upgradeTo]);

  return { allowed, loading, plan, upgradeTo, locked: !loading && !allowed, requireFeature };
}

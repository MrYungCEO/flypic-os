'use client';

/**
 * Per-model provider readiness for the model pickers (pure BYOK).
 *
 *   const { statusFor, requireReady } = useProviderReadiness();
 *   statusFor(model).status      // 'ready' | 'setup-needed'
 *   if (!requireReady(model)) return;   // hard gate: opens the setup modal
 *
 *   ready         the user has their own active key for the model's provider
 *   setup-needed  they don't — the model cannot run until they add one
 *
 * `local` models (provider 'local', FlyPic Desktop) need no key: they are
 * ready only while the user's desktop app is online advertising them, and
 * `requireReady` opens the "open FlyPic Desktop" panel instead of key setup.
 *
 * There are no credits. The one platform fallback is the FREE tier's daily
 * image allowance (`freeImages`, 7/day on OpenRouter image models): while it
 * lasts those models are 'ready' with `freeAllowance: true`; once used up,
 * `requireReady` opens the daily-limit upgrade panel instead of the key setup.
 * The server enforces the same rules (`provider_setup_required`,
 * `daily_limit_reached`); this drives badges and the modals.
 */

import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { PROVIDER_CATALOG, isProviderId, type ProviderId } from '@/lib/byok/providers';
import { providerForModel, type ModelRef } from '@/lib/byok/model-provider';
import { PROVIDER_SETUP_CODE } from '@/lib/byok/policy';
import { openProviderSetup } from '@/components/byok/providerSetupBus';
import { sortReadyFirst } from '@/lib/byok/sort-models';
import type { PlanTier } from '@/lib/plans/features';
import { handleDailyLimit, handleFeatureLocked, openDailyLimitUpgrade, openFeatureUpgrade } from '@/components/plans/featureUpgradeBus';
import { isLocalProvider, LOCAL_WORKER_REQUIRED_CODE } from '@/lib/local-provider/catalog';
import { isLocalProvider as isOnDeviceProvider } from '@/lib/local-models/shared';

export type ReadinessStatus = 'ready' | 'setup-needed';

export interface ProviderStatus {
  id: ProviderId;
  /** The user has their own active key for it (or the provider it aliases) */
  configured: boolean;
  last4: string | null;
  requiresPlan: PlanTier | null;
}

export interface ReadinessState {
  loading: boolean;
  /** false when signed out or the status could not be loaded */
  loaded: boolean;
  cryptoConfigured: boolean;
  byokEnabled: boolean;
  plan: PlanTier;
  providers: Partial<Record<ProviderId, ProviderStatus>>;
  /** Free-tier daily image allowance on the platform key (absent = none) */
  freeImages?: FreeImagesState | null;
  /** FlyPic Desktop (`local` provider): local models runnable right now */
  local?: LocalState | null;
}

export interface LocalState {
  online: boolean;
  workersOnline: number;
  models: string[];
  /** FlyPic Desktop is Pro-only; false = show "Upgrade to Pro" instead of connect steps */
  entitled?: boolean;
}

export interface FreeImagesState {
  /** Free tier (the allowance applies) */
  eligible: boolean;
  /** A platform key is configured to serve it */
  platformAvailable: boolean;
  used: number;
  limit: number;
  remaining: number;
  resetsAt: string;
}

export interface ModelReadiness {
  status: ReadinessStatus;
  /** Provider whose key this model runs on; null = no bring-your-own-key option (unavailable) */
  provider: ProviderId | null;
  providerName: string | null;
  requiresPlan: PlanTier | null;
  /** Runs on the free daily allowance (no key) — 'exhausted' when used up today */
  freeAllowance?: 'available' | 'exhausted';
  /** Runs on the user's machine via FlyPic Desktop (no key, no credits) */
  local?: boolean;
}

export interface ReadinessModel extends ModelRef {
  name?: string | null;
}

const INITIAL: ReadinessState = {
  loading: true,
  loaded: false,
  cryptoConfigured: true,
  byokEnabled: false,
  plan: 'free',
  providers: {},
};

let state: ReadinessState = INITIAL;
let inflight: Promise<void> | null = null;
const listeners = new Set<() => void>();

function setState(next: ReadinessState) {
  state = next;
  listeners.forEach((l) => l());
}

/** (Re)load readiness from the server. Safe to call repeatedly. */
export function refreshProviderReadiness(): Promise<void> {
  if (inflight) return inflight;
  inflight = fetch('/api/byok/status')
    .then(async (res) => {
      if (!res.ok) throw new Error(String(res.status));
      const data = await res.json();
      const providers: ReadinessState['providers'] = {};
      for (const p of (Array.isArray(data.providers) ? data.providers : []) as ProviderStatus[]) {
        providers[p.id] = p;
      }
      setState({
        loading: false,
        loaded: true,
        cryptoConfigured: data.cryptoConfigured !== false,
        byokEnabled: !!data.byokEnabled,
        plan: data.plan ?? 'free',
        providers,
        freeImages: data.freeImages ?? null,
        local: data.local ?? null,
      });
    })
    .catch(() => {
      // Signed out or offline — show no setup prompts; the server still decides.
      setState({ ...state, loading: false });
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

/** Pure readiness rule — exported for tests. */
export function computeReadiness(snapshot: ReadinessState, model: ReadinessModel): ModelReadiness {
  // On-device ComfyUI models (desktop app / dev server): /api/models lists them
  // only when this server can run them, and they need no key.
  if (isOnDeviceProvider(model.provider)) {
    return { status: 'ready', provider: null, providerName: 'This computer', requiresPlan: null, local: true };
  }
  // Local (FlyPic Desktop) models: no key — ready while the desktop advertises them.
  if (isLocalProvider(model.provider)) {
    const online = !!model.modelId && !!snapshot.local?.models?.includes(model.modelId);
    const locked = snapshot.loaded && snapshot.local?.entitled === false;
    return {
      status: !snapshot.loaded || (online && !locked) ? 'ready' : 'setup-needed',
      provider: null,
      providerName: 'FlyPic Desktop',
      requiresPlan: locked ? 'pro' : null,
      local: true,
    };
  }
  const provider = providerForModel(model);
  const providerName = provider ? PROVIDER_CATALOG[provider].name : null;

  // Unknown yet (loading / signed out): don't prompt — the server decides.
  if (!snapshot.loaded) {
    return { status: 'ready', provider, providerName, requiresPlan: null };
  }
  // No bring-your-own-key option for this model → it can't run.
  if (!provider) {
    return { status: 'setup-needed', provider: null, providerName: null, requiresPlan: null };
  }

  const entry = snapshot.providers[provider];
  const free = snapshot.freeImages;
  if (!entry?.configured && provider === 'openrouter' && isImageModel(model) && free?.eligible && free.platformAvailable) {
    const available = free.remaining > 0;
    return {
      status: available ? 'ready' : 'setup-needed',
      provider,
      providerName,
      requiresPlan: entry?.requiresPlan ?? null,
      freeAllowance: available ? 'available' : 'exhausted',
    };
  }
  return {
    status: entry?.configured ? 'ready' : 'setup-needed',
    provider,
    providerName,
    requiresPlan: entry?.requiresPlan ?? null,
  };
}

function isImageModel(model: ReadinessModel): boolean {
  return !model.type || model.type === 'image';
}

/**
 * Record one platform image used (optimistic, after a successful free
 * generation) or set the server's count, so "N/7 left" updates immediately.
 */
export function noteFreeImageUsed(remaining?: number): void {
  const free = state.freeImages;
  if (!free?.eligible) return;
  const next = typeof remaining === 'number' ? Math.max(0, remaining) : Math.max(0, free.remaining - 1);
  setState({ ...state, freeImages: { ...free, remaining: next, used: free.limit - next } });
}

/**
 * If an API response / job error says a provider key is missing, open the
 * setup modal for it and return true. A `daily_limit_reached` error opens the
 * daily-limit upgrade panel instead. Use in generation error handlers so the
 * server-side hard gate also lands on the guided setup.
 */
export function handleProviderSetupError(
  data: { code?: unknown; provider?: unknown } | null | undefined,
  modelName?: string
): boolean {
  // Free daily image allowance used up → the upgrade panel, not key setup.
  if (handleDailyLimit(data)) {
    noteFreeImageUsed(0);
    return true;
  }
  // FlyPic Desktop is Pro-only → the upgrade modal.
  if (data?.code === 'local_pro_required' && handleFeatureLocked(data)) return true;
  // Local model and no FlyPic Desktop online → "open the desktop app", never a key prompt.
  if (data?.code === LOCAL_WORKER_REQUIRED_CODE) {
    openProviderSetup({ local: true, modelName });
    void refreshProviderReadiness();
    return true;
  }
  if (!data || data.code !== PROVIDER_SETUP_CODE) return false;
  openProviderSetup({ provider: isProviderId(data.provider) ? data.provider : null, modelName });
  return true;
}

export function useProviderReadiness() {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  useEffect(() => {
    if (state.loading) void refreshProviderReadiness();
  }, []);

  const statusFor = useCallback((model: ReadinessModel) => computeReadiness(snapshot, model), [snapshot]);

  /**
   * HARD GATE. Returns true when the model can run. Otherwise opens the
   * provider-setup modal and returns false — the caller must not select the
   * model / start the job.
   */
  const requireReady = useCallback(
    (model: ReadinessModel | null | undefined): boolean => {
      if (!model) return true;
      const readiness = computeReadiness(snapshot, model);
      if (readiness.status === 'ready') return true;
      if (readiness.local && readiness.requiresPlan) {
        openFeatureUpgrade({ feature: 'localModels', upgradeTo: readiness.requiresPlan });
        return false;
      }
      if (readiness.local) {
        openProviderSetup({ local: true, modelName: model.name ?? undefined });
        void refreshProviderReadiness();
        return false;
      }
      if (readiness.freeAllowance === 'exhausted' && snapshot.freeImages) {
        openDailyLimitUpgrade({ used: snapshot.freeImages.used, limit: snapshot.freeImages.limit });
        return false;
      }
      openProviderSetup({ provider: readiness.provider, modelName: model.name ?? undefined, unavailable: !readiness.provider });
      return false;
    },
    [snapshot]
  );

  /**
   * Picker ordering: models the user has a key for first, then setup-needed
   * ones; the incoming order is kept within each group. `kind` fills in the
   * model type when the rows don't carry one. No-op until readiness loads.
   */
  const sortByReadiness = useCallback(
    <T extends ReadinessModel>(models: readonly T[] | null | undefined, kind?: string | null): T[] =>
      sortReadyFirst(models ?? [], (m) => computeReadiness(snapshot, { ...m, type: m.type ?? kind }).status === 'ready'),
    [snapshot]
  );

  const configuredCount = Object.values(snapshot.providers).filter((p) => p?.last4).length;

  return { ...snapshot, configuredCount, statusFor, requireReady, sortByReadiness, refresh: refreshProviderReadiness };
}

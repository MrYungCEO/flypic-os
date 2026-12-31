/**
 * Pure-BYOK policy.
 *
 * FlyPic has no credit system: every AI job runs on the signed-in user's OWN
 * provider key. A job whose provider has no user key is refused with a
 * `provider_setup_required` error, which the client turns into the guided
 * provider-setup modal. Plans (Whop) unlock features, never usage.
 *
 * This file is pure (no server imports) so the client can share the constants.
 */

import { PROVIDER_CATALOG, type ProviderId } from './providers';

export const PROVIDER_SETUP_CODE = 'provider_setup_required';
/** 428 Precondition Required — the user must add a key before this can run. */
export const PROVIDER_SETUP_STATUS = 428;

export interface ProviderSetupPayload {
  error: string;
  code: typeof PROVIDER_SETUP_CODE;
  provider: ProviderId | null;
  providerName: string | null;
}

export function providerSetupMessage(provider: ProviderId | null): string {
  const name = provider ? PROVIDER_CATALOG[provider]?.name : null;
  return name
    ? `Add your ${name} key to use this — it's unlimited with your own key.`
    : 'This model can\'t run on your own key yet, so it isn\'t available.';
}

/** JSON body for a refused job. Pair with `PROVIDER_SETUP_STATUS`. */
export function providerSetupPayload(provider: ProviderId | null): ProviderSetupPayload {
  return {
    error: providerSetupMessage(provider),
    code: PROVIDER_SETUP_CODE,
    provider,
    providerName: provider ? PROVIDER_CATALOG[provider]?.name ?? null : null,
  };
}

export class ProviderSetupRequiredError extends Error {
  readonly code = PROVIDER_SETUP_CODE;
  readonly provider: ProviderId | null;
  constructor(provider: ProviderId | null) {
    super(providerSetupMessage(provider));
    this.name = 'ProviderSetupRequiredError';
    this.provider = provider;
  }
}

export function isProviderSetupError(err: unknown): err is ProviderSetupRequiredError {
  return !!err && typeof err === 'object' && (err as { code?: unknown }).code === PROVIDER_SETUP_CODE;
}

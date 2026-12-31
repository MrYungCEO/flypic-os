'use client';

/**
 * Tiny event bus so any model picker can open the shared provider-setup
 * modal without prop-drilling. <ProviderSetupHost /> listens.
 */

import type { ProviderId } from '@/lib/byok/providers';

export interface ProviderSetupRequest {
  /** Provider to set up. Omit to open "manage all providers". */
  provider?: ProviderId | null;
  /** Model the user just picked — shown as "To use <model>…" */
  modelName?: string;
  /** The picked model has no bring-your-own-key option, so it can't be used */
  unavailable?: boolean;
  /** The model runs on the user's machine (`local` provider): show "open FlyPic Desktop", not a key prompt */
  local?: boolean;
}

const EVENT = 'flypic:provider-setup';

export function openProviderSetup(request: ProviderSetupRequest = {}): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<ProviderSetupRequest>(EVENT, { detail: request }));
}

export function onProviderSetup(handler: (request: ProviderSetupRequest) => void): () => void {
  const listener = (e: Event) => handler((e as CustomEvent<ProviderSetupRequest>).detail ?? {});
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}

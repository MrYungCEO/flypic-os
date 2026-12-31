/**
 * Server-side hard gate for pure BYOK: turn "no user key for this provider"
 * into the `provider_setup_required` response the client's setup modal reads.
 */

import { NextResponse } from 'next/server';
import { PROVIDER_SETUP_STATUS, providerSetupPayload } from './policy';
import type { ProviderId } from './providers';

export function providerSetupResponse(provider: ProviderId | null) {
  return NextResponse.json(providerSetupPayload(provider), { status: PROVIDER_SETUP_STATUS });
}

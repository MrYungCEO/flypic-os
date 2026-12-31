/**
 * Local Suite License API
 *
 * GET  /api/license — returns current offline Ed25519 Suite license status + offer info
 * POST /api/license — verifies and saves a Suite license key to ~/.infinibot/license.jwt (0o600)
 */

import { NextResponse } from 'next/server';
import {
  SUITE_PRO_OFFER,
  hasFlypicProLicense,
  saveSuiteLicense,
  verifySuiteLicense,
} from '@/lib/suite-license';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  try {
    const result = verifySuiteLicense();
    const active = hasFlypicProLicense();

    return NextResponse.json({
      active,
      valid: result.valid,
      tier: result.tier,
      apps: result.apps,
      email: result.payload?.email ?? null,
      sub: result.payload?.sub ?? null,
      exp: result.payload?.exp ?? null,
      source: result.source,
      error: result.valid || result.code === 'no_license' ? null : result.error ?? null,
      offer: SUITE_PRO_OFFER,
    });
  } catch (error) {
    console.error('[api/license] GET error:', error);
    return NextResponse.json({ error: 'Failed to check Suite license status' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => null)) as {
      token?: unknown;
      licenseKey?: unknown;
    } | null;

    const raw =
      typeof body?.licenseKey === 'string'
        ? body.licenseKey
        : typeof body?.token === 'string'
          ? body.token
          : '';
    const trimmed = raw.trim();

    if (!trimmed) {
      return NextResponse.json(
        { error: 'Please enter a Suite license key.', code: 'missing_token' },
        { status: 400 },
      );
    }

    const verified = verifySuiteLicense(trimmed);
    if (!verified.valid || !verified.payload) {
      return NextResponse.json(
        {
          error: verified.error || 'Invalid Suite license key.',
          code: verified.code ?? 'invalid_signature',
        },
        { status: 400 },
      );
    }

    if (!verified.apps.includes('flypic')) {
      return NextResponse.json(
        {
          error: 'This license key does not include FlyPic access.',
          code: 'app_not_entitled',
        },
        { status: 400 },
      );
    }

    saveSuiteLicense(trimmed);

    const active = verified.tier === 'pro' || verified.tier === 'agency';
    return NextResponse.json({
      ok: true,
      active,
      valid: true,
      tier: verified.tier,
      apps: verified.apps,
      email: verified.payload.email ?? null,
      sub: verified.payload.sub,
      exp: verified.payload.exp,
      source: 'file',
    });
  } catch (error) {
    console.error('[api/license] POST error:', error);
    return NextResponse.json({ error: 'Failed to activate Suite license key' }, { status: 500 });
  }
}

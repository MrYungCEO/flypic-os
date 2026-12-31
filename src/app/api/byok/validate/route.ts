/**
 * POST /api/byok/validate { provider, key? }
 *
 * Runs the catalog `validate` for a provider — against the pasted key, or the
 * user's saved key when `key` is omitted. Nothing is stored.
 */

import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { PROVIDER_CATALOG, isProviderId } from '@/lib/byok/providers';
import { getStoredKeyPlaintext } from '@/lib/byok/store';
import { rateLimit } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    if (!rateLimit(`byok-validate:${userId}`, 20, 60_000).success) {
      return NextResponse.json({ error: 'Too many tests. Please wait a minute and try again.' }, { status: 429 });
    }

    const body = await req.json().catch(() => null);
    const provider = body?.provider;
    if (!isProviderId(provider)) {
      return NextResponse.json({ error: 'Unknown provider' }, { status: 400 });
    }

    let key = typeof body?.key === 'string' ? body.key.trim() : '';
    if (!key) {
      try {
        key = (await getStoredKeyPlaintext(userId, provider)) ?? '';
      } catch {
        return NextResponse.json({
          ok: false,
          live: false,
          message: "We couldn't read your saved key. Remove it and add it again.",
        });
      }
    }
    if (!key) {
      return NextResponse.json({ ok: false, live: false, reason: 'format', message: 'Paste your key first.' });
    }
    if (key.length > 512) {
      return NextResponse.json({ ok: false, live: false, reason: 'format', message: 'That key is too long — check you copied only the key.' });
    }

    const result = await PROVIDER_CATALOG[provider].validate(key);
    return NextResponse.json(result);
  } catch (error) {
    console.error('[byok/validate] failed:', (error as Error)?.message);
    return NextResponse.json({ error: 'Could not test the key. Please try again.' }, { status: 500 });
  }
}

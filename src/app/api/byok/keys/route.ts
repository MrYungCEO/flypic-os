/**
 * BYOK keys — list / save / remove the signed-in user's provider API keys.
 *
 *   GET    /api/byok/keys                    → catalog + saved state (•••• last4 only)
 *   POST   /api/byok/keys { provider, key }  → validate, encrypt, save
 *   DELETE /api/byok/keys { provider }       → remove
 *
 * Plaintext keys are never returned.
 */

import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';
import { isByokCryptoConfigured } from '@/lib/byok/crypto';
import { PROVIDER_CATALOG, isProviderId, publicCatalog } from '@/lib/byok/providers';
import { listUserKeys, saveUserKey, removeUserKey } from '@/lib/byok/store';
import { getUserPlan, hasFeature, requiredFeatureForProvider, minimumPlanFor } from '@/lib/plans/features';
import { rateLimit } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

const MAX_KEY_LENGTH = 512;

export async function GET() {
  try {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const [user, saved] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: { subscriptionStatus: true, role: true },
      }),
      listUserKeys(userId),
    ]);
    const plan = getUserPlan(user);
    const savedByProvider = new Map(saved.map((k) => [k.provider, k]));

    const providers = publicCatalog().map((entry) => {
      const feature = requiredFeatureForProvider(entry.id);
      return {
        ...entry,
        saved: savedByProvider.get(entry.id) ?? null,
        // Plan needed to *use* this provider's models (saving a key is always allowed)
        requiresPlan: feature && !hasFeature(plan, feature) ? minimumPlanFor(feature) : null,
      };
    });

    return NextResponse.json({
      configured: isByokCryptoConfigured(),
      byokEnabled: saved.some((k) => k.status === 'active'),
      plan,
      providers,
    });
  } catch (error) {
    console.error('[byok/keys] GET failed:', (error as Error)?.message);
    return NextResponse.json({ error: 'Could not load your keys' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    if (!rateLimit(`byok-save:${userId}`, 20, 60_000).success) {
      return NextResponse.json({ error: 'Too many attempts. Please wait a minute and try again.' }, { status: 429 });
    }

    const body = await req.json().catch(() => null);
    const provider = body?.provider;
    const key = typeof body?.key === 'string' ? body.key.trim() : '';

    if (!isProviderId(provider)) {
      return NextResponse.json({ error: 'Unknown provider' }, { status: 400 });
    }
    if (!key) {
      return NextResponse.json({ error: 'Paste your key first.' }, { status: 400 });
    }
    if (key.length > MAX_KEY_LENGTH) {
      return NextResponse.json({ error: 'That key is too long — check you copied only the key.' }, { status: 400 });
    }
    if (!isByokCryptoConfigured()) {
      return NextResponse.json(
        { error: "Saving your own keys isn't switched on yet. Please contact support." },
        { status: 503 }
      );
    }

    // Test before saving. A key the provider rejects (or that is clearly
    // malformed) is not saved; if the provider is just unreachable we save
    // anyway and say so.
    const validation = await PROVIDER_CATALOG[provider].validate(key);
    if (!validation.ok && validation.reason !== 'unreachable') {
      return NextResponse.json({ error: validation.message, validation }, { status: 400 });
    }

    const { summary, byokEnabled } = await saveUserKey(userId, provider, key, body?.label);
    return NextResponse.json({ success: true, saved: summary, byokEnabled, validation });
  } catch (error) {
    // Never log the request body — it contains the key.
    console.error('[byok/keys] POST failed:', (error as Error)?.message);
    return NextResponse.json({ error: 'Could not save your key. Please try again.' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => null);
    const provider = body?.provider ?? new URL(req.url).searchParams.get('provider');
    if (!isProviderId(provider)) {
      return NextResponse.json({ error: 'Unknown provider' }, { status: 400 });
    }

    const { removed, byokEnabled } = await removeUserKey(userId, provider);
    return NextResponse.json({ success: true, removed, byokEnabled });
  } catch (error) {
    console.error('[byok/keys] DELETE failed:', (error as Error)?.message);
    return NextResponse.json({ error: 'Could not remove your key. Please try again.' }, { status: 500 });
  }
}

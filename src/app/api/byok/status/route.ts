/**
 * GET /api/byok/status — per-provider readiness for the signed-in user.
 *
 *   configured   the user has their own active key for it (or the one it aliases)
 *   last4        last four characters of their own key, if any
 *   requiresPlan plan needed to use this provider's models, if locked
 *
 * Pure BYOK: a provider is usable only when `configured` — except the free
 * tier's daily image allowance on the platform key (`freeImages`), and `local`
 * models (FlyPic Desktop online — no key at all). Booleans,
 * counts and last4 only — never a key.
 */

import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth/request-auth'; // Clerk session or FlyPic OAuth bearer (scoped)
import { prisma } from '@/lib/db';
import { isByokCryptoConfigured } from '@/lib/byok/crypto';
import { PROVIDER_IDS } from '@/lib/byok/providers';
import { providerKeyCandidates } from '@/lib/byok/model-provider';
import { listUserKeys } from '@/lib/byok/store';
import { resolveProviderKeyUnrestricted } from '@/lib/byok/resolve';
import { getDailyImageUsage } from '@/lib/plans/daily-limit-server';
import { getUserPlan, hasFeature, requiredFeatureForProvider, minimumPlanFor } from '@/lib/plans/features';
import { hasFlypicProLicense } from '@/lib/suite-license';
import { localStatusForUser } from '@/lib/local-provider/workers';

export const dynamic = 'force-dynamic';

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
    const plan = hasFlypicProLicense() ? 'pro' : getUserPlan(user);
    const active = new Map(saved.filter((k) => k.status === 'active').map((k) => [k.provider, k]));

    const providers = PROVIDER_IDS.map((id) => {
      const feature = requiredFeatureForProvider(id);
      return {
        id,
        configured: providerKeyCandidates(id).some((c) => active.has(c)),
        last4: active.get(id)?.last4 ?? null,
        requiresPlan: feature && !hasFeature(plan, feature) ? minimumPlanFor(feature) : null,
      };
    });

    // Free daily image allowance (platform OpenRouter key, free tier only).
    const [usage, platform] = await Promise.all([
      getDailyImageUsage(userId, plan),
      plan === 'free' ? resolveProviderKeyUnrestricted(null, 'openrouter') : Promise.resolve(null),
    ]);
    const freeImages = { ...usage, platformAvailable: platform?.source === 'platform' };

    // `local` provider (FlyPic Desktop): which local models can run right now.
    // No key involved; never fails the status call.
    const localStatus = await localStatusForUser(userId).catch(() => null);
    const lb = (localStatus?.status === 200 ? localStatus.body : null) as { online?: boolean; workersOnline?: number; models?: string[] } | null;
    const local = { online: !!lb?.online, workersOnline: lb?.workersOnline ?? 0, models: lb?.models ?? [], entitled: hasFeature(plan, 'localModels') };

    return NextResponse.json({
      cryptoConfigured: isByokCryptoConfigured(),
      byokEnabled: active.size > 0,
      plan,
      providers,
      freeImages,
      local,
    });
  } catch (error) {
    console.error('[byok/status] GET failed:', (error as Error)?.message);
    return NextResponse.json({ error: 'Could not load your AI connections' }, { status: 500 });
  }
}

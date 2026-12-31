/**
 * GET /api/plans/features — the signed-in user's plan, the features it
 * unlocks, and their BYOK status. Drives the client `useFeature()` hook.
 */

import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth/request-auth'; // Clerk session or FlyPic OAuth bearer (scoped)
import { prisma } from '@/lib/db';
import { PLAN_FEATURES, getConcurrency, getUserPlan } from '@/lib/plans/features';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { subscriptionStatus: true, role: true, byokEnabled: true },
    });
    const plan = getUserPlan(user);

    return NextResponse.json({
      plan,
      features: PLAN_FEATURES[plan],
      concurrency: getConcurrency(plan),
      byokEnabled: !!user?.byokEnabled,
    });
  } catch (error) {
    console.error('[plans/features] Error:', error);
    return NextResponse.json({ error: 'Failed to load plan' }, { status: 500 });
  }
}

import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { ReferralService } from '@/lib/referral/service';
import { logPlatformEvent } from '@/lib/audit';

/**
 * POST /api/referral/activate - Activate a referral (user becomes active)
 * 
 * Call this when a referred user performs their first meaningful action
 * (e.g., generates their first image, completes onboarding, etc.)
 */
export async function POST() {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const result = await ReferralService.activateReferral(userId);

    if (!result) {
      return NextResponse.json({
        success: false,
        message: 'No pending referral to activate',
      });
    }

    logPlatformEvent({
      action: 'referral.activated',
      entityType: 'referral',
      userId,
      newValue: { status: result.status, activatedAt: result.activatedAt },
    }).catch(() => {});

    return NextResponse.json({
      success: true,
      message: 'Referral activated! Your referrer has been credited.',
      status: result.status,
      activatedAt: result.activatedAt,
    });
  } catch (error) {
    console.error('Activate referral error:', error);
    return NextResponse.json({ error: 'Failed to activate referral' }, { status: 500 });
  }
}

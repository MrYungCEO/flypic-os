import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { ReferralService } from '@/lib/referral/service';

/**
 * GET /api/referral/stats - Get current user's referral statistics
 */
export async function GET() {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const stats = await ReferralService.getStats(userId);
    const tiers = await ReferralService.getTiers();

    return NextResponse.json({
      ...stats,
      allTiers: tiers,
    });
  } catch (error) {
    console.error('Get referral stats error:', error);
    return NextResponse.json({ error: 'Failed to get referral stats' }, { status: 500 });
  }
}

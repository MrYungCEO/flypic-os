import { NextRequest, NextResponse } from 'next/server';
import { ReferralService } from '@/lib/referral/service';

/**
 * GET /api/referral/leaderboard - Get top referrers (public, anonymized)
 * Query: ?limit=10
 */
export async function GET(req: NextRequest) {
  try {
    const searchParams = req.nextUrl.searchParams;
    const limit = Math.min(parseInt(searchParams.get('limit') || '10'), 50);

    const leaderboard = await ReferralService.getLeaderboard(limit);

    return NextResponse.json({
      leaderboard,
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Get leaderboard error:', error);
    return NextResponse.json({ error: 'Failed to get leaderboard' }, { status: 500 });
  }
}

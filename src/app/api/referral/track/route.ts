/**
 * Referral Click Tracking API
 * 
 * POST /api/referral/track
 * Body: { code: string }
 * 
 * Tracks clicks on referral links. Called from middleware.
 */

import { NextResponse } from 'next/server';
import { ReferralService } from '@/lib/referral';
import { rateLimit, getClientIp } from '@/lib/rate-limit';

export async function POST(request: Request) {
  try {
    // Rate limit: 20 clicks per minute per IP
    const ip = getClientIp(request);
    const rl = rateLimit(`track:${ip}`, 20, 60_000);
    if (!rl.success) {
      return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
    }

    const body = await request.json();
    const { code } = body;

    if (!code || typeof code !== 'string') {
      return NextResponse.json(
        { error: 'Invalid referral code' },
        { status: 400 }
      );
    }

    // Track the click
    const tracked = await ReferralService.trackClick(code);

    if (tracked) {
      console.log(`[Referral] Tracked click for code: ${code}`);
    }

    return NextResponse.json({
      success: true,
      tracked,
    });
  } catch (error) {
    console.error('[Referral] Error tracking click:', error);
    // Don't fail the request - tracking is best-effort
    return NextResponse.json({ success: false, tracked: false });
  }
}

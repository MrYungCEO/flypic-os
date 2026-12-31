/**
 * Referral Attribution API
 *
 * POST /api/referral/attribute
 *
 * Called after user signup to attribute the referral.
 * This endpoint reads the 'ref' cookie set by the middleware.
 *
 * Called from client-side on first /app load. This is the PRIMARY
 * attribution pathway — the Clerk webhook cannot read cookies, so
 * attribution has to happen here where the user's cookies are available.
 *
 * The user record may not yet exist in our DB (the Clerk webhook that
 * creates it is async and can race with this call), so we upsert from
 * Clerk's user data before attributing.
 */

import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { auth, currentUser } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';
import { ReferralService } from '@/lib/referral';
import { rateLimit } from '@/lib/rate-limit';

export async function POST(request: Request) {
  try {
    // Get authenticated user
    const { userId } = await auth();

    if (!userId) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    // Rate limit: 5 attribution attempts per minute per user
    const rl = rateLimit(`attr:${userId}`, 5, 60_000);
    if (!rl.success) {
      return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
    }

    // Read the code from (in order): request body, cookie. The client passes
    // it in the body when it has the code from a URL param or localStorage —
    // this is the reliable path when cookies get lost through OAuth redirects.
    let referralCode: string | undefined;
    try {
      const body = await request.json().catch(() => null);
      if (body && typeof body.code === 'string' && body.code.trim()) {
        referralCode = body.code.trim();
      }
    } catch {}

    const cookieStore = await cookies();
    if (!referralCode) {
      referralCode = cookieStore.get('ref')?.value;
    }

    if (!referralCode) {
      return NextResponse.json({
        success: false,
        message: 'No referral code found',
        noCode: true,
      });
    }

    // Ensure the user exists in the DB before attribution.
    // The Clerk webhook creates the user async — it may not have fired yet,
    // so we upsert from Clerk's data here as a safety net.
    const existingUser = await prisma.user.findUnique({ where: { id: userId } });
    if (!existingUser) {
      const clerkUser = await currentUser();
      const email = clerkUser?.emailAddresses?.[0]?.emailAddress;
      if (!email) {
        return NextResponse.json({
          success: false,
          message: 'User email not available yet — retry',
        });
      }
      const displayName = [clerkUser?.firstName, clerkUser?.lastName].filter(Boolean).join(' ') || null;
      const avatarUrl = clerkUser?.imageUrl || null;

      // Handle re-registration with same email but new Clerk ID
      const existingByEmail = await prisma.user.findUnique({ where: { email } });
      if (existingByEmail) {
        await prisma.user.update({
          where: { email },
          data: { id: userId, displayName, avatarUrl },
        });
      } else {
        await prisma.user.create({
          data: {
            id: userId,
            email,
            displayName,
            avatarUrl,
            credits: 50,
            role: 'free',
            subscriptionStatus: 'free',
          },
        });
      }
    }

    // Attribute the signup
    const result = await ReferralService.attributeSignup(userId, referralCode);

    if (result.success && result.referral) {
      const creditsAwarded = result.referral.referredRewardCredits || 0;
      console.log(`[Referral] Attributed via API: ${userId} -> code ${referralCode}, credits: ${creditsAwarded}`);

      const updatedUser = await prisma.user.findUnique({
        where: { id: userId },
        select: { credits: true },
      });

      const response = NextResponse.json({
        success: true,
        creditsAwarded,
        totalCredits: updatedUser?.credits ?? 0,
        message: creditsAwarded > 0 ? `You received ${creditsAwarded} bonus credits from your referral!` : 'Referral attributed successfully.',
      });

      // Clear the cookie so it doesn't linger
      response.cookies.delete('ref');

      return response;
    }

    // Attribution failed for a deterministic reason (invalid code, already
    // attributed, self-referral) — clear the cookie so we don't retry forever.
    const response = NextResponse.json({
      success: false,
      message: result.error || 'Attribution failed',
      finalized: true,
    });
    response.cookies.delete('ref');
    return response;
  } catch (error) {
    console.error('[Referral] Attribution error:', error);
    // Transient error — leave cookie in place so client can retry
    return NextResponse.json(
      { error: 'Attribution failed' },
      { status: 500 }
    );
  }
}

/**
 * GET endpoint to check referral status
 */
export async function GET() {
  try {
    const { userId } = await auth();

    if (!userId) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    // Check if user was referred
    const referralInfo = await ReferralService.getReferralInfo(userId);

    // Check for pending cookie
    const cookieStore = await cookies();
    const pendingCode = cookieStore.get('ref')?.value;

    return NextResponse.json({
      wasReferred: referralInfo?.wasReferred || false,
      status: referralInfo?.status,
      hasPendingCode: !!pendingCode,
    });
  } catch (error) {
    console.error('[Referral] Status check error:', error);
    return NextResponse.json(
      { error: 'Failed to check status' },
      { status: 500 }
    );
  }
}

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';
import { ReferralService } from '@/lib/referral/service';

/**
 * GET /api/referral/code - Get current user's referral code (create if doesn't exist)
 */
export async function GET() {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const referralCode = await ReferralService.createReferralCode(userId);

    return NextResponse.json({
      code: referralCode.code,
      vanitySlug: referralCode.vanitySlug,
      clicks: referralCode.clicks,
      createdAt: referralCode.createdAt,
    });
  } catch (error) {
    console.error('Get referral code error:', error);
    return NextResponse.json({ error: 'Failed to get referral code' }, { status: 500 });
  }
}

/**
 * PATCH /api/referral/code - Update vanity slug
 * Body: { vanitySlug: string }
 */
export async function PATCH(req: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { vanitySlug } = await req.json();

    if (!vanitySlug || typeof vanitySlug !== 'string') {
      return NextResponse.json({ error: 'Vanity slug is required' }, { status: 400 });
    }

    // Validate slug format (alphanumeric, dashes, 3-30 chars)
    const slugRegex = /^[a-zA-Z0-9-]{3,30}$/;
    if (!slugRegex.test(vanitySlug)) {
      return NextResponse.json({
        error: 'Invalid slug format. Use 3-30 alphanumeric characters or dashes.',
      }, { status: 400 });
    }

    // Check uniqueness
    const existing = await prisma.referralCode.findUnique({
      where: { vanitySlug: vanitySlug.toLowerCase() },
    });

    if (existing && existing.userId !== userId) {
      return NextResponse.json({ error: 'Vanity slug already taken' }, { status: 409 });
    }

    // Update
    const referralCode = await prisma.referralCode.update({
      where: { userId },
      data: { vanitySlug: vanitySlug.toLowerCase() },
    });

    return NextResponse.json({
      code: referralCode.code,
      vanitySlug: referralCode.vanitySlug,
    });
  } catch (error) {
    console.error('Update vanity slug error:', error);
    return NextResponse.json({ error: 'Failed to update vanity slug' }, { status: 500 });
  }
}

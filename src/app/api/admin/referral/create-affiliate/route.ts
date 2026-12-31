/**
 * Admin Create Affiliate API
 *
 * POST /api/admin/referral/create-affiliate
 * Creates a referral code for a user and optionally auto-approves them.
 */

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';
import { ReferralService } from '@/lib/referral';

async function requireAdmin() {
  const { userId } = await auth();
  if (!userId) return null;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true },
  });

  return user?.role === 'admin' ? userId : null;
}

export async function POST(request: NextRequest) {
  try {
    const adminId = await requireAdmin();
    if (!adminId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    const body = await request.json();
    const { userId, autoApprove = true, customCommissionRate, customRecurringRate, adminNotes } = body;

    if (!userId) {
      return NextResponse.json({ error: 'userId is required' }, { status: 400 });
    }

    // Check user exists
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, displayName: true },
    });

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    // Check if already an affiliate
    const existing = await prisma.referralCode.findUnique({
      where: { userId },
    });

    if (existing) {
      // Already exists — just update approval status if needed
      const updated = await ReferralService.updateAffiliate(existing.id, {
        isApproved: autoApprove,
        ...(customCommissionRate !== undefined && { customCommissionRate }),
        ...(customRecurringRate !== undefined && { customRecurringRate }),
        ...(adminNotes !== undefined && { adminNotes }),
      });

      return NextResponse.json({
        success: true,
        created: false,
        affiliate: updated,
        message: `${user.displayName || user.email} already had a referral code — updated settings`,
      });
    }

    // Create the referral code
    const referralCode = await ReferralService.createReferralCode(userId);

    // Now update with approval and custom rates
    const affiliate = await prisma.referralCode.update({
      where: { id: referralCode.id },
      data: {
        isApproved: autoApprove,
        ...(customCommissionRate != null && { customCommissionRate }),
        ...(customRecurringRate != null && { customRecurringRate }),
        ...(adminNotes != null && { adminNotes }),
      },
      include: {
        user: { select: { id: true, email: true, displayName: true } },
      },
    });

    console.log(`[Admin] Created affiliate for ${user.email} (approved: ${autoApprove}) by admin ${adminId}`);

    return NextResponse.json({
      success: true,
      created: true,
      affiliate,
      message: `${user.displayName || user.email} is now an affiliate${autoApprove ? ' (approved)' : ' (pending)'}`,
    });
  } catch (error) {
    console.error('[Admin/CreateAffiliate] Error:', error);
    return NextResponse.json({ error: 'Failed to create affiliate' }, { status: 500 });
  }
}

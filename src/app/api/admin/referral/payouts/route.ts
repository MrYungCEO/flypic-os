/**
 * Admin Payout Management API
 *
 * GET   /api/admin/referral/payouts — list all payouts
 * PATCH /api/admin/referral/payouts — approve/reject/mark paid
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

export async function GET(request: NextRequest) {
  try {
    const adminId = await requireAdmin();
    if (!adminId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status') || 'all';
    const page = parseInt(searchParams.get('page') || '1', 10);

    const result = await ReferralService.listPayouts({ status, page, limit: 50 });

    return NextResponse.json(result);
  } catch (error) {
    console.error('[Admin/Payouts] GET error:', error);
    return NextResponse.json({ error: 'Failed to fetch payouts' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const adminId = await requireAdmin();
    if (!adminId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    const body = await request.json();
    const { payoutId, action, transactionId, notes } = body;

    if (!payoutId || !action) {
      return NextResponse.json({ error: 'payoutId and action are required' }, { status: 400 });
    }

    const validActions = ['approve', 'reject', 'paid'];
    if (!validActions.includes(action)) {
      return NextResponse.json({ error: `Invalid action. Choose: ${validActions.join(', ')}` }, { status: 400 });
    }

    const result = await ReferralService.processPayout(payoutId, action, { transactionId, notes });

    if (!result.success) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    console.log(`[Admin/Payouts] ${action} payout ${payoutId} by admin ${adminId}`);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('[Admin/Payouts] PATCH error:', error);
    return NextResponse.json({ error: 'Failed to process payout' }, { status: 500 });
  }
}

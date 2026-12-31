/**
 * Admin Affiliate Management API
 *
 * GET  /api/admin/referral/affiliates — list affiliates with stats
 * PATCH /api/admin/referral/affiliates — update affiliate (approve, custom rates, notes)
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
    const status = (searchParams.get('status') as 'all' | 'approved' | 'pending') || 'all';
    const search = searchParams.get('search') || undefined;
    const page = parseInt(searchParams.get('page') || '1', 10);
    const limit = Math.min(parseInt(searchParams.get('limit') || '50', 10), 100);
    const days = Math.max(1, Math.min(parseInt(searchParams.get('days') || '30', 10), 365));

    const [result, adminStats] = await Promise.all([
      ReferralService.listAffiliates({ status, search, page, limit }),
      ReferralService.getAdminStats(days),
    ]);

    return NextResponse.json({ ...result, stats: adminStats });
  } catch (error) {
    console.error('[Admin/Affiliates] GET error:', error);
    return NextResponse.json({ error: 'Failed to fetch affiliates' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const adminId = await requireAdmin();
    if (!adminId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    const body = await request.json();
    const { affiliateId, isApproved, customCommissionRate, customRecurringRate, adminNotes } = body;

    if (!affiliateId) {
      return NextResponse.json({ error: 'affiliateId is required' }, { status: 400 });
    }

    // Validate rates if provided
    if (customCommissionRate !== undefined && customCommissionRate !== null) {
      if (typeof customCommissionRate !== 'number' || customCommissionRate < 0 || customCommissionRate > 1) {
        return NextResponse.json({ error: 'customCommissionRate must be between 0 and 1' }, { status: 400 });
      }
    }
    if (customRecurringRate !== undefined && customRecurringRate !== null) {
      if (typeof customRecurringRate !== 'number' || customRecurringRate < 0 || customRecurringRate > 1) {
        return NextResponse.json({ error: 'customRecurringRate must be between 0 and 1' }, { status: 400 });
      }
    }

    const updated = await ReferralService.updateAffiliate(affiliateId, {
      ...(isApproved !== undefined && { isApproved }),
      ...(customCommissionRate !== undefined && { customCommissionRate }),
      ...(customRecurringRate !== undefined && { customRecurringRate }),
      ...(adminNotes !== undefined && { adminNotes }),
    });

    console.log(`[Admin/Affiliates] Updated affiliate ${affiliateId} by admin ${adminId}:`, {
      isApproved, customCommissionRate, customRecurringRate,
    });

    return NextResponse.json({ success: true, affiliate: updated });
  } catch (error) {
    console.error('[Admin/Affiliates] PATCH error:', error);
    return NextResponse.json({ error: 'Failed to update affiliate' }, { status: 500 });
  }
}

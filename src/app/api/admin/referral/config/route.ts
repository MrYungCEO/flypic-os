/**
 * Admin Referral Config API
 *
 * GET   /api/admin/referral/config — get global config
 * PATCH /api/admin/referral/config — update global config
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

export async function GET() {
  try {
    const adminId = await requireAdmin();
    if (!adminId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    const config = await ReferralService.getConfig();
    const tiers = await ReferralService.getTiers();

    return NextResponse.json({ config, tiers });
  } catch (error) {
    console.error('[Admin/Config] GET error:', error);
    return NextResponse.json({ error: 'Failed to fetch config' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const adminId = await requireAdmin();
    if (!adminId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    const body = await request.json();

    // Validate numeric fields
    const numericFields = [
      'baseCommissionRate', 'recurringCommissionRate', 'minPayoutUsd',
      'referrerCreditsOnSignup', 'referredCreditsOnSignup', 'referrerCreditsOnConvert',
      'referrerCashOnConvert', 'recurringDurationMonths', 'cookieDurationDays', 'profitMarginPercent',
    ];

    const updateData: Record<string, unknown> = {};

    for (const field of numericFields) {
      if (body[field] !== undefined) {
        const val = Number(body[field]);
        if (isNaN(val) || val < 0) {
          return NextResponse.json({ error: `${field} must be a non-negative number` }, { status: 400 });
        }
        // Commission rates must be 0-1
        if (field.includes('Rate') && val > 1) {
          return NextResponse.json({ error: `${field} must be between 0 and 1` }, { status: 400 });
        }
        // Profit margin must be 0-100
        if (field === 'profitMarginPercent' && val > 100) {
          return NextResponse.json({ error: `${field} must be between 0 and 100` }, { status: 400 });
        }
        updateData[field] = val;
      }
    }

    // Boolean fields
    if (body.enabled !== undefined) updateData.enabled = Boolean(body.enabled);
    if (body.lastTouchAttribution !== undefined) updateData.lastTouchAttribution = Boolean(body.lastTouchAttribution);

    if (Object.keys(updateData).length === 0) {
      return NextResponse.json({ error: 'No valid fields to update' }, { status: 400 });
    }

    const config = await ReferralService.updateConfig(updateData as any);

    console.log(`[Admin/Config] Updated by admin ${adminId}:`, updateData);

    return NextResponse.json({ success: true, config });
  } catch (error) {
    console.error('[Admin/Config] PATCH error:', error);
    return NextResponse.json({ error: 'Failed to update config' }, { status: 500 });
  }
}

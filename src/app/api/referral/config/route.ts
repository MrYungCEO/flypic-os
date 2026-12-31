import { NextResponse } from 'next/server';
import { ReferralService } from '@/lib/referral/service';

/**
 * GET /api/referral/config - Get public referral configuration
 * Returns reward amounts, commission rates, etc.
 */
export async function GET() {
  try {
    const config = await ReferralService.getConfig();
    const tiers = await ReferralService.getTiers();

    return NextResponse.json({
      enabled: config.enabled,
      rewards: {
        referrer: {
          creditsOnSignup: config.referrerCreditsOnSignup,
          creditsOnConvert: config.referrerCreditsOnConvert,
          cashOnConvert: config.referrerCashOnConvert,
        },
        referred: {
          creditsOnSignup: config.referredCreditsOnSignup,
        },
      },
      commission: {
        baseRate: config.baseCommissionRate,
        baseRatePercent: Math.round(config.baseCommissionRate * 100),
        recurringRate: config.recurringCommissionRate,
        recurringRatePercent: Math.round(config.recurringCommissionRate * 100),
        recurringDurationMonths: config.recurringDurationMonths,
        basedOnProfit: true,
      },
      payout: {
        minAmount: config.minPayoutUsd,
        methods: ['paypal', 'wise', 'crypto'],
      },
      tracking: {
        cookieDurationDays: config.cookieDurationDays,
        lastTouchAttribution: config.lastTouchAttribution,
      },
      tiers: tiers.map(t => ({
        name: t.name,
        minReferrals: t.minReferrals,
        commissionRatePercent: Math.round(t.commissionRate * 100),
        bonusCredits: t.bonusCredits,
        perks: t.perks,
      })),
    });
  } catch (error) {
    console.error('Get referral config error:', error);
    return NextResponse.json({ error: 'Failed to get referral config' }, { status: 500 });
  }
}

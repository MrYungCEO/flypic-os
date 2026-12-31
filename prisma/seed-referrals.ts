import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

/**
 * Seed Referral System Data
 * - ReferralConfig: Global configuration for referral rewards
 * - ReferralTier: Bronze, Silver, Gold, Partner tiers
 */

const referralConfig = {
  id: 'global',
  enabled: true,
  referrerCreditsOnSignup: 25,     // Referrer gets 25 credits when someone signs up
  referredCreditsOnSignup: 50,     // New user gets 50 bonus credits
  referrerCreditsOnConvert: 100,   // Referrer gets 100 credits when user converts to paid
  referrerCashOnConvert: 0,        // No cash bonus on conversion (can be enabled later)
  baseCommissionRate: 0.20,        // 20% commission on first payment
  recurringCommissionRate: 0.10,   // 10% recurring commission
  recurringDurationMonths: 12,     // Recurring for 12 months
  minPayoutUsd: 25.0,              // Minimum $25 for payout
  cookieDurationDays: 30,          // 30-day attribution window
  lastTouchAttribution: true,      // Use last-touch attribution
};

const referralTiers = [
  {
    name: 'Bronze',
    minReferrals: 0,
    commissionRate: 0.20,  // 20% commission
    bonusCredits: 0,
    perks: JSON.stringify([
      'Basic referral dashboard',
      'Standard referral link',
      'Email notifications',
    ]),
    isActive: true,
  },
  {
    name: 'Silver',
    minReferrals: 5,
    commissionRate: 0.25,  // 25% commission
    bonusCredits: 100,     // 100 bonus credits on reaching tier
    perks: JSON.stringify([
      'Enhanced referral dashboard',
      'Custom vanity link',
      'Priority email support',
      'Monthly performance report',
    ]),
    isActive: true,
  },
  {
    name: 'Gold',
    minReferrals: 20,
    commissionRate: 0.30,  // 30% commission
    bonusCredits: 500,     // 500 bonus credits on reaching tier
    perks: JSON.stringify([
      'Premium referral dashboard',
      'Custom vanity link',
      'Direct support channel',
      'Weekly performance report',
      'Early access to features',
      'Co-marketing opportunities',
    ]),
    isActive: true,
  },
  {
    name: 'Partner',
    minReferrals: 50,
    commissionRate: 0.40,  // 40% commission
    bonusCredits: 2000,    // 2000 bonus credits on reaching tier
    perks: JSON.stringify([
      'Partner dashboard with analytics',
      'Multiple custom vanity links',
      'Dedicated account manager',
      'Real-time performance tracking',
      'Beta feature access',
      'Co-branded landing pages',
      'Exclusive partner events',
      'Revenue share negotiations',
    ]),
    isActive: true,
  },
];

async function main() {
  console.log('🌱 Seeding referral system data...');

  // Upsert global config
  const config = await prisma.referralConfig.upsert({
    where: { id: 'global' },
    update: referralConfig,
    create: referralConfig,
  });
  console.log(`✅ ReferralConfig created/updated: ${config.id}`);

  // Upsert tiers
  for (const tier of referralTiers) {
    // Find existing tier by name
    const existing = await prisma.referralTier.findFirst({
      where: { name: tier.name },
    });

    if (existing) {
      await prisma.referralTier.update({
        where: { id: existing.id },
        data: tier,
      });
      console.log(`✅ ReferralTier updated: ${tier.name}`);
    } else {
      await prisma.referralTier.create({
        data: tier,
      });
      console.log(`✅ ReferralTier created: ${tier.name}`);
    }
  }

  console.log('');
  console.log('🎉 Referral system seeding complete!');
  console.log('');
  console.log('Tiers configured:');
  referralTiers.forEach(t => {
    console.log(`  - ${t.name}: ${t.minReferrals}+ referrals → ${(t.commissionRate * 100).toFixed(0)}% commission`);
  });
}

main()
  .catch((e) => {
    console.error('❌ Seed error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

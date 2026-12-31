import { prisma } from '@/lib/db';
import { nanoid } from 'nanoid';

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Referral System Service
 * Handles all referral-related business logic
 */
export class ReferralService {
  /**
   * Create a referral code for a user (if doesn't exist)
   */
  static async createReferralCode(userId: string) {
    let referralCode = await prisma.referralCode.findUnique({
      where: { userId },
    });

    if (!referralCode) {
      // Generate unique 8-char code
      let code = nanoid(8);
      let attempts = 0;
      
      // Ensure uniqueness
      while (attempts < 5) {
        const exists = await prisma.referralCode.findUnique({
          where: { code },
        });
        if (!exists) break;
        code = nanoid(8);
        attempts++;
      }

      referralCode = await prisma.referralCode.create({
        data: {
          userId,
          code,
          isApproved: true, // Auto-approve so referrals work immediately
        },
      });
    }

    return referralCode;
  }

  /**
   * Get referral code by code string
   */
  static async getReferralCode(code: string) {
    return prisma.referralCode.findUnique({
      where: { code },
      include: {
        user: {
          select: { id: true, displayName: true },
        },
      },
    });
  }

  /**
   * Get referral code by vanity slug
   */
  static async getReferralCodeBySlug(slug: string) {
    return prisma.referralCode.findUnique({
      where: { vanitySlug: slug },
      include: {
        user: {
          select: { id: true, displayName: true },
        },
      },
    });
  }

  /**
   * Track a click on a referral link
   */
  static async trackClick(code: string) {
    const referralCode = await prisma.referralCode.findUnique({
      where: { code },
    });

    if (!referralCode) {
      // Try vanity slug
      const bySlug = await prisma.referralCode.findUnique({
        where: { vanitySlug: code },
      });
      
      if (bySlug) {
        return prisma.referralCode.update({
          where: { id: bySlug.id },
          data: { clicks: { increment: 1 } },
        });
      }
      return null;
    }

    return prisma.referralCode.update({
      where: { id: referralCode.id },
      data: { clicks: { increment: 1 } },
    });
  }

  /**
   * Attribute a signup to a referral code
   */
  static async attributeSignup(referredUserId: string, code: string) {
    // Find referral code
    let referralCode = await prisma.referralCode.findUnique({
      where: { code },
    });

    // Try vanity slug if not found
    if (!referralCode) {
      referralCode = await prisma.referralCode.findUnique({
        where: { vanitySlug: code },
      });
    }

    if (!referralCode) {
      return { success: false, error: 'Invalid referral code' };
    }

    // Auto-approve referral codes that aren't approved yet
    if (!referralCode.isApproved) {
      await prisma.referralCode.update({
        where: { id: referralCode.id },
        data: { isApproved: true },
      });
      referralCode.isApproved = true;
      console.log(`[Referral] Auto-approved code ${referralCode.code} for user ${referralCode.userId}`);
    }

    // Don't allow self-referral
    if (referralCode.userId === referredUserId) {
      return { success: false, error: 'Cannot refer yourself' };
    }

    // Use transaction to prevent race condition on duplicate attribution
    try {
      const config = await this.getConfig();
      const referredUser = await prisma.user.findUnique({
        where: { id: referredUserId },
        select: { email: true, displayName: true }
      });

      const referral = await prisma.$transaction(async (tx) => {
        // Check uniqueness inside transaction
        const existing = await tx.referral.findUnique({
          where: { referredUserId },
        });
        if (existing) {
          throw new Error('ALREADY_ATTRIBUTED');
        }

        // Create referral atomically
        const ref = await tx.referral.create({
          data: {
            referralCodeId: referralCode!.id,
            referredUserId,
            status: 'pending',
            referredRewardCredits: config.referredCreditsOnSignup,
          },
        });

        // Pure BYOK: no signup credits are granted.

        // Credit referrer signup bonus
        if (config.referrerCreditsOnSignup > 0) {
          await tx.referral.update({
            where: { id: ref.id },
            data: { referrerRewardCredits: config.referrerCreditsOnSignup },
          });
        }

        return ref;
      });

      // Log signup event (outside transaction — non-critical)
      if (referredUser) {
        await this.logEvent(referralCode.id, 'signup', {
          referredUserEmail: this.maskEmail(referredUser.email),
          referredUserName: referredUser.displayName ?? undefined,
          creditsEarned: config.referredCreditsOnSignup,
          message: `${referredUser.displayName || 'Someone'} signed up via your link`,
        });
      }

      return { success: true, referral };
    } catch (err: any) {
      if (err.message === 'ALREADY_ATTRIBUTED' || err.code === 'P2002') {
        return { success: false, error: 'User already has a referral attribution' };
      }
      throw err;
    }
  }

  /**
   * Activate a referral (user becomes active - e.g., generates first image)
   */
  static async activateReferral(userId: string) {
    const referral = await prisma.referral.findUnique({
      where: { referredUserId: userId },
      include: { 
        referralCode: true,
        referredUser: { select: { email: true, displayName: true } }
      },
    });

    if (!referral || referral.status !== 'pending') {
      return null;
    }

    const config = await this.getConfig();

    // Update referral status (credits already awarded in attributeSignup)
    const updated = await prisma.referral.update({
      where: { id: referral.id },
      data: {
        status: 'active',
        activatedAt: new Date(),
      },
    });

    // Log activation event
    await this.logEvent(referral.referralCode.id, 'activated', {
      referredUserEmail: this.maskEmail(referral.referredUser.email),
      referredUserName: referral.referredUser.displayName ?? undefined,
      message: `${referral.referredUser.displayName || 'Your referral'} is now active!`,
    });

    return updated;
  }

  /**
   * Convert a referral (referred user makes first payment)
   */
  static async convertReferral(userId: string, purchaseAmountUsd: number) {
    const referral = await prisma.referral.findUnique({
      where: { referredUserId: userId },
      include: { referralCode: true },
    });

    if (!referral || referral.status === 'converted') {
      return null;
    }

    const config = await this.getConfig();

    // Calculate commission on profit (not revenue)
    const profitUsd = purchaseAmountUsd * (config.profitMarginPercent / 100);
    const commissionUsd = profitUsd * config.baseCommissionRate;

    // Update referral
    const updated = await prisma.referral.update({
      where: { id: referral.id },
      data: {
        status: 'converted',
        convertedAt: new Date(),
        referrerRewardCredits: { increment: config.referrerCreditsOnConvert },
        referrerRewardCash: { increment: config.referrerCashOnConvert },
        commissionEarned: { increment: commissionUsd },
      },
    });

    // Pure BYOK: no bonus credits are granted (cash commission still applies).

    // Create commission record (pass the referred user ID, not the referrer)
    await this.recordCommission(
      userId,
      purchaseAmountUsd,
      'subscription'
    );

    return updated;
  }

  /**
   * Record a commission from a referred user's purchase
   * Includes full purchase tracking for audit trail
   */
  static async recordCommission(
    referredUserId: string,
    amountUsd: number,
    transactionType: 'subscription' | 'renewal' | 'credits',
    purchaseDetails?: {
      planId?: string;
      planName?: string;
      whopPaymentId?: string;
      whopMembershipId?: string;
    }
  ) {
    // Find referral by the user who made the purchase
    const referral = await prisma.referral.findUnique({
      where: { referredUserId },
      include: { 
        referralCode: true,
        referredUser: { select: { email: true, displayName: true } }
      },
    });

    if (!referral) return null;

    // Deduplicate: skip if we already recorded a commission for this payment
    if (purchaseDetails?.whopPaymentId) {
      const existing = await prisma.referralCommission.findFirst({
        where: { whopPaymentId: purchaseDetails.whopPaymentId },
      });
      if (existing) {
        console.log(`[Referral] Skipping duplicate commission for payment ${purchaseDetails.whopPaymentId}`);
        return existing;
      }
    }

    // Auto-approve unapproved affiliates on first commission
    if (!referral.referralCode.isApproved) {
      await prisma.referralCode.update({
        where: { id: referral.referralCode.id },
        data: { isApproved: true },
      });
      console.log(`[Referral] Auto-approved affiliate ${referral.referralCode.code} on commission`);
    }

    const config = await this.getConfig();
    const tier = await this.getUserTier(referral.referralCode.userId);

    // Priority: custom per-affiliate rate > tier rate > global rate
    const isFirstPurchase = transactionType === 'subscription';
    const commissionRate = isFirstPurchase
      ? (referral.referralCode.customCommissionRate ?? tier?.currentTier?.commissionRate ?? config.baseCommissionRate)
      : (referral.referralCode.customRecurringRate ?? config.recurringCommissionRate);
    // Commission on profit, not revenue (200% ROI target = 66.67% profit margin)
    const profitUsd = amountUsd * (config.profitMarginPercent / 100);
    const commissionUsd = profitUsd * commissionRate;

    // Commission matures after 7 days (chargeback protection)
    const maturesAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    const commission = await prisma.referralCommission.create({
      data: {
        referralId: referral.id,
        transactionType,
        // Purchase tracking
        planId: purchaseDetails?.planId,
        planName: purchaseDetails?.planName,
        whopPaymentId: purchaseDetails?.whopPaymentId,
        whopMembershipId: purchaseDetails?.whopMembershipId,
        // Financial
        amountUsd,
        commissionRate,
        commissionUsd,
        // Status
        status: 'pending',
        maturesAt,
        paymentMonth: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
      },
    });

    // Update referral total commission
    await prisma.referral.update({
      where: { id: referral.id },
      data: { 
        commissionEarned: { increment: commissionUsd },
        status: isFirstPurchase ? 'converted' : referral.status,
        convertedAt: isFirstPurchase ? new Date() : referral.convertedAt,
      },
    });

    // Log event for activity feed
    await this.logEvent(referral.referralCode.id, 'commission', {
      referredUserEmail: this.maskEmail(referral.referredUser.email),
      referredUserName: referral.referredUser.displayName ?? undefined,
      planName: purchaseDetails?.planName,
      amountUsd,
      commissionUsd,
      message: `${referral.referredUser.displayName || 'Someone'} ${isFirstPurchase ? 'subscribed to' : 'renewed'} ${purchaseDetails?.planName || 'a plan'}`,
    });

    return commission;
  }

  /**
   * Reverse commissions for a refunded payment
   */
  static async reverseCommission(whopPaymentId: string, reason = 'refund') {
    const commission = await prisma.referralCommission.findFirst({
      where: { whopPaymentId },
      include: {
        referral: {
          include: {
            referralCode: true,
            referredUser: { select: { email: true, displayName: true } },
          },
        },
      },
    });

    if (!commission) {
      console.log(`[Referral] No commission found for payment ${whopPaymentId} — nothing to reverse`);
      return null;
    }

    if (commission.status === 'reversed') {
      console.log(`[Referral] Commission ${commission.id} already reversed`);
      return commission;
    }

    // Mark commission as reversed
    const reversed = await prisma.referralCommission.update({
      where: { id: commission.id },
      data: { status: 'reversed' },
    });

    // Subtract from referral total
    await prisma.referral.update({
      where: { id: commission.referralId },
      data: {
        commissionEarned: { decrement: commission.commissionUsd },
      },
    });

    // Log reversal event
    await this.logEvent(commission.referral.referralCode.id, 'commission', {
      referredUserEmail: this.maskEmail(commission.referral.referredUser.email),
      referredUserName: commission.referral.referredUser.displayName ?? undefined,
      planName: commission.planName ?? undefined,
      amountUsd: -commission.amountUsd,
      commissionUsd: -commission.commissionUsd,
      message: `Commission reversed (${reason}): -$${commission.commissionUsd.toFixed(2)} for ${commission.planName || 'unknown plan'}`,
    });

    console.log(`[Referral] Reversed commission ${commission.id}: -$${commission.commissionUsd.toFixed(2)} (${reason})`);
    return reversed;
  }

  /**
   * Log an event for the activity feed
   */
  static async logEvent(
    referralCodeId: string,
    eventType: 'click' | 'signup' | 'activated' | 'converted' | 'commission' | 'payout',
    details: {
      referredUserEmail?: string;
      referredUserName?: string;
      planName?: string;
      amountUsd?: number;
      commissionUsd?: number;
      creditsEarned?: number;
      message?: string;
    }
  ) {
    return prisma.referralEvent.create({
      data: {
        referralCodeId,
        eventType,
        referredUserEmail: details.referredUserEmail,
        referredUserName: details.referredUserName,
        planName: details.planName,
        amountUsd: details.amountUsd,
        commissionUsd: details.commissionUsd,
        creditsEarned: details.creditsEarned,
        message: details.message,
      },
    });
  }

  /**
   * Mask email for privacy (sa***@gmail.com)
   */
  static maskEmail(email: string): string {
    const [local, domain] = email.split('@');
    if (local.length <= 2) return `${local[0]}***@${domain}`;
    return `${local.substring(0, 2)}***@${domain}`;
  }

  /**
   * Get recent events for activity feed
   */
  static async getRecentEvents(userId: string, limit = 10) {
    const referralCode = await prisma.referralCode.findUnique({
      where: { userId },
    });

    if (!referralCode) return [];

    return prisma.referralEvent.findMany({
      where: { referralCodeId: referralCode.id },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }

  /**
   * Get user's current referral tier
   */
  static async getUserTier(userId: string) {
    // Count all signed-up referrals — signups should advance tier, not just
    // users who later activate or convert to paid.
    const referralCode = await prisma.referralCode.findUnique({
      where: { userId },
    });

    if (!referralCode) return null;

    const referralCount = await prisma.referral.count({
      where: {
        referralCodeId: referralCode.id,
        status: { in: ['pending', 'active', 'converted'] },
      },
    });

    // Get tier based on referral count
    const tier = await prisma.referralTier.findFirst({
      where: {
        minReferrals: { lte: referralCount },
        isActive: true,
      },
      orderBy: { minReferrals: 'desc' },
    });

    // Get next tier
    const nextTier = await prisma.referralTier.findFirst({
      where: {
        minReferrals: { gt: referralCount },
        isActive: true,
      },
      orderBy: { minReferrals: 'asc' },
    });

    return {
      currentTier: tier,
      nextTier,
      referralCount,
      referralsToNextTier: nextTier ? nextTier.minReferrals - referralCount : 0,
    };
  }

  /**
   * Get comprehensive stats for a user
   * Includes proper breakdown of pending/available/paid commissions
   */
  static async getStats(userId: string) {
    const referralCode = await prisma.referralCode.findUnique({
      where: { userId },
      include: {
        referrals: {
          include: {
            commissions: true,
            referredUser: {
              select: { email: true, displayName: true, subscriptionStatus: true }
            }
          },
        },
      },
    });

    if (!referralCode) {
      return {
        hasCode: false,
        code: null,
        vanitySlug: null,
        clicks: 0,
        totalReferrals: 0,
        pendingReferrals: 0,
        activeReferrals: 0,
        convertedReferrals: 0,
        totalEarnings: 0,
        pendingCommission: 0,
        availableBalance: 0,
        paidOut: 0,
        monthlyRevenue: [],
        planBreakdown: {},
        recentEvents: [],
        recentReferrals: [],
        tier: null,
      };
    }

    const referrals = referralCode.referrals;
    const now = new Date();

    // Calculate commission totals with maturation status
    let totalEarnings = 0;
    let pendingCommission = 0;  // Not yet matured
    let availableBalance = 0;   // Matured but not paid
    let paidOut = 0;

    // Monthly revenue breakdown (last 6 months)
    const monthlyRevenue: Record<string, { signups: number; revenue: number; commission: number }> = {};
    for (let i = 0; i < 6; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      monthlyRevenue[key] = { signups: 0, revenue: 0, commission: 0 };
    }

    // Track signups per month
    for (const ref of referrals) {
      const month = ref.attributedAt;
      const key = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`;
      if (monthlyRevenue[key]) monthlyRevenue[key].signups++;
    }

    for (const ref of referrals) {
      for (const comm of ref.commissions) {
        totalEarnings += comm.commissionUsd;

        // Monthly tracking
        const cDate = comm.createdAt;
        const key = `${cDate.getFullYear()}-${String(cDate.getMonth() + 1).padStart(2, '0')}`;
        if (monthlyRevenue[key]) {
          monthlyRevenue[key].revenue += comm.amountUsd;
          monthlyRevenue[key].commission += comm.commissionUsd;
        }

        if (comm.status === 'paid') {
          paidOut += comm.commissionUsd;
        } else if (comm.status === 'pending') {
          // Check if matured
          if (comm.maturesAt && comm.maturesAt <= now) {
            availableBalance += comm.commissionUsd;
          } else {
            pendingCommission += comm.commissionUsd;
          }
        } else if (comm.status === 'approved') {
          availableBalance += comm.commissionUsd;
        }
      }
    }

    const tier = await this.getUserTier(userId);
    
    // Get recent events for activity feed
    const recentEvents = await this.getRecentEvents(userId, 10);

    // Get recent referrals with purchase info
    const recentReferrals = referrals
      .filter(r => r.status === 'converted')
      .sort((a, b) => (b.convertedAt?.getTime() || 0) - (a.convertedAt?.getTime() || 0))
      .slice(0, 5)
      .map(r => ({
        id: r.id,
        status: r.status,
        userEmail: this.maskEmail(r.referredUser.email),
        userName: r.referredUser.displayName,
        planId: (r.referredUser as any).subscriptionStatus,
        convertedAt: r.convertedAt,
        commissionEarned: r.commissions.reduce((sum, c) => sum + c.commissionUsd, 0),
        lastPurchase: r.commissions.length > 0 ? {
          planName: r.commissions[r.commissions.length - 1].planName,
          amountUsd: r.commissions[r.commissions.length - 1].amountUsd,
          commissionUsd: r.commissions[r.commissions.length - 1].commissionUsd,
          date: r.commissions[r.commissions.length - 1].createdAt,
        } : null,
      }));

    // Plan breakdown: how many referred users on each plan
    const planBreakdown: Record<string, number> = {};
    for (const ref of referrals) {
      if (ref.status === 'converted' || ref.status === 'active') {
        const plan = (ref.referredUser as any)?.subscriptionStatus || 'free';
        planBreakdown[plan] = (planBreakdown[plan] || 0) + 1;
      }
    }

    return {
      hasCode: true,
      code: referralCode.code,
      vanitySlug: referralCode.vanitySlug,
      isApproved: referralCode.isApproved,
      clicks: referralCode.clicks,
      // Referral counts
      totalReferrals: referrals.length,
      pendingReferrals: referrals.filter(r => r.status === 'pending').length,
      activeReferrals: referrals.filter(r => r.status === 'active').length,
      convertedReferrals: referrals.filter(r => r.status === 'converted').length,
      // Financial breakdown
      totalEarnings,
      pendingCommission,
      availableBalance,
      paidOut,
      // Monthly tracking (signups + revenue + commission per month)
      monthlyRevenue: Object.entries(monthlyRevenue)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([month, data]) => ({ month, ...data })),
      // Plan distribution of referred users
      planBreakdown,
      // Activity for dashboard
      recentEvents,
      recentReferrals,
      tier,
    };
  }

  /**
   * Get leaderboard (top referrers, anonymized)
   */
  static async getLeaderboard(limit = 10) {
    const referralCodes = await prisma.referralCode.findMany({
      include: {
        referrals: {
          where: { status: { in: ['pending', 'active', 'converted'] } },
        },
        user: {
          select: { displayName: true },
        },
      },
    });

    // Calculate stats for each referrer
    const leaderboard = referralCodes
      .map(code => ({
        userId: code.userId,
        displayName: code.user?.displayName 
          ? code.user.displayName.substring(0, 2) + '***'
          : 'Anonymous',
        referralCount: code.referrals.length,
        totalCreditsEarned: code.referrals.reduce(
          (sum, r) => sum + r.referrerRewardCredits,
          0
        ),
      }))
      .filter(entry => entry.referralCount > 0)
      .sort((a, b) => b.referralCount - a.referralCount)
      .slice(0, limit)
      .map((entry, index) => ({
        rank: index + 1,
        displayName: entry.displayName,
        referralCount: entry.referralCount,
        creditsEarned: entry.totalCreditsEarned,
      }));

    return leaderboard;
  }

  /**
   * Request a payout
   */
  static async requestPayout(
    userId: string,
    method: string,
    details: {
      paypalEmail?: string;
      wiseEmail?: string;
      cryptoAddress?: string;
      cryptoNetwork?: string;
    }
  ) {
    const config = await this.getConfig();
    const stats = await this.getStats(userId);

    // Check AVAILABLE balance (matured commissions), not pending
    if (stats.availableBalance < config.minPayoutUsd) {
      return {
        success: false,
        error: `Minimum payout is $${config.minPayoutUsd}. Available balance: $${stats.availableBalance.toFixed(2)}${stats.pendingCommission > 0 ? ` (+ $${stats.pendingCommission.toFixed(2)} pending maturation)` : ''}`,
      };
    }

    // Validate method-specific fields
    if (method === 'paypal' && !details.paypalEmail) {
      return { success: false, error: 'PayPal email is required' };
    }
    if (method === 'wise' && !details.wiseEmail) {
      return { success: false, error: 'Wise email is required' };
    }
    if (method === 'crypto' && (!details.cryptoAddress || !details.cryptoNetwork)) {
      return { success: false, error: 'Crypto address and network are required' };
    }

    // Check for existing pending payout (prevent duplicates)
    const existingPending = await prisma.referralPayout.findFirst({
      where: { userId, status: { in: ['pending', 'approved', 'processing'] } },
    });
    if (existingPending) {
      return { success: false, error: 'You already have a payout request being processed' };
    }

    // Credits method: instant conversion (1.5x bonus, auto-approved)
    if (method === 'credits') {
      // Pure BYOK: there are no credits to convert a balance into. Refuse
      // rather than mark the commissions paid for nothing.
      return { success: false, error: 'Credit payouts are no longer available. Please choose a cash payout method.' };
    }

    // Cash payout: create request for admin approval
    const payout = await prisma.referralPayout.create({
      data: {
        userId,
        amountUsd: stats.availableBalance,
        method,
        paypalEmail: details.paypalEmail,
        wiseEmail: details.wiseEmail,
        cryptoAddress: details.cryptoAddress,
        cryptoNetwork: details.cryptoNetwork,
        status: 'pending',
      },
    });

    // Mark matured commissions as processing
    const referralCode = await prisma.referralCode.findUnique({
      where: { userId },
    });

    if (referralCode) {
      await prisma.referralCommission.updateMany({
        where: {
          referral: { referralCodeId: referralCode.id },
          status: 'pending',
          maturesAt: { lte: new Date() },
        },
        data: { status: 'processing' },
      });
    }

    return { success: true, payout };
  }

  /**
   * Get payout history for a user
   */
  static async getPayoutHistory(userId: string) {
    return prisma.referralPayout.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Get referral config
   */
  static async getConfig() {
    let config = await prisma.referralConfig.findUnique({
      where: { id: 'global' },
    });

    if (!config) {
      // Create default config
      config = await prisma.referralConfig.create({
        data: {
          id: 'global',
          enabled: true,
          referrerCreditsOnSignup: 25,
          referredCreditsOnSignup: 50,
          referrerCreditsOnConvert: 100,
          referrerCashOnConvert: 0,
          baseCommissionRate: 0.20,
          recurringCommissionRate: 0.10,
          recurringDurationMonths: 12,
          minPayoutUsd: 25.0,
          cookieDurationDays: 30,
          profitMarginPercent: 66.67,
          lastTouchAttribution: true,
        },
      });
    }

    return config;
  }

  /**
   * Get all tiers
   */
  static async getTiers() {
    return prisma.referralTier.findMany({
      where: { isActive: true },
      orderBy: { minReferrals: 'asc' },
    });
  }

  /**
   * Record recurring commission (for subscription renewals)
   */
  static async recordRecurringCommission(referredUserId: string, amountUsd: number) {
    const referral = await prisma.referral.findUnique({
      where: { referredUserId },
      include: { referralCode: true },
    });

    if (!referral || referral.status !== 'converted') {
      return null;
    }

    // Only approved affiliates earn recurring commissions
    if (!referral.referralCode.isApproved) {
      return null;
    }

    const config = await this.getConfig();

    // Check if within recurring duration
    const convertedAt = referral.convertedAt;
    if (!convertedAt) return null;

    const monthsSinceConversion = Math.floor(
      (Date.now() - convertedAt.getTime()) / (30 * 24 * 60 * 60 * 1000)
    );

    if (monthsSinceConversion > config.recurringDurationMonths) {
      return null;
    }

    // Record recurring commission (pass the referred user, not the referrer)
    return this.recordCommission(
      referredUserId,
      amountUsd,
      'renewal'
    );
  }

  // ─── Admin Methods ──────────────────────────────────────────────

  /**
   * List all affiliates with stats (admin)
   */
  static async listAffiliates(opts?: {
    status?: 'all' | 'approved' | 'pending';
    search?: string;
    page?: number;
    limit?: number;
  }) {
    const { status = 'all', search, page = 1, limit = 50 } = opts ?? {};

    const where: Record<string, unknown> = {};
    if (status === 'approved') where.isApproved = true;
    if (status === 'pending') where.isApproved = false;
    if (search) {
      where.OR = [
        { code: { contains: search, mode: 'insensitive' } },
        { vanitySlug: { contains: search, mode: 'insensitive' } },
        { user: { email: { contains: search, mode: 'insensitive' } } },
        { user: { displayName: { contains: search, mode: 'insensitive' } } },
      ];
    }

    const affiliatesQuery = prisma.referralCode.findMany({
      where: where as any,
      include: {
        user: { select: { id: true, email: true, displayName: true, avatarUrl: true } },
        referrals: {
          select: {
            id: true,
            status: true,
            commissionEarned: true,
            commissions: {
              select: {
                commissionUsd: true,
                amountUsd: true,
                status: true,
                maturesAt: true,
                createdAt: true,
                transactionType: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    });

    const [affiliates, total] = await Promise.all([
      affiliatesQuery,
      prisma.referralCode.count({ where: where as any }),
    ]);

    // Pull pending payouts per user (these sums are "amounts they've requested
    // but not yet been paid for" — useful to warn admins before approving new
    // payouts or issuing credits).
    const userIds = affiliates.map((a) => a.userId);
    const pendingPayoutsByUser = new Map<string, { count: number; amountUsd: number }>();
    if (userIds.length > 0) {
      const rows = await prisma.referralPayout.groupBy({
        by: ['userId'],
        where: {
          userId: { in: userIds },
          status: { in: ['pending', 'approved', 'processing'] },
        },
        _sum: { amountUsd: true },
        _count: true,
      });
      for (const r of rows) {
        pendingPayoutsByUser.set(r.userId, {
          count: r._count,
          amountUsd: r._sum.amountUsd ?? 0,
        });
      }
    }

    const now = new Date();

    return {
      affiliates: affiliates.map((a) => {
        // Flatten all commissions across this affiliate's referrals.
        const commissions = a.referrals.flatMap((r) => r.commissions);

        let lifetimeEarned = 0;   // sum of all commission.commissionUsd (any status)
        let paidOut = 0;          // status === 'paid'
        let processing = 0;       // admin-approved, awaiting disbursement
        let availableMatured = 0; // pending + matures <= now → payable
        let pendingUnmatured = 0; // pending + matures > now → chargeback window
        let reversed = 0;         // refunded / clawed back
        let lifetimeRevenue = 0;  // sum of amountUsd — what the referred users paid

        let lastCommissionAt: Date | null = null;

        for (const c of commissions) {
          lifetimeEarned += c.commissionUsd;
          lifetimeRevenue += c.amountUsd;
          if (!lastCommissionAt || c.createdAt > lastCommissionAt) lastCommissionAt = c.createdAt;

          switch (c.status) {
            case 'paid':
              paidOut += c.commissionUsd;
              break;
            case 'processing':
              processing += c.commissionUsd;
              break;
            case 'approved':
              availableMatured += c.commissionUsd;
              break;
            case 'pending':
              if (c.maturesAt && c.maturesAt <= now) availableMatured += c.commissionUsd;
              else pendingUnmatured += c.commissionUsd;
              break;
            case 'reversed':
              reversed += c.commissionUsd;
              break;
          }
        }

        // Subtract payouts currently in flight from the "available" pool so the
        // admin sees the true untouched available balance.
        const pendingPayout = pendingPayoutsByUser.get(a.userId) ?? { count: 0, amountUsd: 0 };
        const availableAfterInflight = Math.max(0, availableMatured - pendingPayout.amountUsd);

        const totalReferrals = a.referrals.length;
        const convertedReferrals = a.referrals.filter((r) => r.status === 'converted').length;
        const activeReferrals = a.referrals.filter((r) => r.status === 'active' || r.status === 'converted').length;

        return {
          id: a.id,
          userId: a.userId,
          code: a.code,
          vanitySlug: a.vanitySlug,
          clicks: a.clicks,
          isApproved: a.isApproved,
          customCommissionRate: a.customCommissionRate,
          customRecurringRate: a.customRecurringRate,
          adminNotes: a.adminNotes,
          createdAt: a.createdAt,
          user: a.user,
          // Referral counts
          totalReferrals,
          activeReferrals,
          convertedReferrals,
          conversionRate: totalReferrals > 0 ? Math.round((convertedReferrals / totalReferrals) * 1000) / 10 : 0,
          // Commission counts
          commissionsCount: commissions.length,
          lastCommissionAt: lastCommissionAt ? lastCommissionAt.toISOString() : null,
          // $ buckets — the key admin view
          totalEarnings: Math.round(lifetimeEarned * 100) / 100,          // kept for back-compat
          lifetimeEarned: Math.round(lifetimeEarned * 100) / 100,
          lifetimeRevenue: Math.round(lifetimeRevenue * 100) / 100,
          paidOut: Math.round(paidOut * 100) / 100,
          processing: Math.round(processing * 100) / 100,
          availableMatured: Math.round(availableMatured * 100) / 100,
          availableAfterInflight: Math.round(availableAfterInflight * 100) / 100,
          pendingUnmatured: Math.round(pendingUnmatured * 100) / 100,
          reversed: Math.round(reversed * 100) / 100,
          // Payout requests currently in flight (pending/approved/processing)
          inflightPayoutsCount: pendingPayout.count,
          inflightPayoutsUsd: Math.round(pendingPayout.amountUsd * 100) / 100,
        };
      }),
      total,
      page,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Update affiliate settings (admin)
   */
  static async updateAffiliate(
    affiliateId: string,
    data: {
      isApproved?: boolean;
      customCommissionRate?: number | null;
      customRecurringRate?: number | null;
      adminNotes?: string | null;
    }
  ) {
    return prisma.referralCode.update({
      where: { id: affiliateId },
      data,
      include: {
        user: { select: { id: true, email: true, displayName: true } },
      },
    });
  }

  /**
   * Update global referral config (admin)
   */
  static async updateConfig(data: {
    enabled?: boolean;
    referrerCreditsOnSignup?: number;
    referredCreditsOnSignup?: number;
    referrerCreditsOnConvert?: number;
    referrerCashOnConvert?: number;
    baseCommissionRate?: number;
    recurringCommissionRate?: number;
    recurringDurationMonths?: number;
    minPayoutUsd?: number;
    cookieDurationDays?: number;
    lastTouchAttribution?: boolean;
  }) {
    return prisma.referralConfig.upsert({
      where: { id: 'global' },
      update: data,
      create: { id: 'global', ...data },
    });
  }

  /**
   * Get aggregate stats across all affiliates (admin dashboard)
   */
  static async getAdminStats(days = 30) {
    const now = new Date();
    const startDate = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);

    const [
      totalAffiliates,
      approvedAffiliates,
      pendingAffiliates,
      totalReferrals,
      pendingReferralsCount,
      activeReferralsCount,
      convertedReferrals,
      newReferralsInPeriod,
      // Commission buckets
      paidAgg,
      processingAgg,
      approvedAgg,
      pendingMaturedAgg,
      pendingUnmaturedAgg,
      reversedAgg,
      lifetimeRevenueAgg,
      commissionsThisPeriod,
      // Payout buckets
      payoutsPending,
      payoutsApproved,
      payoutsPaidLifetime,
      payoutsPaidInPeriod,
      // Time series (commissions created per day)
      commissionsTrendRows,
    ] = await Promise.all([
      prisma.referralCode.count(),
      prisma.referralCode.count({ where: { isApproved: true } }),
      prisma.referralCode.count({ where: { isApproved: false } }),
      prisma.referral.count(),
      prisma.referral.count({ where: { status: 'pending' } }),
      prisma.referral.count({ where: { status: 'active' } }),
      prisma.referral.count({ where: { status: 'converted' } }),
      prisma.referral.count({ where: { attributedAt: { gte: startDate } } }),

      prisma.referralCommission.aggregate({
        where: { status: 'paid' },
        _sum: { commissionUsd: true },
        _count: true,
      }),
      prisma.referralCommission.aggregate({
        where: { status: 'processing' },
        _sum: { commissionUsd: true },
        _count: true,
      }),
      prisma.referralCommission.aggregate({
        where: { status: 'approved' },
        _sum: { commissionUsd: true },
        _count: true,
      }),
      prisma.referralCommission.aggregate({
        where: { status: 'pending', maturesAt: { lte: now } },
        _sum: { commissionUsd: true },
        _count: true,
      }),
      prisma.referralCommission.aggregate({
        where: { status: 'pending', OR: [{ maturesAt: { gt: now } }, { maturesAt: null }] },
        _sum: { commissionUsd: true },
        _count: true,
      }),
      prisma.referralCommission.aggregate({
        where: { status: 'reversed' },
        _sum: { commissionUsd: true },
        _count: true,
      }),
      prisma.referralCommission.aggregate({
        _sum: { amountUsd: true },
      }),
      prisma.referralCommission.aggregate({
        where: { createdAt: { gte: startDate } },
        _sum: { commissionUsd: true, amountUsd: true },
        _count: true,
      }),

      prisma.referralPayout.aggregate({
        where: { status: 'pending' },
        _sum: { amountUsd: true },
        _count: true,
      }),
      prisma.referralPayout.aggregate({
        where: { status: { in: ['approved', 'processing'] } },
        _sum: { amountUsd: true },
        _count: true,
      }),
      prisma.referralPayout.aggregate({
        where: { status: 'paid' },
        _sum: { amountUsd: true },
        _count: true,
      }),
      prisma.referralPayout.aggregate({
        where: { status: 'paid', processedAt: { gte: startDate } },
        _sum: { amountUsd: true },
        _count: true,
      }),

      prisma.referralCommission.findMany({
        where: { createdAt: { gte: startDate } },
        select: { commissionUsd: true, amountUsd: true, createdAt: true, status: true },
        orderBy: { createdAt: 'asc' },
      }),
    ]);

    // Bucket trend by day
    const trendBuckets = new Map<string, { date: string; commissionUsd: number; revenueUsd: number; count: number }>();
    const bucketStart = new Date(startDate);
    bucketStart.setHours(0, 0, 0, 0);
    for (let t = bucketStart.getTime(); t <= now.getTime(); t += 24 * 60 * 60 * 1000) {
      const key = new Date(t).toISOString().slice(0, 10);
      trendBuckets.set(key, { date: key, commissionUsd: 0, revenueUsd: 0, count: 0 });
    }
    for (const row of commissionsTrendRows) {
      const key = row.createdAt.toISOString().slice(0, 10);
      const bucket = trendBuckets.get(key);
      if (!bucket) continue;
      bucket.commissionUsd += row.commissionUsd;
      bucket.revenueUsd += row.amountUsd;
      bucket.count += 1;
    }

    const paid = paidAgg._sum.commissionUsd ?? 0;
    const processing = processingAgg._sum.commissionUsd ?? 0;
    const approvedMatured = approvedAgg._sum.commissionUsd ?? 0;
    const pendingMatured = pendingMaturedAgg._sum.commissionUsd ?? 0;
    const pendingUnmatured = pendingUnmaturedAgg._sum.commissionUsd ?? 0;
    const reversed = reversedAgg._sum.commissionUsd ?? 0;
    const outstandingLiability = approvedMatured + pendingMatured + pendingUnmatured + processing;

    return {
      // Affiliate counts
      totalAffiliates,
      approvedAffiliates,
      pendingAffiliates,

      // Referral funnel counts
      totalReferrals,
      pendingReferralsCount,
      activeReferralsCount,
      convertedReferrals,
      newReferralsInPeriod,
      conversionRate: totalReferrals > 0 ? Math.round((convertedReferrals / totalReferrals) * 1000) / 10 : 0,

      // Commission $ buckets (lifetime)
      totalCommissionsPaid: round2(paid),
      processingCommissions: round2(processing),
      availableMaturedCommissions: round2(approvedMatured + pendingMatured),
      pendingUnmaturedCommissions: round2(pendingUnmatured),
      reversedCommissions: round2(reversed),
      outstandingLiability: round2(outstandingLiability),
      lifetimeReferralRevenue: round2(lifetimeRevenueAgg._sum.amountUsd ?? 0),
      lifetimeCommissionsCreated: round2(paid + processing + approvedMatured + pendingMatured + pendingUnmatured),

      // Period ($ in last N days)
      periodDays: days,
      commissionsInPeriod: round2(commissionsThisPeriod._sum.commissionUsd ?? 0),
      revenueInPeriod: round2(commissionsThisPeriod._sum.amountUsd ?? 0),
      commissionsInPeriodCount: commissionsThisPeriod._count,

      // Payout $ buckets
      pendingPayoutsCount: payoutsPending._count,
      pendingPayoutsAmount: round2(payoutsPending._sum.amountUsd ?? 0),
      approvedPayoutsCount: payoutsApproved._count,
      approvedPayoutsAmount: round2(payoutsApproved._sum.amountUsd ?? 0),
      paidPayoutsLifetime: round2(payoutsPaidLifetime._sum.amountUsd ?? 0),
      paidPayoutsLifetimeCount: payoutsPaidLifetime._count,
      paidPayoutsInPeriod: round2(payoutsPaidInPeriod._sum.amountUsd ?? 0),
      paidPayoutsInPeriodCount: payoutsPaidInPeriod._count,

      // Daily trend for chart
      dailyCommissions: [...trendBuckets.values()],
    };
  }

  /**
   * List all payouts (admin)
   */
  static async listPayouts(opts?: {
    status?: string;
    page?: number;
    limit?: number;
  }) {
    const { status, page = 1, limit = 50 } = opts ?? {};
    const where: Record<string, unknown> = {};
    if (status && status !== 'all') where.status = status;

    const [payouts, total] = await Promise.all([
      prisma.referralPayout.findMany({
        where: where as any,
        include: {
          user: { select: { id: true, email: true, displayName: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.referralPayout.count({ where: where as any }),
    ]);

    return {
      payouts,
      total,
      page,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Process a payout (admin approve/reject/mark paid)
   */
  static async processPayout(
    payoutId: string,
    action: 'approve' | 'reject' | 'paid',
    details?: { transactionId?: string; notes?: string }
  ) {
    const payout = await prisma.referralPayout.findUnique({
      where: { id: payoutId },
    });

    if (!payout) return { success: false, error: 'Payout not found' };

    if (action === 'reject') {
      // Reject: release commissions back to available
      await prisma.referralPayout.update({
        where: { id: payoutId },
        data: {
          status: 'rejected',
          notes: details?.notes || 'Rejected by admin',
          processedAt: new Date(),
        },
      });

      // Return commissions from "processing" back to "pending" (matured)
      const referralCode = await prisma.referralCode.findUnique({
        where: { userId: payout.userId },
      });
      if (referralCode) {
        await prisma.referralCommission.updateMany({
          where: {
            referral: { referralCodeId: referralCode.id },
            status: 'processing',
          },
          data: { status: 'pending' },
        });
      }

      return { success: true };
    }

    if (action === 'approve') {
      await prisma.referralPayout.update({
        where: { id: payoutId },
        data: {
          status: 'approved',
          notes: details?.notes,
        },
      });
      return { success: true };
    }

    if (action === 'paid') {
      await prisma.referralPayout.update({
        where: { id: payoutId },
        data: {
          status: 'paid',
          processedAt: new Date(),
          transactionId: details?.transactionId,
          notes: details?.notes,
        },
      });

      // Mark commissions as paid
      const referralCode = await prisma.referralCode.findUnique({
        where: { userId: payout.userId },
      });
      if (referralCode) {
        await prisma.referralCommission.updateMany({
          where: {
            referral: { referralCodeId: referralCode.id },
            status: { in: ['processing', 'approved'] },
          },
          data: { status: 'paid' },
        });
      }

      // Log payout event
      if (referralCode) {
        await this.logEvent(referralCode.id, 'payout', {
          amountUsd: payout.amountUsd,
          message: `Payout of $${payout.amountUsd.toFixed(2)} processed via ${payout.method}`,
        });
      }

      return { success: true };
    }

    return { success: false, error: 'Invalid action' };
  }

  /**
   * Get referral info for a user (check if they were referred)
   */
  static async getReferralInfo(userId: string) {
    const referral = await prisma.referral.findUnique({
      where: { referredUserId: userId },
      include: {
        referralCode: {
          include: {
            user: {
              select: { id: true, displayName: true },
            },
          },
        },
      },
    });

    if (!referral) {
      return {
        wasReferred: false,
        status: null,
        referrer: null,
      };
    }

    return {
      wasReferred: true,
      status: referral.status,
      referrer: {
        id: referral.referralCode.userId,
        displayName: referral.referralCode.user?.displayName,
      },
      attributedAt: referral.attributedAt,
      activatedAt: referral.activatedAt,
      convertedAt: referral.convertedAt,
    };
  }
}

// Types
export type ReferralConfig = Awaited<ReturnType<typeof ReferralService.getConfig>>;
export type ReferralStats = Awaited<ReturnType<typeof ReferralService.getStats>>;

export default ReferralService;

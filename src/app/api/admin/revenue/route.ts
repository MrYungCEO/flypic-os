/**
 * FlyPic Admin Revenue & KPI Analytics API
 *
 * GET /api/admin/revenue
 */

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

export async function GET(req: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Check admin role
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });

    if (user?.role !== 'admin') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const days = parseInt(searchParams.get('days') || '30');

    const now = new Date();
    const today = new Date(now);
    today.setHours(0, 0, 0, 0);

    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const endOfLastMonth = new Date(now.getFullYear(), now.getMonth(), 0);

    const weekAgo = new Date(today);
    weekAgo.setDate(weekAgo.getDate() - 7);

    const periodStart = new Date(now);
    periodStart.setDate(periodStart.getDate() - days);

    // Plan pricing (in cents) — all tiers, case-insensitive matching
    const planPricing: Record<string, number> = {
      'starter': 900,
      'pro': 2900,
      'creator': 9900, // archived
      'studio': 14900,
    };

    const getPlanPrice = (status: string): number => {
      return planPricing[status.toLowerCase()] || 0;
    };

    // ==================== USER DATA ====================
    const totalUsers = await prisma.user.count();

    const usersByPlan = await prisma.user.groupBy({
      by: ['subscriptionStatus'],
      _count: true,
    });

    // Count paid users (not free, not null)
    let paidUsers = 0;
    usersByPlan.forEach(p => {
      if (p.subscriptionStatus && p.subscriptionStatus !== 'free') {
        paidUsers += p._count;
      }
    });

    // New paid users this month
    const newPaidMonth = await prisma.user.count({
      where: {
        subscriptionStatus: { notIn: ['free'] },
        createdAt: { gte: startOfMonth },
      },
    }).catch(() => 0);

    // New paid users today
    const newPaidToday = await prisma.user.count({
      where: {
        subscriptionStatus: { notIn: ['free'] },
        createdAt: { gte: today },
      },
    }).catch(() => 0);

    // Users last month (for churn calc) — users who were paid at any point
    const usersLastMonth = await prisma.user.count({
      where: {
        subscriptionStatus: { notIn: ['free'] },
        createdAt: {
          gte: startOfLastMonth,
          lte: endOfLastMonth,
        },
      },
    }).catch(() => 0);

    // ==================== PAYMENT DATA ====================
    let payments: Array<{
      id: string;
      userId: string;
      amountCents: number;
      planId: string;
      planName: string | null;
      createdAt: Date;
      isFirstPayment: boolean;
      type: string | null;
    }> = [];

    try {
      payments = await prisma.payment.findMany({
        where: {
          status: 'succeeded',
          createdAt: { gte: periodStart },
        },
        select: {
          id: true,
          userId: true,
          amountCents: true,
          planId: true,
          planName: true,
          createdAt: true,
          isFirstPayment: true,
          type: true,
        },
        orderBy: { createdAt: 'desc' },
      });
    } catch (e) {
      console.log('[Revenue] Payment table not available:', e);
    }

    // Also get ALL payments (not just period) for total lifetime revenue
    let allPayments: Array<{ amountCents: number; planId: string; createdAt: Date; isFirstPayment: boolean }> = [];
    try {
      allPayments = await prisma.payment.findMany({
        where: { status: 'succeeded' },
        select: { amountCents: true, planId: true, createdAt: true, isFirstPayment: true },
        orderBy: { createdAt: 'desc' },
      });
    } catch (e) {}

    // ==================== CALCULATE MRR ====================
    // MRR from active subscribers × plan price
    let mrr = 0;
    const planDistribution: Array<{
      plan: string;
      count: number;
      revenue: number;
      percentage: number;
    }> = [];

    usersByPlan.forEach(p => {
      const status = p.subscriptionStatus || 'free';
      const price = getPlanPrice(status);
      const revenue = price * p._count;

      if (status !== 'free') {
        mrr += revenue;
        planDistribution.push({
          plan: status.charAt(0).toUpperCase() + status.slice(1),
          count: p._count,
          revenue: revenue / 100,
          percentage: paidUsers > 0 ? Math.round((p._count / paidUsers) * 100) : 0,
        });
      }
    });

    // Sort plan distribution by revenue desc
    planDistribution.sort((a, b) => b.revenue - a.revenue);

    const arr = mrr * 12;

    // ==================== REVENUE FROM PAYMENTS ====================
    let totalRevenue = 0;
    let revenueToday = 0;
    let revenueThisWeek = 0;
    let revenueThisMonth = 0;
    let revenueLastMonth = 0;
    let lifetimeRevenue = 0;

    // Period payments
    payments.forEach(p => {
      const amount = p.amountCents;
      totalRevenue += amount;

      if (p.createdAt >= today) revenueToday += amount;
      if (p.createdAt >= weekAgo) revenueThisWeek += amount;
      if (p.createdAt >= startOfMonth) revenueThisMonth += amount;
      if (p.createdAt >= startOfLastMonth && p.createdAt < startOfMonth) {
        revenueLastMonth += amount;
      }
    });

    // Lifetime revenue from all payments
    allPayments.forEach(p => { lifetimeRevenue += p.amountCents; });

    // Supplement revenue with subscription-based estimates for users without payment records
    // Count how many paid users have payment records in this period
    const usersWithPayments = new Set(payments.map(p => p.userId));

    // For paid users WITHOUT payment records, estimate their monthly contribution
    const paidUsersWithoutRecords = await prisma.user.findMany({
      where: {
        subscriptionStatus: { notIn: ['free'] },
        id: { notIn: Array.from(usersWithPayments) },
      },
      select: { subscriptionStatus: true },
    }).catch(() => []);

    let estimatedRevenue = 0;
    paidUsersWithoutRecords.forEach(u => {
      const price = getPlanPrice(u.subscriptionStatus || '');
      estimatedRevenue += price;
    });

    // Add estimated revenue to current month if we're missing records
    if (estimatedRevenue > 0) {
      revenueThisMonth += estimatedRevenue;
      totalRevenue += estimatedRevenue;
      if (lifetimeRevenue < totalRevenue) lifetimeRevenue = totalRevenue;
    }

    // ==================== CHURN & RETENTION ====================
    const churnsThisMonth = Math.max(0, usersLastMonth - paidUsers + newPaidMonth);
    const churnRate = usersLastMonth > 0 ? (churnsThisMonth / usersLastMonth) * 100 : 0;
    const retentionRate = 100 - churnRate;

    // ==================== UNIT ECONOMICS ====================
    const arpu = paidUsers > 0 ? mrr / paidUsers : 0;
    const avgLifetimeMonths = churnRate > 0 ? (100 / churnRate) : 24;
    const ltv = arpu * Math.min(avgLifetimeMonths, 36);

    // ==================== CONVERSION ====================
    const overallConversionRate = totalUsers > 0 ? (paidUsers / totalUsers) * 100 : 0;

    // ==================== MRR GROWTH ====================
    const lastMonthMrr = usersLastMonth > 0 ? usersLastMonth * (mrr / Math.max(paidUsers, 1)) : 0;
    const mrrGrowth = lastMonthMrr > 0 ? ((mrr - lastMonthMrr) / lastMonthMrr) * 100 : (mrr > 0 ? 100 : 0);
    const revenueGrowthMoM = revenueLastMonth > 0
      ? ((revenueThisMonth - revenueLastMonth) / revenueLastMonth) * 100
      : (revenueThisMonth > 0 ? 100 : 0);

    // ==================== DAILY REVENUE TREND ====================
    const dailyRevenue: Array<{
      date: string;
      revenue: number;
      payments: number;
      newSubscriptions: number;
      churns: number;
    }> = [];

    for (let i = days - 1; i >= 0; i--) {
      const date = new Date(today);
      date.setDate(date.getDate() - i);
      const nextDate = new Date(date);
      nextDate.setDate(nextDate.getDate() + 1);

      const dayPayments = payments.filter(p =>
        p.createdAt >= date && p.createdAt < nextDate
      );

      const dayRevenue = dayPayments.reduce((sum, p) => sum + p.amountCents, 0);
      const newSubs = dayPayments.filter(p => p.isFirstPayment).length;

      dailyRevenue.push({
        date: date.toISOString().split('T')[0],
        revenue: dayRevenue / 100,
        payments: dayPayments.length,
        newSubscriptions: newSubs,
        churns: 0,
      });
    }

    // ==================== TOP CUSTOMERS ====================
    const paymentsByUser = new Map<string, {
      userId: string;
      total: number;
      count: number;
      lastPlan: string;
    }>();

    payments.forEach(p => {
      const existing = paymentsByUser.get(p.userId) || { userId: p.userId, total: 0, count: 0, lastPlan: '' };
      existing.total += p.amountCents;
      existing.count += 1;
      existing.lastPlan = p.planName || p.planId;
      paymentsByUser.set(p.userId, existing);
    });

    // Get user details for top customers
    const topCustomerEntries = Array.from(paymentsByUser.values())
      .sort((a, b) => b.total - a.total)
      .slice(0, 5);

    const topUserIds = topCustomerEntries.map(c => c.userId);
    const topUsers = topUserIds.length > 0 ? await prisma.user.findMany({
      where: { id: { in: topUserIds } },
      select: { id: true, email: true, displayName: true },
    }) : [];

    const topCustomers = topCustomerEntries.map(c => {
      const u = topUsers.find(u => u.id === c.userId);
      return {
        name: u?.displayName || u?.email?.split('@')[0] || c.userId.slice(0, 12),
        email: u?.email || '',
        totalSpent: c.total / 100,
        payments: c.count,
        plan: c.lastPlan,
      };
    });

    // ==================== RECENT PAYMENTS LIST ====================
    const recentPayments = payments.slice(0, 10).map(p => ({
      id: p.id,
      amount: p.amountCents / 100,
      plan: p.planName || p.planId,
      type: p.type || 'subscription',
      date: p.createdAt.toISOString(),
      isFirst: p.isFirstPayment,
    }));

    // ==================== RESPONSE ====================
    return NextResponse.json({
      success: true,
      metrics: {
        mrr: mrr / 100,
        arr: arr / 100,
        totalRevenue: totalRevenue / 100,
        lifetimeRevenue: lifetimeRevenue / 100,
        revenueToday: revenueToday / 100,
        revenueThisWeek: revenueThisWeek / 100,
        revenueThisMonth: revenueThisMonth / 100,
        mrrGrowth: Math.round(mrrGrowth * 10) / 10,
        revenueGrowthMoM: Math.round(revenueGrowthMoM * 10) / 10,
        totalPaidUsers: paidUsers,
        newPaidUsersToday: newPaidToday,
        newPaidUsersThisMonth: newPaidMonth,
        activeSubscribers: paidUsers,
        churnRate: Math.round(churnRate * 10) / 10,
        churnsThisMonth,
        retentionRate: Math.round(retentionRate * 10) / 10,
        arpu: Math.round(arpu) / 100,
        ltv: Math.round(ltv) / 100,
        freeToTrialRate: 0,
        trialToPaidRate: 0,
        overallConversionRate: Math.round(overallConversionRate * 10) / 10,
        planDistribution,
        dailyRevenue,
        topCustomers,
        recentPayments,
        totalPaymentsCount: payments.length,
        allTimePaymentsCount: allPayments.length,
      },
      meta: {
        period: { days, start: periodStart.toISOString(), end: now.toISOString() },
        totalUsers,
        freeUsers: totalUsers - paidUsers,
        dataSource: payments.length > 0 ? 'payments' : 'estimated',
      },
    });

  } catch (error) {
    console.error('[Revenue API] Error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch revenue metrics', details: String(error) },
      { status: 500 }
    );
  }
}

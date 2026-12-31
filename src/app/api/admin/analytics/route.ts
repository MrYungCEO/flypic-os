import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

/**
 * Platform-wide Analytics API
 * GET /api/admin/analytics
 *
 * Enhanced with: retention cohorts, revenue metrics, session analytics,
 * error rates by feature, cost-per-feature, and frontend event summaries.
 */
function simplifyModelName(model: string): string {
  // "black-forest-labs/flux-1.1-pro" → "Flux 1.1 Pro"
  const parts = model.split('/');
  const name = parts[parts.length - 1];
  return name
    .replace(/-/g, ' ')
    .replace(/\b\w/g, c => c.toUpperCase())
    .replace(/\.\d/g, m => m) // keep version numbers
    .slice(0, 30);
}

function formatToolName(action: string): string {
  const map: Record<string, string> = {
    'image': 'Image Generation',
    'video': 'Video Generation',
    'upscale': 'Upscale',
    'bgremove': 'Background Removal',
    'bg-remove': 'Background Removal',
    'edit': 'Image Editing',
    'message': 'AI Chat',
    'generate_image': 'AI Agent Image',
    'face-swap': 'Face Swap',
    'motion': 'Motion Transfer',
    'storyboard': 'Storyboard',
  };
  return map[action.toLowerCase()] || action.charAt(0).toUpperCase() + action.slice(1);
}

export async function GET(req: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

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
    const startDate = new Date(now);
    startDate.setDate(startDate.getDate() - days);

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const weekAgo = new Date(today);
    weekAgo.setDate(weekAgo.getDate() - 7);

    const monthAgo = new Date(today);
    monthAgo.setMonth(monthAgo.getMonth() - 1);

    // Run all queries in parallel for performance
    const [
      // USER METRICS
      totalUsers,
      newUsersToday,
      newUsersWeek,
      newUsersMonth,
      activeUsersToday,
      activeUsersWeek,
      activeUsersMonth,
      usersByPlan,
      blockedUsers,

      // GENERATION METRICS (from Generation table)
      totalGenerations,
      generationsToday,
      generationsWeek,
      generationsMonth,
      generationsByType,
      imagesTotal,
      imagesToday,
      videosTotal,
      videosToday,
      // Error/credit tracking (from designAgentUsageLog)
      failedGenerations,
      totalRequests,

      // CREDIT METRICS
      totalCreditsInSystem,
      creditsUsedPeriod,
      topSpenders,

      // REVENUE METRICS
      revenueData,
      paymentStats,
      paymentsByPlan,
      mrr,

      // SESSION METRICS
      sessionStats,
      avgSessionMetrics,

      // ERROR METRICS
      errorsByAction,
      recentErrors,

      // COST PER FEATURE (API cost tracking)
      costByFeature,

      // FRONTEND EVENTS
      topEvents,
      eventsByCategory,
    ] = await Promise.all([
      // ==================== USER METRICS ====================
      prisma.user.count(),
      prisma.user.count({ where: { createdAt: { gte: today } } }),
      prisma.user.count({ where: { createdAt: { gte: weekAgo } } }),
      prisma.user.count({ where: { createdAt: { gte: startDate } } }),
      // Active users = union of generation users + design agent users
      prisma.generation.groupBy({ by: ['userId'], where: { createdAt: { gte: today } } }),
      prisma.generation.groupBy({ by: ['userId'], where: { createdAt: { gte: weekAgo } } }),
      prisma.generation.groupBy({ by: ['userId'], where: { createdAt: { gte: startDate } } }),
      prisma.user.groupBy({ by: ['subscriptionStatus'], _count: true }),
      prisma.designAgentUserBlock.count(),

      // ==================== GENERATION METRICS ====================
      prisma.generation.count(),
      prisma.generation.count({ where: { createdAt: { gte: today } } }),
      prisma.generation.count({ where: { createdAt: { gte: weekAgo } } }),
      prisma.generation.count({ where: { createdAt: { gte: startDate } } }),
      // Generation breakdown by type (image vs video)
      prisma.generation.groupBy({
        by: ['type'],
        _count: true,
      }),
      prisma.generation.count({ where: { type: 'image' } }),
      prisma.generation.count({ where: { createdAt: { gte: today }, type: 'image' } }),
      prisma.generation.count({ where: { type: 'video' } }),
      prisma.generation.count({ where: { createdAt: { gte: today }, type: 'video' } }),
      // Error/credit tracking from usage logs
      prisma.designAgentUsageLog.count({
        where: { success: false, createdAt: { gte: startDate } },
      }),
      prisma.designAgentUsageLog.count({
        where: { createdAt: { gte: startDate } },
      }),

      // ==================== CREDIT METRICS ====================
      prisma.user.aggregate({ _sum: { credits: true } }),
      prisma.designAgentUsageLog.aggregate({
        where: { createdAt: { gte: startDate } },
        _sum: { creditsUsed: true },
      }),
      prisma.designAgentUsageLog.groupBy({
        by: ['userId'],
        where: { createdAt: { gte: startDate } },
        _sum: { creditsUsed: true },
        orderBy: { _sum: { creditsUsed: 'desc' } },
        take: 10,
      }),

      // ==================== REVENUE METRICS ====================
      prisma.dailyRevenue.findMany({
        where: { date: { gte: startDate } },
        orderBy: { date: 'asc' },
      }),
      prisma.payment.aggregate({
        where: { createdAt: { gte: startDate }, status: 'succeeded' },
        _sum: { amountCents: true, creditsGranted: true },
        _count: true,
      }),
      prisma.payment.groupBy({
        by: ['planName'],
        where: { createdAt: { gte: startDate }, status: 'succeeded' },
        _sum: { amountCents: true },
        _count: true,
      }),
      // MRR: active recurring payments
      prisma.payment.aggregate({
        where: { isRecurring: true, status: 'succeeded', createdAt: { gte: monthAgo } },
        _sum: { amountCents: true },
      }),

      // ==================== SESSION METRICS ====================
      prisma.chatSession.aggregate({
        where: { createdAt: { gte: startDate } },
        _count: true,
        _sum: { messageCount: true, imageCount: true, creditsUsed: true },
        _avg: { messageCount: true, imageCount: true, creditsUsed: true },
      }),
      prisma.chatSession.groupBy({
        by: ['status'],
        where: { createdAt: { gte: startDate } },
        _count: true,
      }),

      // ==================== ERROR METRICS ====================
      prisma.designAgentUsageLog.groupBy({
        by: ['action'],
        where: { success: false, createdAt: { gte: startDate } },
        _count: true,
      }),
      prisma.designAgentUsageLog.findMany({
        where: { success: false, createdAt: { gte: startDate }, errorMessage: { not: null } },
        select: { action: true, errorMessage: true, model: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),

      // ==================== COST PER FEATURE ====================
      prisma.designAgentUsageLog.groupBy({
        by: ['action'],
        where: { createdAt: { gte: startDate } },
        _count: true,
        _sum: { creditsUsed: true, tokensIn: true, tokensOut: true },
        _avg: { creditsUsed: true, duration: true },
      }),

      // ==================== FRONTEND EVENTS ====================
      prisma.analyticsEvent.groupBy({
        by: ['event'],
        where: { createdAt: { gte: startDate } },
        _count: true,
        orderBy: { _count: { event: 'desc' } },
        take: 20,
      }).catch(() => []),
      prisma.analyticsEvent.groupBy({
        by: ['category'],
        where: { createdAt: { gte: startDate } },
        _count: true,
      }).catch(() => []),
    ]);

    const successRate = totalRequests > 0
      ? Math.round(((totalRequests - failedGenerations) / totalRequests) * 100)
      : 100;

    // Enrich top spenders
    const topSpenderIds = topSpenders.map(s => s.userId);
    const topSpenderUsers = topSpenderIds.length > 0 ? await prisma.user.findMany({
      where: { id: { in: topSpenderIds } },
      select: {
        id: true,
        email: true,
        subscriptionStatus: true,
        telegramConnection: { select: { username: true, firstName: true } },
      },
    }) : [];

    const enrichedTopSpenders = topSpenders.map(s => ({
      ...s,
      creditsUsed: s._sum.creditsUsed || 0,
      user: topSpenderUsers.find(u => u.id === s.userId),
    }));

    // ==================== RETENTION COHORTS ====================
    let retentionCohorts: Array<{
      cohort: string;
      totalUsers: number;
      week1: number;
      week2: number;
      week3: number;
      week4: number;
    }> = [];
    try {
      const rawCohorts = await prisma.$queryRaw<Array<{
        cohort: Date;
        total_users: bigint;
        week1: bigint;
        week2: bigint;
        week3: bigint;
        week4: bigint;
      }>>`
        WITH cohorts AS (
          SELECT
            DATE_TRUNC('week', u."createdAt") AS cohort,
            u.id AS user_id
          FROM "User" u
          WHERE u."createdAt" >= ${startDate}
        ),
        activity AS (
          SELECT DISTINCT
            c.cohort,
            c.user_id,
            EXTRACT(DAYS FROM (di."createdAt" - c.cohort))::int / 7 AS week_num
          FROM cohorts c
          INNER JOIN "DesignInteraction" di ON di."userId" = c.user_id
        )
        SELECT
          c.cohort,
          COUNT(DISTINCT c.user_id) AS total_users,
          COUNT(DISTINCT CASE WHEN a.week_num = 1 THEN a.user_id END) AS week1,
          COUNT(DISTINCT CASE WHEN a.week_num = 2 THEN a.user_id END) AS week2,
          COUNT(DISTINCT CASE WHEN a.week_num = 3 THEN a.user_id END) AS week3,
          COUNT(DISTINCT CASE WHEN a.week_num = 4 THEN a.user_id END) AS week4
        FROM (SELECT DISTINCT cohort, user_id FROM cohorts) c
        LEFT JOIN activity a ON a.cohort = c.cohort AND a.user_id = c.user_id
        GROUP BY c.cohort
        ORDER BY c.cohort DESC
        LIMIT 12
      `;
      retentionCohorts = rawCohorts.map(r => ({
        cohort: r.cohort.toISOString().split('T')[0],
        totalUsers: Number(r.total_users),
        week1: Number(r.week1),
        week2: Number(r.week2),
        week3: Number(r.week3),
        week4: Number(r.week4),
      }));
    } catch (e) {
      console.error('Retention cohorts query failed:', e);
    }

    // ==================== DAILY BREAKDOWN ====================
    let dailyStats: Array<{ date: string; interactions: number; images: number; users: number; newUsers: number }> = [];
    try {
      // Get interactions per day from DesignInteraction
      const rawDaily = await prisma.$queryRaw<Array<{
        date: Date;
        interactions: bigint;
      }>>`
        SELECT
          DATE_TRUNC('day', "createdAt") as date,
          COUNT(*) as interactions
        FROM "DesignInteraction"
        WHERE "createdAt" >= ${startDate}
        GROUP BY DATE_TRUNC('day', "createdAt")
        ORDER BY date ASC
      `;

      // Get active users + generations per day from Generation table
      const rawGenDaily = await prisma.$queryRaw<Array<{
        date: Date;
        images: bigint;
        users: bigint;
      }>>`
        SELECT
          DATE_TRUNC('day', "createdAt") as date,
          COUNT(*) as images,
          COUNT(DISTINCT "userId") as users
        FROM "Generation"
        WHERE "createdAt" >= ${startDate}
        GROUP BY DATE_TRUNC('day', "createdAt")
        ORDER BY date ASC
      `;

      // Get new user signups per day
      const rawNewUsers = await prisma.$queryRaw<Array<{
        date: Date;
        count: bigint;
      }>>`
        SELECT
          DATE_TRUNC('day', "createdAt") as date,
          COUNT(*) as count
        FROM "User"
        WHERE "createdAt" >= ${startDate}
        GROUP BY DATE_TRUNC('day', "createdAt")
        ORDER BY date ASC
      `;

      // Build a date map and merge all sources
      const dateMap = new Map<string, { interactions: number; images: number; users: number; newUsers: number }>();

      for (const d of rawDaily) {
        const key = d.date.toISOString().split('T')[0];
        const entry = dateMap.get(key) || { interactions: 0, images: 0, users: 0, newUsers: 0 };
        entry.interactions = Number(d.interactions);
        dateMap.set(key, entry);
      }
      for (const d of rawGenDaily) {
        const key = d.date.toISOString().split('T')[0];
        const entry = dateMap.get(key) || { interactions: 0, images: 0, users: 0, newUsers: 0 };
        entry.images = Number(d.images);
        entry.users = Number(d.users);
        dateMap.set(key, entry);
      }
      for (const d of rawNewUsers) {
        const key = d.date.toISOString().split('T')[0];
        const entry = dateMap.get(key) || { interactions: 0, images: 0, users: 0, newUsers: 0 };
        entry.newUsers = Number(d.count);
        dateMap.set(key, entry);
      }

      dailyStats = Array.from(dateMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, data]) => ({ date, ...data }));
    } catch (e) {
      console.error('Daily stats query failed:', e);
    }

    // ==================== HOURLY PATTERN ====================
    let hourlyPattern: Array<{ hour: number; count: number }> = [];
    try {
      const rawHourly = await prisma.$queryRaw<Array<{
        hour: number;
        count: bigint;
      }>>`
        SELECT
          EXTRACT(HOUR FROM "createdAt")::int as hour,
          COUNT(*) as count
        FROM "DesignInteraction"
        WHERE "createdAt" >= ${startDate}
        GROUP BY EXTRACT(HOUR FROM "createdAt")
        ORDER BY hour ASC
      `;
      hourlyPattern = rawHourly.map(h => ({
        hour: Number(h.hour),
        count: Number(h.count),
      }));
    } catch (e) {
      console.error('Hourly pattern query failed:', e);
    }

    // ==================== CREDIT DISTRIBUTION ====================
    let creditDistribution: Array<{ bucket: string; count: number }> = [];
    try {
      const rawDist = await prisma.$queryRaw<Array<{ bucket: string; count: bigint }>>`
        SELECT
          CASE
            WHEN credits = 0 THEN '0'
            WHEN credits BETWEEN 1 AND 10 THEN '1-10'
            WHEN credits BETWEEN 11 AND 50 THEN '11-50'
            WHEN credits BETWEEN 51 AND 100 THEN '51-100'
            WHEN credits BETWEEN 101 AND 500 THEN '101-500'
            ELSE '500+'
          END as bucket,
          COUNT(*) as count
        FROM "User"
        GROUP BY 1
        ORDER BY MIN(credits)
      `;
      creditDistribution = rawDist.map(d => ({
        bucket: d.bucket,
        count: Number(d.count),
      }));
    } catch (e) {
      console.error('Credit distribution query failed:', e);
    }

    // ==================== WORKFLOW STATS ====================
    let workflowStats = null;
    try {
      const totalWorkflows = await prisma.workflow.count();
      const workflowExecutions = await prisma.workflowExecution.count({
        where: { startTime: { gte: startDate } },
      });
      const failedWorkflows = await prisma.workflowExecution.count({
        where: { startTime: { gte: startDate }, status: 'failed' },
      });
      workflowStats = {
        totalWorkflows,
        workflowRuns: workflowExecutions,
        failedRuns: failedWorkflows,
      };
    } catch (e) {
      // Workflow tables might not exist
    }

    // ==================== REVENUE CALCULATIONS ====================
    // Plan pricing (cents)
    const planPricing: Record<string, number> = {
      'starter': 900, 'pro': 2900, 'creator': 9900, 'studio': 14900, // creator/studio archived
    };
    const getPlanPrice = (s: string) => planPricing[s.toLowerCase()] || 0;

    // Count paid users
    let paidUserCount = 0;
    usersByPlan.forEach((p: any) => {
      if (p.subscriptionStatus && p.subscriptionStatus !== 'free') paidUserCount += p._count;
    });

    // Calculate MRR from active subscribers (not from Payment records)
    let calculatedMrr = 0;
    const planDist: Array<{ plan: string; revenue: number; count: number }> = [];
    usersByPlan.forEach((p: any) => {
      const status = p.subscriptionStatus || 'free';
      const price = getPlanPrice(status);
      if (status !== 'free' && price > 0) {
        calculatedMrr += price * p._count;
        planDist.push({
          plan: status.charAt(0).toUpperCase() + status.slice(1),
          revenue: (price * p._count) / 100,
          count: p._count,
        });
      }
    });

    // Revenue from actual payments
    const paymentRevenue = (paymentStats._sum.amountCents || 0) / 100;

    // Estimate revenue for paid users without payment records
    const usersWithPaymentRecords = new Set<string>();
    let allPeriodPayments: Array<{ userId: string }> = [];
    try {
      allPeriodPayments = await prisma.payment.findMany({
        where: { status: 'succeeded', createdAt: { gte: startDate } },
        select: { userId: true },
      });
      allPeriodPayments.forEach(p => usersWithPaymentRecords.add(p.userId));
    } catch {}

    const usersWithoutRecords = await prisma.user.findMany({
      where: {
        subscriptionStatus: { notIn: ['free'] },
        id: { notIn: Array.from(usersWithPaymentRecords) },
      },
      select: { subscriptionStatus: true },
    }).catch(() => []);

    let estimatedRevenue = 0;
    usersWithoutRecords.forEach(u => {
      estimatedRevenue += getPlanPrice(u.subscriptionStatus || '');
    });

    const totalRevenuePeriod = paymentRevenue + (estimatedRevenue / 100);
    const totalRefundsPeriod = revenueData.reduce((s: number, r: any) => s + (r.refunds || 0), 0) / 100;

    // New subscriptions: count first payments in period
    const totalNewSubsPeriod = allPeriodPayments.length > 0
      ? await prisma.payment.count({ where: { status: 'succeeded', isFirstPayment: true, createdAt: { gte: startDate } } }).catch(() => 0)
      : 0;
    const totalChurnsPeriod = 0; // Would need historical tracking

    // Daily revenue chart from DailyRevenue table (if populated) or from payments
    let dailyRevenue: Array<any> = [];
    if (revenueData.length > 0) {
      dailyRevenue = revenueData.map((r: any) => ({
        date: r.date.toISOString().split('T')[0],
        grossRevenue: r.grossRevenue / 100,
        netRevenue: r.netRevenue / 100,
        newSubscriptions: r.newSubscriptions,
        churns: r.churns,
        activeSubscribers: r.activeSubscribers,
      }));
    } else {
      // Build from Payment records
      for (let i = days - 1; i >= 0; i--) {
        const d = new Date(today);
        d.setDate(d.getDate() - i);
        dailyRevenue.push({ date: d.toISOString().split('T')[0], grossRevenue: 0, netRevenue: 0, newSubscriptions: 0, churns: 0, activeSubscribers: paidUserCount });
      }
      // Overlay actual payment data
      try {
        const periodPayments = await prisma.payment.findMany({
          where: { status: 'succeeded', createdAt: { gte: startDate } },
          select: { amountCents: true, createdAt: true, isFirstPayment: true },
        });
        periodPayments.forEach(p => {
          const dateStr = p.createdAt.toISOString().split('T')[0];
          const entry = dailyRevenue.find((d: any) => d.date === dateStr);
          if (entry) {
            entry.grossRevenue += p.amountCents / 100;
            entry.netRevenue += p.amountCents / 100;
            if (p.isFirstPayment) entry.newSubscriptions += 1;
          }
        });
      } catch {}
    }

    // ==================== USAGE BY MODEL ====================
    let usageByModel: Array<{ model: string; count: number; credits: number }> = [];
    try {
      const modelMap = new Map<string, { count: number; credits: number }>();

      // From Generation table — include null models as their type
      const genByModel = await prisma.generation.groupBy({
        by: ['model', 'type'],
        where: { createdAt: { gte: startDate } },
        _count: true,
        _sum: { creditsUsed: true },
      });
      genByModel.forEach((g: any) => {
        const name = g.model ? simplifyModelName(g.model) : `${formatToolName(g.type || 'image')} (Default)`;
        const existing = modelMap.get(name) || { count: 0, credits: 0 };
        existing.count += g._count;
        existing.credits += g._sum?.creditsUsed || g._count;
        modelMap.set(name, existing);
      });

      // From DesignAgentUsageLog
      const agentByModel = await prisma.designAgentUsageLog.groupBy({
        by: ['model'],
        where: { createdAt: { gte: startDate } },
        _count: true,
        _sum: { creditsUsed: true },
      });
      agentByModel.forEach((a: any) => {
        const name = a.model ? simplifyModelName(a.model) : 'AI Agent (Default)';
        const existing = modelMap.get(name) || { count: 0, credits: 0 };
        existing.count += a._count;
        existing.credits += a._sum?.creditsUsed || 0;
        modelMap.set(name, existing);
      });

      usageByModel = Array.from(modelMap.entries())
        .map(([model, data]) => ({ model, count: data.count, credits: Math.round(data.credits * 100) / 100 }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 15);
    } catch (e) {
      console.error('Usage by model query failed:', e);
    }

    // ==================== USAGE BY TOOL/FEATURE ====================
    let usageByTool: Array<{ tool: string; count: number; credits: number }> = [];
    try {
      const toolMap = new Map<string, { count: number; credits: number }>();

      // From Generation table
      const genByType = await prisma.generation.groupBy({
        by: ['type'],
        where: { createdAt: { gte: startDate } },
        _count: true,
        _sum: { creditsUsed: true },
      });
      genByType.forEach((g: any) => {
        const tool = formatToolName(g.type || 'image');
        const existing = toolMap.get(tool) || { count: 0, credits: 0 };
        existing.count += g._count;
        existing.credits += g._sum?.creditsUsed || g._count;
        toolMap.set(tool, existing);
      });

      // From DesignAgentUsageLog
      const agentByAction = await prisma.designAgentUsageLog.groupBy({
        by: ['action'],
        where: { createdAt: { gte: startDate } },
        _count: true,
        _sum: { creditsUsed: true },
      });
      agentByAction.forEach((a: any) => {
        const tool = formatToolName(a.action);
        const existing = toolMap.get(tool) || { count: 0, credits: 0 };
        existing.count += a._count;
        existing.credits += a._sum?.creditsUsed || 0;
        toolMap.set(tool, existing);
      });

      // Add workflow executions
      try {
        const wfExecs = await prisma.scheduledWorkflow.count({
          where: { createdAt: { gte: startDate } },
        });
        if (wfExecs > 0) toolMap.set('Workflow Execution', { count: wfExecs, credits: 0 });
      } catch {}

      usageByTool = Array.from(toolMap.entries())
        .map(([tool, data]) => ({ tool, count: data.count, credits: Math.round(data.credits * 100) / 100 }))
        .sort((a, b) => b.count - a.count);
    } catch (e) {
      console.error('Usage by tool query failed:', e);
    }

    // ==================== DAILY GENERATION TREND ====================
    let dailyGenerations: Array<{ date: string; images: number; videos: number; total: number }> = [];
    try {
      const rawDailyGens = await prisma.$queryRaw<Array<{ date: Date; type: string; count: bigint }>>`
        SELECT DATE_TRUNC('day', "createdAt") as date, "type", COUNT(*) as count
        FROM "Generation"
        WHERE "createdAt" >= ${startDate}
        GROUP BY DATE_TRUNC('day', "createdAt"), "type"
        ORDER BY date ASC
      `;
      const dayMap = new Map<string, { images: number; videos: number; total: number }>();
      for (let i = days - 1; i >= 0; i--) {
        const d = new Date(today);
        d.setDate(d.getDate() - i);
        dayMap.set(d.toISOString().split('T')[0], { images: 0, videos: 0, total: 0 });
      }
      rawDailyGens.forEach(r => {
        const dateStr = r.date.toISOString().split('T')[0];
        const entry = dayMap.get(dateStr) || { images: 0, videos: 0, total: 0 };
        const count = Number(r.count);
        if (r.type === 'video') entry.videos += count;
        else entry.images += count;
        entry.total += count;
        dayMap.set(dateStr, entry);
      });
      dailyGenerations = Array.from(dayMap.entries()).map(([date, data]) => ({ date, ...data }));
    } catch (e) {
      console.error('Daily generations query failed:', e);
    }

    // ==================== USER ENGAGEMENT ====================
    let userEngagement = {
      avgGenerationsPerUser: 0,
      medianCredits: 0,
      powerUsers: 0,   // users with 50+ generations
      casualUsers: 0,  // users with 1-10 generations
    };
    try {
      const userGenCounts = await prisma.generation.groupBy({
        by: ['userId'],
        _count: true,
      });
      const counts = userGenCounts.map(u => u._count).sort((a, b) => a - b);
      userEngagement.avgGenerationsPerUser = counts.length > 0
        ? Math.round(counts.reduce((s, c) => s + c, 0) / counts.length)
        : 0;
      userEngagement.medianCredits = counts.length > 0
        ? counts[Math.floor(counts.length / 2)]
        : 0;
      userEngagement.powerUsers = counts.filter(c => c >= 50).length;
      userEngagement.casualUsers = counts.filter(c => c >= 1 && c <= 10).length;
    } catch {}

    // ==================== QUALITY DISTRIBUTION ====================
    let qualityDistribution: Array<{ quality: string; count: number }> = [];
    try {
      const qd = await prisma.generation.groupBy({
        by: ['quality'],
        where: { createdAt: { gte: startDate } },
        _count: true,
      });
      qualityDistribution = qd.map((q: any) => ({
        quality: q.quality || 'standard',
        count: q._count,
      })).sort((a: any, b: any) => b.count - a.count);
    } catch {}

    // Merge active users from generations + design agent interactions
    let mergedActiveToday = new Set(activeUsersToday.map((u: any) => u.userId));
    let mergedActiveWeek = new Set(activeUsersWeek.map((u: any) => u.userId));
    let mergedActiveMonth = new Set(activeUsersMonth.map((u: any) => u.userId));
    try {
      const agentToday = await prisma.designInteraction.groupBy({ by: ['userId'], where: { createdAt: { gte: today } } });
      const agentWeek = await prisma.designInteraction.groupBy({ by: ['userId'], where: { createdAt: { gte: weekAgo } } });
      const agentMonth = await prisma.designInteraction.groupBy({ by: ['userId'], where: { createdAt: { gte: startDate } } });
      agentToday.forEach((u: any) => mergedActiveToday.add(u.userId));
      agentWeek.forEach((u: any) => mergedActiveWeek.add(u.userId));
      agentMonth.forEach((u: any) => mergedActiveMonth.add(u.userId));
    } catch {}

    return NextResponse.json({
      users: {
        total: totalUsers,
        newToday: newUsersToday,
        newWeek: newUsersWeek,
        newMonth: newUsersMonth,
        activeToday: mergedActiveToday.size,
        activeWeek: mergedActiveWeek.size,
        activeMonth: mergedActiveMonth.size,
        byPlan: usersByPlan.map((p: any) => ({
          plan: p.subscriptionStatus || 'free',
          count: p._count,
        })),
        blocked: blockedUsers,
        creditDistribution,
        engagement: userEngagement,
      },
      generations: {
        total: totalGenerations,
        today: generationsToday,
        week: generationsWeek,
        month: generationsMonth,
        imagesTotal,
        imagesToday,
        videosTotal,
        videosToday,
        byType: generationsByType.map((t: any) => ({
          type: t.type,
          count: t._count,
        })),
        failed: failedGenerations,
        successRate,
      },
      credits: {
        totalInSystem: totalCreditsInSystem._sum.credits || 0,
        usedPeriod: creditsUsedPeriod._sum.creditsUsed || 0,
        purchasedPeriod: (paymentStats._sum.creditsGranted || 0),
        topSpenders: enrichedTopSpenders,
      },
      revenue: {
        totalPeriod: totalRevenuePeriod,
        refundsPeriod: totalRefundsPeriod,
        mrr: calculatedMrr / 100,
        arr: (calculatedMrr * 12) / 100,
        totalPayments: paymentStats._count || 0,
        paidUsers: paidUserCount,
        newSubscriptions: totalNewSubsPeriod,
        churns: totalChurnsPeriod,
        byPlan: planDist.length > 0 ? planDist : paymentsByPlan.map((p: any) => ({
          plan: p.planName,
          revenue: (p._sum.amountCents || 0) / 100,
          count: p._count,
        })),
        daily: dailyRevenue,
        estimated: estimatedRevenue > 0,
      },
      activity: {
        totalGenerations: generationsMonth,
        totalImages: generationsMonth,
        totalCreditsUsed: Math.round((creditsUsedPeriod._sum.creditsUsed || 0) * 100) / 100,
        activeCreators: mergedActiveMonth.size,
        agentSessions: sessionStats._count || 0,
        agentMessages: sessionStats._sum.messageCount || 0,
        avgGensPerCreator: mergedActiveMonth.size > 0
          ? Math.round((generationsMonth / mergedActiveMonth.size) * 10) / 10
          : 0,
        avgCreditsPerCreator: mergedActiveMonth.size > 0
          ? Math.round(((creditsUsedPeriod._sum.creditsUsed || 0) / mergedActiveMonth.size) * 10) / 10
          : 0,
      },
      errors: {
        total: failedGenerations,
        rate: totalRequests > 0 ? Math.round((failedGenerations / totalRequests) * 10000) / 100 : 0,
        byAction: errorsByAction.map(e => ({
          action: e.action,
          count: e._count,
        })),
        recent: recentErrors.map(e => ({
          action: e.action,
          error: e.errorMessage?.slice(0, 200),
          model: e.model,
          time: e.createdAt.toISOString(),
        })),
      },
      costPerFeature: costByFeature.map(c => ({
        action: c.action,
        calls: c._count,
        totalCredits: Math.round((c._sum.creditsUsed || 0) * 100) / 100,
        avgCredits: Math.round((c._avg.creditsUsed || 0) * 1000) / 1000,
        avgDuration: Math.round(c._avg.duration || 0),
        totalTokensIn: c._sum.tokensIn || 0,
        totalTokensOut: c._sum.tokensOut || 0,
      })),
      retention: retentionCohorts,
      frontendEvents: {
        topEvents: topEvents.map((e: any) => ({
          event: e.event,
          count: e._count,
        })),
        byCategory: eventsByCategory.map((e: any) => ({
          category: e.category,
          count: e._count,
        })),
      },
      charts: {
        daily: dailyStats,
        hourly: hourlyPattern,
      },
      usageByModel,
      usageByTool,
      dailyGenerations,
      qualityDistribution,
      workflows: workflowStats,
      period: { days, startDate: startDate.toISOString(), endDate: now.toISOString() },

      // Conversion funnel from AnalyticsEvent table
      conversionFunnel: await (async () => {
        try {
          const funnelEvents = ['landing_page_view', 'section_viewed', 'cta_click', 'popup_shown', 'popup_cta_click', 'popup_dismissed'];
          const counts = await Promise.all(
            funnelEvents.map(async (event) => ({
              event,
              count: await prisma.analyticsEvent.count({
                where: { event, createdAt: { gte: startDate } },
              }),
              uniqueUsers: await prisma.analyticsEvent.groupBy({
                by: ['sessionId'],
                where: { event, createdAt: { gte: startDate }, sessionId: { not: null } },
              }).then(r => r.length),
            }))
          );
          // Get popup type breakdown
          const popupTypes = await prisma.analyticsEvent.groupBy({
            by: ['event'],
            where: {
              event: { in: ['popup_shown', 'popup_cta_click', 'popup_dismissed'] },
              createdAt: { gte: startDate },
            },
            _count: true,
          });
          // Get top CTA clicks
          const ctaClicks = await prisma.analyticsEvent.findMany({
            where: { event: 'cta_click', createdAt: { gte: startDate } },
            select: { properties: true },
            take: 500,
          });
          const ctaBreakdown: Record<string, number> = {};
          ctaClicks.forEach((c: any) => {
            const cta = c.properties?.cta || 'unknown';
            ctaBreakdown[cta] = (ctaBreakdown[cta] || 0) + 1;
          });
          // Section view breakdown
          const sectionViews = await prisma.analyticsEvent.findMany({
            where: { event: 'section_viewed', createdAt: { gte: startDate } },
            select: { properties: true },
            take: 1000,
          });
          const sectionBreakdown: Record<string, number> = {};
          sectionViews.forEach((s: any) => {
            const section = s.properties?.section || 'unknown';
            sectionBreakdown[section] = (sectionBreakdown[section] || 0) + 1;
          });

          return {
            funnel: counts,
            popupTypes: popupTypes.map((p: any) => ({ event: p.event, count: p._count })),
            ctaBreakdown: Object.entries(ctaBreakdown).map(([cta, count]) => ({ cta, count })).sort((a, b) => b.count - a.count),
            sectionBreakdown: Object.entries(sectionBreakdown).map(([section, count]) => ({ section, count })).sort((a, b) => b.count - a.count),
          };
        } catch (e) {
          console.error('Conversion funnel query failed:', e);
          return { funnel: [], popupTypes: [], ctaBreakdown: [], sectionBreakdown: [] };
        }
      })(),
    });
  } catch (error) {
    console.error('Failed to get analytics:', error);
    return NextResponse.json({
      error: 'Internal error',
      details: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    }, { status: 500 });
  }
}

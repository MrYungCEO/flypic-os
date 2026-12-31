import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

/**
 * Advanced KPI Analytics API
 * GET /api/admin/analytics/kpi?days=30
 *
 * Returns 6 panels:
 * 1. Per-user profitability (top profitable + top costly users)
 * 2. Churn risk scoring (at-risk paid users)
 * 3. Feature adoption funnel (% of users who tried each feature)
 * 4. Onboarding completion analytics (step-by-step drop-off)
 * 5. Model profitability (revenue vs cost per model)
 * 6. Attribution data (UTM breakdown, last-feature-before-upgrade)
 */

export async function GET(req: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
    if (user?.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const { searchParams } = new URL(req.url);
    const days = parseInt(searchParams.get('days') || '30');
    const now = new Date();
    const startDate = new Date(now);
    startDate.setDate(startDate.getDate() - days);

    const [
      profitability,
      churnRisk,
      featureAdoption,
      onboardingStats,
      modelProfitability,
      attribution,
    ] = await Promise.all([
      buildProfitability(startDate),
      buildChurnRisk(startDate),
      buildFeatureAdoption(startDate),
      buildOnboardingStats(),
      buildModelProfitability(startDate),
      buildAttribution(startDate),
    ]);

    return NextResponse.json({
      profitability,
      churnRisk,
      featureAdoption,
      onboardingStats,
      modelProfitability,
      attribution,
      generatedAt: now.toISOString(),
      periodDays: days,
    });
  } catch (error: any) {
    console.error('[KPI] Error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

// ═══════════════════════════════════════════════════════════════
// API COST HELPERS
// ═══════════════════════════════════════════════════════════════

type ModelCostMeta = {
  apiCostPer1MTokens: number | null;
  apiCostPerImage: number | null;
};

// Fallbacks used only when AiModel metadata is missing. Conservative blended
// rate, not tied to any single provider.
const FALLBACK_COST_PER_1M_TOKENS = 0.10;
const OUTPUT_TOKEN_MULTIPLIER = 4; // output ~4x input; preserves prior approximation
const FALLBACK_API_COST_PER_CREDIT = 0.015;

function tokenApiCost(tokensIn: number, tokensOut: number, meta?: ModelCostMeta): number {
  const perM = meta?.apiCostPer1MTokens ?? FALLBACK_COST_PER_1M_TOKENS;
  return (tokensIn / 1_000_000) * perM + (tokensOut / 1_000_000) * perM * OUTPUT_TOKEN_MULTIPLIER;
}

function imageApiCost(count: number, creditsUsed: number, meta?: ModelCostMeta): number {
  if (meta?.apiCostPerImage != null) return count * meta.apiCostPerImage;
  return creditsUsed * FALLBACK_API_COST_PER_CREDIT;
}

// ═══════════════════════════════════════════════════════════════
// 1. PER-USER PROFITABILITY
// ═══════════════════════════════════════════════════════════════

async function buildProfitability(startDate: Date) {
  // Get all paid users with their payments and usage
  const paidUsers = await prisma.user.findMany({
    where: { subscriptionStatus: { not: 'free' } },
    select: {
      id: true,
      email: true,
      displayName: true,
      subscriptionStatus: true,
      credits: true,
      createdAt: true,
    },
  });

  const userIds = paidUsers.map(u => u.id);

  // Revenue per user (period)
  const payments = await prisma.payment.groupBy({
    by: ['userId'],
    where: { userId: { in: userIds }, status: 'succeeded', createdAt: { gte: startDate } },
    _sum: { amountCents: true },
    _count: true,
  });
  const revenueMap = new Map(payments.map(p => [p.userId, { revenue: (p._sum.amountCents || 0) / 100, count: p._count }]));

  // Load per-model cost metadata so pricing reflects the actual provider
  // (Claude/GPT/Gemini/etc) instead of a hardcoded Gemini rate.
  const aiModels = await prisma.aiModel.findMany({
    select: { modelId: true, apiCostPerImage: true, apiCostPer1MTokens: true },
  });
  const modelMeta = new Map<string, ModelCostMeta>(
    aiModels.map(m => [m.modelId, { apiCostPerImage: m.apiCostPerImage, apiCostPer1MTokens: m.apiCostPer1MTokens }])
  );

  // Agent usage by (user, model) so each row prices against its own model.
  const usageLogs = await prisma.designAgentUsageLog.groupBy({
    by: ['userId', 'model'],
    where: { userId: { in: userIds }, createdAt: { gte: startDate } },
    _sum: { tokensIn: true, tokensOut: true, creditsUsed: true },
    _count: true,
  });

  const costMap = new Map<string, { apiCost: number; creditsUsed: number; calls: number }>();
  for (const u of usageLogs) {
    const meta = u.model ? modelMeta.get(u.model) : undefined;
    const tokensIn = u._sum.tokensIn || 0;
    const tokensOut = u._sum.tokensOut || 0;
    const creditsUsed = u._sum.creditsUsed || 0;
    // Image-model agent calls record zero tokens; charge per-image instead.
    const cost = meta?.apiCostPerImage != null
      ? imageApiCost(u._count, creditsUsed, meta)
      : tokenApiCost(tokensIn, tokensOut, meta);
    const prev = costMap.get(u.userId) || { apiCost: 0, creditsUsed: 0, calls: 0 };
    prev.apiCost += cost;
    prev.creditsUsed += creditsUsed;
    prev.calls += u._count;
    costMap.set(u.userId, prev);
  }

  // Generations by (user, model) — priced per-image from AiModel when available.
  const genGroups = await prisma.generation.groupBy({
    by: ['userId', 'model'],
    where: { userId: { in: userIds }, createdAt: { gte: startDate } },
    _sum: { creditsUsed: true },
    _count: true,
  });

  const genMap = new Map<string, { creditsUsed: number; count: number; apiCost: number }>();
  for (const g of genGroups) {
    const meta = g.model ? modelMeta.get(g.model) : undefined;
    const creditsUsed = g._sum.creditsUsed || 0;
    const cost = imageApiCost(g._count, creditsUsed, meta);
    const prev = genMap.get(g.userId) || { creditsUsed: 0, count: 0, apiCost: 0 };
    prev.creditsUsed += creditsUsed;
    prev.count += g._count;
    prev.apiCost += cost;
    genMap.set(g.userId, prev);
  }

  // Build per-user profitability
  const users = paidUsers.map(u => {
    const rev = revenueMap.get(u.id) || { revenue: 0, count: 0 };
    const cost = costMap.get(u.id) || { apiCost: 0, creditsUsed: 0, calls: 0 };
    const gen = genMap.get(u.id) || { creditsUsed: 0, count: 0, apiCost: 0 };
    const totalApiCost = cost.apiCost + gen.apiCost;
    const margin = rev.revenue - totalApiCost;
    const marginPct = rev.revenue > 0 ? (margin / rev.revenue) * 100 : 0;

    return {
      id: u.id,
      email: u.email,
      name: u.displayName || u.email.split('@')[0],
      plan: u.subscriptionStatus,
      revenue: Math.round(rev.revenue * 100) / 100,
      apiCost: Math.round(totalApiCost * 100) / 100,
      margin: Math.round(margin * 100) / 100,
      marginPct: Math.round(marginPct),
      generations: gen.count,
      agentCalls: cost.calls,
      creditsRemaining: u.credits,
      joinedAt: u.createdAt.toISOString(),
    };
  });

  // Sort by margin
  const topProfitable = [...users].sort((a, b) => b.margin - a.margin).slice(0, 15);
  const topCostly = [...users].sort((a, b) => a.margin - b.margin).slice(0, 15);

  // Aggregates
  const totalRevenue = users.reduce((s, u) => s + u.revenue, 0);
  const totalCost = users.reduce((s, u) => s + u.apiCost, 0);
  const avgMarginPct = totalRevenue > 0 ? ((totalRevenue - totalCost) / totalRevenue) * 100 : 0;
  const unprofitableCount = users.filter(u => u.margin < 0).length;

  return {
    topProfitable,
    topCostly,
    summary: {
      totalPaidUsers: paidUsers.length,
      totalRevenue: Math.round(totalRevenue * 100) / 100,
      totalApiCost: Math.round(totalCost * 100) / 100,
      totalMargin: Math.round((totalRevenue - totalCost) * 100) / 100,
      avgMarginPct: Math.round(avgMarginPct),
      unprofitableUsers: unprofitableCount,
    },
  };
}

// ═══════════════════════════════════════════════════════════════
// 2. CHURN RISK SCORING
// ═══════════════════════════════════════════════════════════════

async function buildChurnRisk(startDate: Date) {
  const paidUsers = await prisma.user.findMany({
    where: { subscriptionStatus: { not: 'free' } },
    select: {
      id: true,
      email: true,
      displayName: true,
      subscriptionStatus: true,
      credits: true,
      currentStreak: true,
      lastActiveDate: true,
      createdAt: true,
      _count: { select: { generations: true } },
    },
  });

  const today = new Date().toISOString().split('T')[0];
  const userIds = paidUsers.map(u => u.id);

  // Recent activity (last 14 days vs prior 14 days)
  const twoWeeksAgo = new Date();
  twoWeeksAgo.setDate(twoWeeksAgo.getDate() - 14);
  const fourWeeksAgo = new Date();
  fourWeeksAgo.setDate(fourWeeksAgo.getDate() - 28);

  const recentGens = await prisma.generation.groupBy({
    by: ['userId'],
    where: { userId: { in: userIds }, createdAt: { gte: twoWeeksAgo } },
    _count: true,
  });
  const recentMap = new Map(recentGens.map(g => [g.userId, g._count]));

  const priorGens = await prisma.generation.groupBy({
    by: ['userId'],
    where: { userId: { in: userIds }, createdAt: { gte: fourWeeksAgo, lt: twoWeeksAgo } },
    _count: true,
  });
  const priorMap = new Map(priorGens.map(g => [g.userId, g._count]));

  // Recent errors
  const recentErrors = await prisma.designAgentUsageLog.groupBy({
    by: ['userId'],
    where: { userId: { in: userIds }, success: false, createdAt: { gte: twoWeeksAgo } },
    _count: true,
  });
  const errorMap = new Map(recentErrors.map(e => [e.userId, e._count]));

  // Score each user
  const scoredUsers = paidUsers.map(u => {
    const recentCount = recentMap.get(u.id) || 0;
    const priorCount = priorMap.get(u.id) || 0;
    const errorCount = errorMap.get(u.id) || 0;

    // Days since last active
    let daysSinceActive = 999;
    if (u.lastActiveDate) {
      const lastActive = new Date(u.lastActiveDate);
      daysSinceActive = Math.floor((Date.now() - lastActive.getTime()) / 86400000);
    }

    // Risk factors (0-100 each)
    const inactivityScore = Math.min(daysSinceActive * 8, 100); // 12+ days = max
    const declineScore = priorCount > 0 ? Math.min(Math.max(0, (1 - recentCount / priorCount)) * 100, 100) : (recentCount === 0 ? 80 : 0);
    const errorScore = Math.min(errorCount * 15, 100);
    const streakScore = u.currentStreak > 0 ? 0 : 30; // No streak = moderate risk
    const creditScore = u.credits <= 0 ? 40 : u.credits < 10 ? 20 : 0;

    // Weighted composite (0-100, higher = more at risk)
    const riskScore = Math.round(
      inactivityScore * 0.35 +
      declineScore * 0.25 +
      errorScore * 0.15 +
      streakScore * 0.10 +
      creditScore * 0.15
    );

    const riskLevel: 'critical' | 'high' | 'medium' | 'low' =
      riskScore >= 70 ? 'critical' :
      riskScore >= 50 ? 'high' :
      riskScore >= 30 ? 'medium' : 'low';

    const signals: string[] = [];
    if (daysSinceActive >= 7) signals.push(`Inactive ${daysSinceActive}d`);
    if (priorCount > 0 && recentCount < priorCount * 0.5) signals.push('Usage declining');
    if (recentCount === 0) signals.push('Zero recent activity');
    if (errorCount >= 3) signals.push(`${errorCount} errors recently`);
    if (u.credits <= 0) signals.push('Zero credits');
    if (u.currentStreak === 0 && u._count.generations > 0) signals.push('Streak broken');

    return {
      id: u.id,
      email: u.email,
      name: u.displayName || u.email.split('@')[0],
      plan: u.subscriptionStatus,
      riskScore,
      riskLevel,
      signals,
      daysSinceActive,
      recentGenerations: recentCount,
      priorGenerations: priorCount,
      totalGenerations: u._count.generations,
      credits: u.credits,
      streak: u.currentStreak,
      joinedAt: u.createdAt.toISOString(),
    };
  });

  const atRisk = scoredUsers
    .filter(u => u.riskScore >= 30)
    .sort((a, b) => b.riskScore - a.riskScore);

  return {
    atRiskUsers: atRisk.slice(0, 25),
    summary: {
      totalPaidUsers: paidUsers.length,
      critical: scoredUsers.filter(u => u.riskLevel === 'critical').length,
      high: scoredUsers.filter(u => u.riskLevel === 'high').length,
      medium: scoredUsers.filter(u => u.riskLevel === 'medium').length,
      low: scoredUsers.filter(u => u.riskLevel === 'low').length,
      avgRiskScore: Math.round(scoredUsers.reduce((s, u) => s + u.riskScore, 0) / (scoredUsers.length || 1)),
    },
  };
}

// ═══════════════════════════════════════════════════════════════
// 3. FEATURE ADOPTION FUNNEL
// ═══════════════════════════════════════════════════════════════

async function buildFeatureAdoption(startDate: Date) {
  const totalUsers = await prisma.user.count();
  const totalPaid = await prisma.user.count({ where: { subscriptionStatus: { not: 'free' } } });

  // Users who generated images
  const imageUsers = await prisma.generation.findMany({
    where: { type: 'image', createdAt: { gte: startDate } },
    select: { userId: true },
    distinct: ['userId'],
  });

  // Users who generated videos
  const videoUsers = await prisma.generation.findMany({
    where: { type: 'video', createdAt: { gte: startDate } },
    select: { userId: true },
    distinct: ['userId'],
  });

  // Users who used design agent
  const agentUsers = await prisma.designInteraction.findMany({
    where: { createdAt: { gte: startDate } },
    select: { userId: true },
    distinct: ['userId'],
  });

  // Users who used workflows
  const workflowUsers = await prisma.workflowExecution.findMany({
    where: { startTime: { gte: startDate } },
    select: { userId: true },
    distinct: ['userId'],
  });

  // Users who used canvas (check AnalyticsEvent for canvas_open or similar)
  const canvasEvents = await prisma.analyticsEvent.findMany({
    where: { event: { contains: 'canvas' }, createdAt: { gte: startDate } },
    select: { userId: true },
    distinct: ['userId'],
  });

  // Users who used upscale/bg-remove/edit (from generation type or usage logs)
  const editUsers = await prisma.designAgentUsageLog.findMany({
    where: { action: { in: ['edit', 'upscale', 'bgremove', 'bg-remove'] }, createdAt: { gte: startDate } },
    select: { userId: true },
    distinct: ['userId'],
  });

  // Users who used face swap
  const faceSwapUsers = await prisma.generation.findMany({
    where: { type: 'face-swap', createdAt: { gte: startDate } },
    select: { userId: true },
    distinct: ['userId'],
  });

  // Users who used storyboard
  const storyboardUsers = await prisma.storyboardProject.findMany({
    where: { createdAt: { gte: startDate } },
    select: { userId: true },
    distinct: ['userId'],
  });

  // Users who used characters
  const characterUsers = await prisma.character.findMany({
    where: { createdAt: { gte: startDate } },
    select: { userId: true },
    distinct: ['userId'],
  });

  // Conversion correlation: how many feature users are paid
  const imageUserIds = new Set(imageUsers.map(u => u.userId));
  const videoUserIds = new Set(videoUsers.map(u => u.userId));
  const agentUserIds = new Set(agentUsers.map(u => u.userId));
  const workflowUserIds = new Set(workflowUsers.map(u => u.userId));

  // Check which paid users used which features
  const paidUserList = await prisma.user.findMany({
    where: { subscriptionStatus: { not: 'free' } },
    select: { id: true },
  });
  const paidIds = new Set(paidUserList.map(u => u.id));

  const features = [
    { name: 'Image Generation', users: imageUsers.length, paidUsers: imageUsers.filter(u => paidIds.has(u.userId)).length, icon: 'image' },
    { name: 'Video Creation', users: videoUsers.length, paidUsers: videoUsers.filter(u => paidIds.has(u.userId)).length, icon: 'video' },
    { name: 'Design Agent', users: agentUsers.length, paidUsers: agentUsers.filter(u => paidIds.has(u.userId)).length, icon: 'bot' },
    { name: 'Workflows', users: workflowUsers.length, paidUsers: workflowUsers.filter(u => paidIds.has(u.userId)).length, icon: 'workflow' },
    { name: 'Canvas', users: canvasEvents.length, paidUsers: canvasEvents.filter(u => u.userId && paidIds.has(u.userId)).length, icon: 'layers' },
    { name: 'Image Editing', users: editUsers.length, paidUsers: editUsers.filter(u => paidIds.has(u.userId)).length, icon: 'edit' },
    { name: 'Face Swap', users: faceSwapUsers.length, paidUsers: faceSwapUsers.filter(u => paidIds.has(u.userId)).length, icon: 'users' },
    { name: 'Storyboard', users: storyboardUsers.length, paidUsers: storyboardUsers.filter(u => paidIds.has(u.userId)).length, icon: 'film' },
    { name: 'Characters', users: characterUsers.length, paidUsers: characterUsers.filter(u => paidIds.has(u.userId)).length, icon: 'user' },
  ].map(f => ({
    ...f,
    adoptionPct: totalUsers > 0 ? Math.round((f.users / totalUsers) * 100) : 0,
    paidAdoptionPct: totalPaid > 0 ? Math.round((f.paidUsers / totalPaid) * 100) : 0,
    conversionRate: f.users > 0 ? Math.round((f.paidUsers / f.users) * 100) : 0,
  })).sort((a, b) => b.users - a.users);

  return { features, totalUsers, totalPaid };
}

// ═══════════════════════════════════════════════════════════════
// 4. ONBOARDING COMPLETION ANALYTICS
// ═══════════════════════════════════════════════════════════════

async function buildOnboardingStats() {
  // Get all users with onboarding progress
  const users = await prisma.user.findMany({
    select: {
      id: true,
      onboardingProgress: true,
      subscriptionStatus: true,
      createdAt: true,
      _count: { select: { generations: true } },
    },
  });

  const courseIds = ['getting-started', 'image-generation', 'canvas-studio', 'design-agent', 'workflows-builder', 'video-creation'];
  const stepCounts: Record<string, number> = {
    'getting-started': 4,
    'image-generation': 4,
    'canvas-studio': 3,
    'design-agent': 3,
    'workflows-builder': 3,
    'video-creation': 2,
  };

  // Count users who started / completed each course
  const courseStats = courseIds.map(courseId => {
    let started = 0;
    let completed = 0;
    const stepCompletions: Record<string, number> = {};

    for (const user of users) {
      const progress = user.onboardingProgress as any;
      if (!progress?.courses?.[courseId]) continue;

      const cp = progress.courses[courseId];
      if (cp.completedSteps?.length > 0) started++;
      if (cp.completedAt) completed++;

      for (const stepId of (cp.completedSteps || [])) {
        stepCompletions[stepId] = (stepCompletions[stepId] || 0) + 1;
      }
    }

    return {
      courseId,
      totalSteps: stepCounts[courseId] || 0,
      usersStarted: started,
      usersCompleted: completed,
      completionRate: started > 0 ? Math.round((completed / started) * 100) : 0,
      stepCompletions,
    };
  });

  // Correlation: users who completed onboarding vs conversion
  const usersWithOnboarding = users.filter(u => {
    const p = u.onboardingProgress as any;
    return p?.courses && Object.keys(p.courses).length > 0;
  });

  const onboardedAndPaid = usersWithOnboarding.filter(u => u.subscriptionStatus !== 'free').length;
  const notOnboardedUsers = users.filter(u => {
    const p = u.onboardingProgress as any;
    return !p?.courses || Object.keys(p.courses).length === 0;
  });
  const notOnboardedAndPaid = notOnboardedUsers.filter(u => u.subscriptionStatus !== 'free').length;

  // All courses completed
  const fullyOnboarded = users.filter(u => {
    const p = u.onboardingProgress as any;
    if (!p?.courses) return false;
    return courseIds.every(cid => p.courses[cid]?.completedAt);
  });

  const fullyOnboardedPaid = fullyOnboarded.filter(u => u.subscriptionStatus !== 'free').length;

  return {
    courses: courseStats,
    conversion: {
      onboardedUsers: usersWithOnboarding.length,
      onboardedConversionRate: usersWithOnboarding.length > 0 ? Math.round((onboardedAndPaid / usersWithOnboarding.length) * 100) : 0,
      notOnboardedUsers: notOnboardedUsers.length,
      notOnboardedConversionRate: notOnboardedUsers.length > 0 ? Math.round((notOnboardedAndPaid / notOnboardedUsers.length) * 100) : 0,
      fullyOnboarded: fullyOnboarded.length,
      fullyOnboardedConversionRate: fullyOnboarded.length > 0 ? Math.round((fullyOnboardedPaid / fullyOnboarded.length) * 100) : 0,
    },
    totalUsers: users.length,
  };
}

// ═══════════════════════════════════════════════════════════════
// 5. MODEL PROFITABILITY
// ═══════════════════════════════════════════════════════════════

async function buildModelProfitability(startDate: Date) {
  // Revenue per model (credit cost × $0.10/credit)
  const genByModel = await prisma.generation.groupBy({
    by: ['model'],
    where: { createdAt: { gte: startDate }, model: { not: null } },
    _sum: { creditsUsed: true },
    _count: true,
    _avg: { duration: true },
  });

  // Agent usage by model
  const agentByModel = await prisma.designAgentUsageLog.groupBy({
    by: ['model'],
    where: { createdAt: { gte: startDate }, model: { not: null } },
    _sum: { creditsUsed: true, tokensIn: true, tokensOut: true },
    _count: true,
  });

  // Get model metadata for API costs
  const aiModels = await prisma.aiModel.findMany({
    select: { modelId: true, name: true, creditCost: true, apiCostPerImage: true, apiCostPer1MTokens: true, type: true, tier: true },
  });
  const modelMeta = new Map(aiModels.map(m => [m.modelId, m]));

  // Build per-model profitability
  const models = genByModel
    .filter(g => g.model)
    .map(g => {
      const modelId = g.model!;
      const meta = modelMeta.get(modelId);
      const agent = agentByModel.find(a => a.model === modelId);

      const totalCreditsUsed = (g._sum.creditsUsed || 0) + (agent?._sum.creditsUsed || 0);
      const totalCalls = g._count + (agent?._count || 0);
      const creditRevenue = totalCreditsUsed * 0.10; // $0.10 per credit

      // Pull API cost from the AiModel table. Per-image pricing takes precedence
      // when set; otherwise use token pricing from agent logs. Missing metadata
      // falls back to a conservative per-credit estimate.
      const costMeta: ModelCostMeta | undefined = meta
        ? { apiCostPerImage: meta.apiCostPerImage, apiCostPer1MTokens: meta.apiCostPer1MTokens }
        : undefined;
      let apiCost = 0;
      if (costMeta?.apiCostPerImage != null) {
        apiCost = g._count * costMeta.apiCostPerImage;
      } else if (agent?._sum.tokensIn || agent?._sum.tokensOut) {
        apiCost = tokenApiCost(agent?._sum.tokensIn || 0, agent?._sum.tokensOut || 0, costMeta);
      } else {
        apiCost = imageApiCost(g._count, totalCreditsUsed, costMeta);
      }

      const margin = creditRevenue - apiCost;
      const marginPct = creditRevenue > 0 ? (margin / creditRevenue) * 100 : 0;

      // Simplify model name
      const parts = modelId.split('/');
      const shortName = meta?.name || parts[parts.length - 1]
        .replace(/-/g, ' ')
        .replace(/\b\w/g, (c: string) => c.toUpperCase())
        .slice(0, 30);

      return {
        modelId,
        name: shortName,
        type: meta?.type || 'image',
        tier: meta?.tier || 'unknown',
        totalCalls,
        creditsUsed: Math.round(totalCreditsUsed * 100) / 100,
        revenue: Math.round(creditRevenue * 100) / 100,
        apiCost: Math.round(apiCost * 100) / 100,
        margin: Math.round(margin * 100) / 100,
        marginPct: Math.round(marginPct),
        avgDuration: Math.round(g._avg.duration || 0),
        creditCost: meta?.creditCost || null,
      };
    })
    .sort((a, b) => b.revenue - a.revenue);

  // Aggregates
  const totalRevenue = models.reduce((s, m) => s + m.revenue, 0);
  const totalCost = models.reduce((s, m) => s + m.apiCost, 0);
  const topByMargin = [...models].sort((a, b) => b.margin - a.margin).slice(0, 10);
  const worstByMargin = [...models].filter(m => m.totalCalls >= 5).sort((a, b) => a.marginPct - b.marginPct).slice(0, 10);

  return {
    models: models.slice(0, 30),
    topByMargin,
    worstByMargin,
    summary: {
      totalModelsUsed: models.length,
      totalRevenue: Math.round(totalRevenue * 100) / 100,
      totalApiCost: Math.round(totalCost * 100) / 100,
      totalMargin: Math.round((totalRevenue - totalCost) * 100) / 100,
      avgMarginPct: totalRevenue > 0 ? Math.round(((totalRevenue - totalCost) / totalRevenue) * 100) : 0,
    },
  };
}

// ═══════════════════════════════════════════════════════════════
// 6. ATTRIBUTION
// ═══════════════════════════════════════════════════════════════

async function buildAttribution(startDate: Date) {
  // Accuracy principles:
  // - Everything is keyed on the user (one signup = one row), never on event count.
  // - Bucketing precedence: referral > utm first-touch > direct/organic.
  // - Only users created in [startDate, now] count toward signups.
  // - Conversion = user has a succeeded first payment ≤ now (lifetime — not bounded
  //   by window; a user signing up on day 1 and paying on day 29 is a conversion).
  const endDate = new Date();

  // 1. Denominator — all users created in the period.
  const users = await prisma.user.findMany({
    where: { createdAt: { gte: startDate, lt: endDate } },
    select: { id: true, createdAt: true },
  });
  const userIds = users.map((u) => u.id);
  const totalNewUsers = users.length;

  if (totalNewUsers === 0) {
    return emptyAttribution(startDate, endDate);
  }

  // 2. Referral attributions for these users.
  const referrals = await prisma.referral.findMany({
    where: { referredUserId: { in: userIds } },
    select: {
      referredUserId: true,
      status: true,
      attributedAt: true,
      activatedAt: true,
      convertedAt: true,
      commissionEarned: true,
      referralCode: {
        select: {
          code: true,
          vanitySlug: true,
          user: { select: { id: true, email: true, displayName: true } },
        },
      },
    },
  });
  const referredUserIds = new Set(referrals.map((r) => r.referredUserId));

  // 3. First-payment conversions within the window (for period revenue + conv rate).
  const firstPayments = await prisma.payment.findMany({
    where: {
      userId: { in: userIds },
      status: 'succeeded',
      isFirstPayment: true,
    },
    select: { userId: true, createdAt: true, amountCents: true, planId: true, planName: true },
  });
  const paidUserIds = new Set(firstPayments.map((p) => p.userId));
  const revenueByUser = new Map<string, number>();
  for (const p of firstPayments) {
    revenueByUser.set(p.userId, (revenueByUser.get(p.userId) || 0) + p.amountCents / 100);
  }

  // 4. First-touch UTM per user (earliest event with any utm_* field set).
  const utmEvents = await prisma.analyticsEvent.findMany({
    where: {
      userId: { in: userIds },
      event: { in: ['utm_captured', 'landing_page_view', 'signup', 'sign_up'] },
    },
    select: { userId: true, properties: true, createdAt: true },
    orderBy: { createdAt: 'asc' },
  });
  const firstTouch = new Map<string, { source?: string; medium?: string; campaign?: string }>();
  for (const evt of utmEvents) {
    if (!evt.userId || firstTouch.has(evt.userId)) continue;
    const props = evt.properties as Record<string, unknown> | null;
    if (!props) continue;
    const source = typeof props.utm_source === 'string' ? props.utm_source : undefined;
    const medium = typeof props.utm_medium === 'string' ? props.utm_medium : undefined;
    const campaign = typeof props.utm_campaign === 'string' ? props.utm_campaign : undefined;
    if (source || medium || campaign) {
      firstTouch.set(evt.userId, { source, medium, campaign });
    }
  }

  // 5. Bucket each signup deterministically. Referral > UTM > Organic.
  type Bucket = { signups: number; paid: number; revenueUsd: number };
  const byChannel: Record<string, Bucket> = {};
  let referralSignups = 0;
  let utmSignups = 0;
  let organicSignups = 0;

  const touch = (key: string, uid: string) => {
    if (!byChannel[key]) byChannel[key] = { signups: 0, paid: 0, revenueUsd: 0 };
    byChannel[key].signups++;
    if (paidUserIds.has(uid)) byChannel[key].paid++;
    byChannel[key].revenueUsd += revenueByUser.get(uid) || 0;
  };

  for (const u of users) {
    if (referredUserIds.has(u.id)) {
      touch('Referral', u.id);
      referralSignups++;
    } else {
      const ft = firstTouch.get(u.id);
      if (ft?.source) {
        touch(ft.source, u.id);
        utmSignups++;
      } else {
        touch('Direct / Organic', u.id);
        organicSignups++;
      }
    }
  }

  const sources = Object.entries(byChannel)
    .map(([source, b]) => ({
      source,
      signups: b.signups,
      paid: b.paid,
      conversionRate: pct(b.paid, b.signups),
      revenueUsd: round2(b.revenueUsd),
      revenuePerSignup: b.signups > 0 ? round2(b.revenueUsd / b.signups) : 0,
    }))
    .sort((a, b) => b.signups - a.signups);

  // 6. UTM breakdowns (per unique user, with conversion rate).
  const utmSources = aggregateUtm(firstTouch, paidUserIds, (ft) => ft.source);
  const utmMediums = aggregateUtm(firstTouch, paidUserIds, (ft) => ft.medium);
  const utmCampaigns = aggregateUtm(firstTouch, paidUserIds, (ft) => ft.campaign);

  // 7. Referral funnel (counts events whose timestamp falls in the window).
  const activatedInPeriod = referrals.filter(
    (r) => r.activatedAt && r.activatedAt >= startDate && r.activatedAt < endDate,
  ).length;
  const convertedInPeriod = referrals.filter(
    (r) => r.convertedAt && r.convertedAt >= startDate && r.convertedAt < endDate,
  ).length;
  const referralFunnel = {
    signups: referralSignups,
    activated: activatedInPeriod,
    converted: convertedInPeriod,
    activationRate: pct(activatedInPeriod, referralSignups),
    conversionRate: pct(convertedInPeriod, referralSignups),
  };

  // 8. Top affiliates in period — who drove these signups.
  const byAffiliate = new Map<string, {
    code: string;
    vanitySlug: string | null;
    ownerEmail: string;
    ownerName: string | null;
    signups: number;
    activated: number;
    converted: number;
    earningsUsd: number;
  }>();
  for (const r of referrals) {
    if (!r.referralCode) continue;
    const key = r.referralCode.code;
    const entry = byAffiliate.get(key) || {
      code: r.referralCode.code,
      vanitySlug: r.referralCode.vanitySlug,
      ownerEmail: r.referralCode.user?.email || '',
      ownerName: r.referralCode.user?.displayName || null,
      signups: 0,
      activated: 0,
      converted: 0,
      earningsUsd: 0,
    };
    entry.signups++;
    if (r.status === 'active' || r.status === 'converted') entry.activated++;
    if (r.status === 'converted') entry.converted++;
    entry.earningsUsd += r.commissionEarned || 0;
    byAffiliate.set(key, entry);
  }
  const topAffiliates = [...byAffiliate.values()]
    .sort((a, b) => b.signups - a.signups || b.earningsUsd - a.earningsUsd)
    .slice(0, 10)
    .map((a) => ({ ...a, earningsUsd: round2(a.earningsUsd) }));

  // 9. Last feature before first payment — batched, timestamp-accurate.
  const lastFeatureBeforeUpgrade = await computeLastFeatureBeforeUpgrade(firstPayments);

  // 10. CTA performance — unique users per CTA, with conversion rate.
  const ctaEvents = await prisma.analyticsEvent.findMany({
    where: {
      userId: { in: userIds },
      event: { in: ['cta_click', 'landing_page_view'] },
    },
    select: { userId: true, properties: true },
  });
  const ctaToUsers = new Map<string, Set<string>>();
  for (const evt of ctaEvents) {
    if (!evt.userId) continue;
    const props = evt.properties as Record<string, unknown> | null;
    const cta = (props?.cta as string) || (props?.type as string);
    if (!cta) continue;
    if (!ctaToUsers.has(cta)) ctaToUsers.set(cta, new Set());
    ctaToUsers.get(cta)!.add(evt.userId);
  }
  const ctaPerformance = [...ctaToUsers.entries()]
    .map(([cta, uset]) => {
      const uniqueUsers = uset.size;
      const paid = [...uset].filter((uid) => paidUserIds.has(uid)).length;
      return {
        cta,
        uniqueUsers,
        paid,
        conversionRate: pct(paid, uniqueUsers),
      };
    })
    .sort((a, b) => b.uniqueUsers - a.uniqueUsers)
    .slice(0, 15);

  // 11. Daily signups bucketed by source (for trend chart).
  const dailySignups = bucketDaily(users, startDate, endDate, referredUserIds, firstTouch);

  return {
    summary: {
      totalNewUsers,
      paidConversions: paidUserIds.size,
      conversionRate: pct(paidUserIds.size, totalNewUsers),
      referralSignups,
      utmSignups,
      organicSignups,
      totalRevenueUsd: round2(
        firstPayments.reduce((s, p) => s + p.amountCents / 100, 0),
      ),
    },
    sources,
    utmSources,
    utmMediums,
    utmCampaigns,
    referralFunnel,
    topAffiliates,
    lastFeatureBeforeUpgrade,
    ctaPerformance,
    dailySignups,
    // Legacy fields preserved so the existing UI keeps rendering during rollout.
    acquisition: {
      totalNewUsers,
      referralSignups,
      organicSignups: totalNewUsers - referralSignups,
      referralPct: totalNewUsers > 0 ? Math.round((referralSignups / totalNewUsers) * 100) : 0,
    },
    ctaTypes: ctaPerformance.map((c) => ({ cta: c.cta, count: c.uniqueUsers })),
  };
}

// ─── Attribution helpers ──────────────────────────────────────────

function pct(num: number, denom: number) {
  if (denom <= 0) return 0;
  return Math.round((num / denom) * 1000) / 10; // 1 decimal place
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

function aggregateUtm(
  firstTouch: Map<string, { source?: string; medium?: string; campaign?: string }>,
  paidUserIds: Set<string>,
  pick: (ft: { source?: string; medium?: string; campaign?: string }) => string | undefined,
) {
  const agg = new Map<string, { signups: number; paid: number }>();
  for (const [uid, ft] of firstTouch.entries()) {
    const key = pick(ft);
    if (!key) continue;
    const e = agg.get(key) || { signups: 0, paid: 0 };
    e.signups++;
    if (paidUserIds.has(uid)) e.paid++;
    agg.set(key, e);
  }
  return [...agg.entries()]
    .map(([key, v]) => ({
      name: key,
      signups: v.signups,
      paid: v.paid,
      conversionRate: pct(v.paid, v.signups),
    }))
    .sort((a, b) => b.signups - a.signups);
}

async function computeLastFeatureBeforeUpgrade(
  firstPayments: Array<{ userId: string; createdAt: Date }>,
) {
  if (firstPayments.length === 0) return [];

  const paymentByUser = new Map<string, Date>();
  for (const p of firstPayments) {
    const cur = paymentByUser.get(p.userId);
    if (!cur || p.createdAt < cur) paymentByUser.set(p.userId, p.createdAt);
  }
  const uids = [...paymentByUser.keys()];

  const [gens, agents] = await Promise.all([
    prisma.generation.findMany({
      where: { userId: { in: uids } },
      select: { userId: true, type: true, createdAt: true },
    }),
    prisma.designAgentUsageLog.findMany({
      where: { userId: { in: uids } },
      select: { userId: true, createdAt: true },
    }),
  ]);

  const last = new Map<string, { feature: string; at: Date }>();
  for (const g of gens) {
    const pAt = paymentByUser.get(g.userId);
    if (!pAt || g.createdAt >= pAt) continue;
    const cur = last.get(g.userId);
    if (!cur || g.createdAt > cur.at) {
      last.set(g.userId, { feature: g.type || 'image', at: g.createdAt });
    }
  }
  for (const a of agents) {
    const pAt = paymentByUser.get(a.userId);
    if (!pAt || a.createdAt >= pAt) continue;
    const cur = last.get(a.userId);
    if (!cur || a.createdAt > cur.at) {
      last.set(a.userId, { feature: 'design-agent', at: a.createdAt });
    }
  }

  const labelMap: Record<string, string> = {
    image: 'Image Generation',
    video: 'Video Creation',
    edit: 'Image Editing',
    'face-swap': 'Face Swap',
    storyboard: 'Storyboard',
    'design-agent': 'Design Agent',
  };
  const counts: Record<string, number> = {};
  for (const { feature } of last.values()) {
    const label = labelMap[feature] || feature;
    counts[label] = (counts[label] || 0) + 1;
  }
  const total = Object.values(counts).reduce((s, n) => s + n, 0);
  return Object.entries(counts)
    .map(([feature, count]) => ({
      feature,
      count,
      percent: total > 0 ? Math.round((count / total) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.count - a.count);
}

function bucketDaily(
  users: Array<{ id: string; createdAt: Date }>,
  startDate: Date,
  endDate: Date,
  referred: Set<string>,
  firstTouch: Map<string, { source?: string }>,
) {
  const start = new Date(startDate);
  start.setHours(0, 0, 0, 0);
  const buckets = new Map<string, { date: string; referral: number; utm: number; organic: number }>();
  const cursor = new Date(start);
  while (cursor < endDate) {
    const key = cursor.toISOString().slice(0, 10);
    buckets.set(key, { date: key, referral: 0, utm: 0, organic: 0 });
    cursor.setDate(cursor.getDate() + 1);
  }
  for (const u of users) {
    const key = u.createdAt.toISOString().slice(0, 10);
    const b = buckets.get(key);
    if (!b) continue;
    if (referred.has(u.id)) b.referral++;
    else if (firstTouch.get(u.id)?.source) b.utm++;
    else b.organic++;
  }
  return [...buckets.values()];
}

function emptyAttribution(startDate: Date, endDate: Date) {
  return {
    summary: {
      totalNewUsers: 0,
      paidConversions: 0,
      conversionRate: 0,
      referralSignups: 0,
      utmSignups: 0,
      organicSignups: 0,
      totalRevenueUsd: 0,
    },
    sources: [],
    utmSources: [],
    utmMediums: [],
    utmCampaigns: [],
    referralFunnel: { signups: 0, activated: 0, converted: 0, activationRate: 0, conversionRate: 0 },
    topAffiliates: [],
    lastFeatureBeforeUpgrade: [],
    ctaPerformance: [],
    dailySignups: bucketDaily([], startDate, endDate, new Set(), new Map()),
    acquisition: { totalNewUsers: 0, referralSignups: 0, organicSignups: 0, referralPct: 0 },
    ctaTypes: [],
  };
}

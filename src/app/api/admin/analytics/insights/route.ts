import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

/**
 * Admin Insights Analytics API
 * GET /api/admin/analytics/insights?days=30
 *
 * Conversion- and usability-focused telemetry, designed for action. Returns:
 *   1. alerts            — prioritized findings ready to show as top banners
 *   2. activation        — signup → engaged → gen → habit → paid funnel
 *   3. creditWall        — free users who hit 0 and what they did next
 *   4. featureConversion — conversion lift of each AI feature vs baseline
 *   5. modelInsights     — per-model usage, success rate, spend, verdict
 *
 * Every number is a period value (unless explicitly lifetime). Date math
 * matches /api/admin/analytics/kpi for consistency.
 */

const FALLBACK_COST_PER_1M_TOKENS = 0.1;
const FALLBACK_API_COST_PER_CREDIT = 0.015;
const OUTPUT_TOKEN_MULTIPLIER = 4;
const FREE_TIER_BUDGET = 50; // credits granted on signup — our "wall" threshold

type ModelMeta = { apiCostPerImage: number | null; apiCostPer1MTokens: number | null; name: string; type: string };

export async function GET(req: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
    if (user?.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const { searchParams } = new URL(req.url);
    const days = Math.max(1, Math.min(365, parseInt(searchParams.get('days') || '30')));
    const now = new Date();
    const startDate = new Date(now);
    startDate.setDate(startDate.getDate() - days);
    const prevStart = new Date(startDate);
    prevStart.setDate(prevStart.getDate() - days);

    const [activation, creditWall, featureConversion, modelInsights] = await Promise.all([
      buildActivation(startDate, prevStart),
      buildCreditWall(startDate),
      buildFeatureConversion(startDate),
      buildModelInsights(startDate),
    ]);

    const alerts = buildAlerts({ activation, creditWall, featureConversion, modelInsights });

    return NextResponse.json({
      periodDays: days,
      generatedAt: now.toISOString(),
      alerts,
      activation,
      creditWall,
      featureConversion,
      modelInsights,
    });
  } catch (error: any) {
    console.error('[Insights] Error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

// ─── 1. ACTIVATION FUNNEL ──────────────────────────────────────────────
// Cohort = users who signed up in the period. We track them through
// Engaged → First generation → Habit (5+) → Paid, so every stage is scoped
// to the same cohort (not the whole user base). Drop-off is the true
// cohort drop-off, not a "% of users in the product".

async function buildActivation(startDate: Date, prevStart: Date) {
  const cohort = await prisma.user.findMany({
    where: { createdAt: { gte: startDate } },
    select: { id: true },
  });
  const prevCohort = await prisma.user.findMany({
    where: { createdAt: { gte: prevStart, lt: startDate } },
    select: { id: true },
  });

  const cohortIds = cohort.map((u) => u.id);
  const signups = cohortIds.length;

  const [engagedSet, generatorSet, habitSet, paidSet, prevPaid] = await Promise.all([
    cohortIds.length
      ? prisma.analyticsEvent.groupBy({
          by: ['userId'],
          where: { userId: { in: cohortIds }, createdAt: { gte: startDate } },
        })
      : Promise.resolve([]),
    cohortIds.length
      ? prisma.generation.groupBy({
          by: ['userId'],
          where: { userId: { in: cohortIds }, createdAt: { gte: startDate } },
          _count: true,
        })
      : Promise.resolve([]),
    // Habit threshold = 5 generations in period
    cohortIds.length
      ? prisma.generation.groupBy({
          by: ['userId'],
          where: { userId: { in: cohortIds }, createdAt: { gte: startDate } },
          _count: true,
        })
      : Promise.resolve([]),
    cohortIds.length
      ? prisma.payment.findMany({
          where: { userId: { in: cohortIds }, isFirstPayment: true, status: 'succeeded' },
          select: { userId: true, createdAt: true },
        })
      : Promise.resolve([]),
    prevCohort.length
      ? prisma.payment.findMany({
          where: { userId: { in: prevCohort.map((u) => u.id) }, isFirstPayment: true, status: 'succeeded' },
          select: { userId: true },
        })
      : Promise.resolve([]),
  ]);

  const engaged = engagedSet.filter((e: any) => !!e.userId).length;
  const generated = generatorSet.filter((g: any) => (g._count || 0) >= 1).length;
  const habit = habitSet.filter((g: any) => (g._count || 0) >= 5).length;
  const paid = paidSet.length;
  const prevPaidCount = prevPaid.length;

  const pct = (n: number) => (signups > 0 ? Math.round((n / signups) * 1000) / 10 : 0);
  const stages = [
    { key: 'signup', label: 'Signed up', count: signups, pct: 100, dropFromPrev: 0 },
    { key: 'engaged', label: 'Engaged (any in-app event)', count: engaged, pct: pct(engaged), dropFromPrev: signups - engaged },
    { key: 'generated', label: 'First generation', count: generated, pct: pct(generated), dropFromPrev: engaged - generated },
    { key: 'habit', label: 'Habit (5+ generations)', count: habit, pct: pct(habit), dropFromPrev: generated - habit },
    { key: 'paid', label: 'Paid', count: paid, pct: pct(paid), dropFromPrev: habit - paid },
  ];

  // Avg time-to-paid across those who converted, relative to their signup
  const cohortCreated = await prisma.user.findMany({
    where: { id: { in: paidSet.map((p: any) => p.userId) } },
    select: { id: true, createdAt: true },
  });
  const createdMap = new Map(cohortCreated.map((u) => [u.id, u.createdAt]));
  const deltas = paidSet
    .map((p: any) => {
      const c = createdMap.get(p.userId);
      if (!c) return null;
      return (p.createdAt.getTime() - c.getTime()) / 86400000;
    })
    .filter((d): d is number => d != null && d >= 0);
  const avgDaysToPaid = deltas.length ? Math.round((deltas.reduce((s, v) => s + v, 0) / deltas.length) * 10) / 10 : null;

  const paidRate = pct(paid);
  const prevPaidRate = prevCohort.length ? Math.round((prevPaidCount / prevCohort.length) * 1000) / 10 : 0;
  const conversionChange = Math.round((paidRate - prevPaidRate) * 10) / 10;

  return {
    periodSignups: signups,
    prevPeriodSignups: prevCohort.length,
    avgDaysToPaid,
    conversionRatePct: paidRate,
    prevConversionRatePct: prevPaidRate,
    conversionChangePct: conversionChange,
    stages,
  };
}

// ─── 2. CREDIT WALL → UPGRADE ──────────────────────────────────────────
// Users who spent ≥ 50 free credits in the period. Segment into:
// (a) still free — the "wall" cohort
// (b) converted in period — plan breakdown tells us what price point wins

async function buildCreditWall(startDate: Date) {
  // Total credits spent in the period per user (generation + agent)
  const [genSpend, agentSpend] = await Promise.all([
    prisma.generation.groupBy({
      by: ['userId'],
      where: { createdAt: { gte: startDate }, creditsUsed: { gt: 0 } },
      _sum: { creditsUsed: true },
    }),
    prisma.designAgentUsageLog.groupBy({
      by: ['userId'],
      where: { createdAt: { gte: startDate }, creditsUsed: { gt: 0 } },
      _sum: { creditsUsed: true },
    }),
  ]);

  const spentMap = new Map<string, number>();
  for (const g of genSpend) spentMap.set(g.userId, (spentMap.get(g.userId) || 0) + (g._sum.creditsUsed || 0));
  for (const a of agentSpend) spentMap.set(a.userId, (spentMap.get(a.userId) || 0) + (a._sum.creditsUsed || 0));

  const heavyIds: string[] = [];
  for (const [id, spent] of spentMap.entries()) {
    if (spent >= FREE_TIER_BUDGET) heavyIds.push(id);
  }

  if (heavyIds.length === 0) {
    return {
      heavyUsers: 0,
      stillFree: 0,
      converted: 0,
      convertedPct: 0,
      avgDaysToConvert: null as number | null,
      planBreakdown: [] as Array<{ plan: string; count: number; pct: number }>,
    };
  }

  const users = await prisma.user.findMany({
    where: { id: { in: heavyIds } },
    select: { id: true, subscriptionStatus: true, createdAt: true },
  });

  const firstPayments = await prisma.payment.findMany({
    where: { userId: { in: heavyIds }, isFirstPayment: true, status: 'succeeded', createdAt: { gte: startDate } },
    select: { userId: true, planName: true, planId: true, createdAt: true },
  });
  const firstPayMap = new Map(firstPayments.map((p) => [p.userId, p]));

  const stillFree: string[] = [];
  const converted: Array<{ plan: string; days: number | null }> = [];

  for (const u of users) {
    const pay = firstPayMap.get(u.id);
    if (pay) {
      const days = Math.max(0, (pay.createdAt.getTime() - u.createdAt.getTime()) / 86400000);
      converted.push({ plan: (pay.planId || pay.planName || 'unknown').toString(), days });
    } else if (u.subscriptionStatus === 'free') {
      stillFree.push(u.id);
    }
  }

  const planCounts = new Map<string, number>();
  for (const c of converted) planCounts.set(c.plan, (planCounts.get(c.plan) || 0) + 1);
  const planBreakdown = [...planCounts.entries()]
    .map(([plan, count]) => ({ plan, count, pct: Math.round((count / converted.length) * 100) }))
    .sort((a, b) => b.count - a.count);

  const dayDeltas = converted.map((c) => c.days).filter((d): d is number => d != null);
  const avgDaysToConvert = dayDeltas.length
    ? Math.round((dayDeltas.reduce((s, v) => s + v, 0) / dayDeltas.length) * 10) / 10
    : null;

  return {
    heavyUsers: users.length,
    stillFree: stillFree.length,
    converted: converted.length,
    convertedPct: users.length ? Math.round((converted.length / users.length) * 1000) / 10 : 0,
    avgDaysToConvert,
    planBreakdown,
  };
}

// ─── 3. FEATURE → CONVERSION CORRELATION ───────────────────────────────
// Among users who signed up in the period, compare paid-conversion rate
// for users who touched a feature vs the baseline conversion rate. Lift
// tells us which features are actually pulling people to upgrade.

async function buildFeatureConversion(startDate: Date) {
  const cohort = await prisma.user.findMany({
    where: { createdAt: { gte: startDate } },
    select: { id: true },
  });
  const cohortIds = cohort.map((u) => u.id);

  if (cohortIds.length === 0) {
    return { baselinePct: 0, cohortSize: 0, features: [] };
  }

  const [paidList, imageUsers, videoUsers, workflowUsers, agentUsers] = await Promise.all([
    prisma.payment.findMany({
      where: { userId: { in: cohortIds }, isFirstPayment: true, status: 'succeeded' },
      select: { userId: true },
    }),
    prisma.generation.groupBy({
      by: ['userId'],
      where: { userId: { in: cohortIds }, type: 'image', createdAt: { gte: startDate } },
    }),
    prisma.generation.groupBy({
      by: ['userId'],
      where: { userId: { in: cohortIds }, type: 'video', createdAt: { gte: startDate } },
    }),
    prisma.workflowExecution.groupBy({
      by: ['userId'],
      where: { userId: { in: cohortIds }, startTime: { gte: startDate } },
    }),
    prisma.designAgentUsageLog.groupBy({
      by: ['userId'],
      where: { userId: { in: cohortIds }, createdAt: { gte: startDate } },
    }),
  ]);

  const paidSet = new Set(paidList.map((p) => p.userId));
  const baselinePct = Math.round((paidSet.size / cohortIds.length) * 1000) / 10;

  const feature = (label: string, key: string, rows: Array<{ userId: string }>) => {
    const set = new Set(rows.map((r) => r.userId));
    const usersTouched = set.size;
    let convertedUsers = 0;
    for (const id of set) if (paidSet.has(id)) convertedUsers++;
    const conversionPct = usersTouched ? Math.round((convertedUsers / usersTouched) * 1000) / 10 : 0;
    const liftPct = Math.round((conversionPct - baselinePct) * 10) / 10;
    return { key, label, usersTouched, convertedUsers, conversionPct, liftPct };
  };

  const features = [
    feature('Image generation', 'image-gen', imageUsers),
    feature('Video generation', 'video-gen', videoUsers),
    feature('Workflows', 'workflows', workflowUsers),
    feature('Design Agent', 'design-agent', agentUsers),
  ].sort((a, b) => b.liftPct - a.liftPct);

  return {
    baselinePct,
    cohortSize: cohortIds.length,
    features,
  };
}

// ─── 4. MODEL INSIGHTS ─────────────────────────────────────────────────
// Per-model rollup: calls, success rate, API spend, credits consumed, and
// a verdict (promote / review / deprecate / neutral) built from thresholds
// the admin can act on.

async function buildModelInsights(startDate: Date) {
  const aiModels = await prisma.aiModel.findMany({
    select: { modelId: true, name: true, type: true, apiCostPerImage: true, apiCostPer1MTokens: true },
  });
  const meta = new Map<string, ModelMeta>(
    aiModels.map((m) => [
      m.modelId,
      { name: m.name, type: m.type, apiCostPerImage: m.apiCostPerImage, apiCostPer1MTokens: m.apiCostPer1MTokens },
    ])
  );

  // Generations (image/video/etc.)
  const genStats = await prisma.generation.groupBy({
    by: ['model'],
    where: { createdAt: { gte: startDate }, model: { not: null } },
    _count: true,
    _sum: { creditsUsed: true, duration: true },
  });

  // Agent calls (broken out by success for error-rate calculation)
  const agentStats = await prisma.designAgentUsageLog.groupBy({
    by: ['model', 'success'],
    where: { createdAt: { gte: startDate }, model: { not: null } },
    _count: true,
    _sum: { tokensIn: true, tokensOut: true, creditsUsed: true, duration: true },
  });

  type Row = {
    modelId: string;
    name: string;
    type: string;
    calls: number;
    succeeded: number;
    failed: number;
    creditsUsed: number;
    estApiCost: number;
    avgLatencyMs: number | null;
    latencySum: number;
    latencyCount: number;
  };

  const rows = new Map<string, Row>();
  const ensure = (modelId: string): Row => {
    const m = meta.get(modelId);
    const existing = rows.get(modelId);
    if (existing) return existing;
    const r: Row = {
      modelId,
      name: m?.name || modelId,
      type: m?.type || 'unknown',
      calls: 0,
      succeeded: 0,
      failed: 0,
      creditsUsed: 0,
      estApiCost: 0,
      avgLatencyMs: null,
      latencySum: 0,
      latencyCount: 0,
    };
    rows.set(modelId, r);
    return r;
  };

  for (const g of genStats) {
    if (!g.model) continue;
    const r = ensure(g.model);
    const m = meta.get(g.model);
    const count = g._count;
    const creditsUsed = g._sum.creditsUsed || 0;
    const durationMs = g._sum.duration || 0;
    // Per-image cost if catalog has it, else fall back to credit-based blend
    const apiCost = m?.apiCostPerImage != null
      ? count * m.apiCostPerImage
      : creditsUsed * FALLBACK_API_COST_PER_CREDIT;

    r.calls += count;
    r.succeeded += count; // Generation table doesn't track failures directly
    r.creditsUsed += creditsUsed;
    r.estApiCost += apiCost;
    r.latencySum += durationMs;
    r.latencyCount += count;
  }

  for (const a of agentStats) {
    if (!a.model) continue;
    const r = ensure(a.model);
    const m = meta.get(a.model);
    const count = a._count;
    const tokensIn = a._sum.tokensIn || 0;
    const tokensOut = a._sum.tokensOut || 0;
    const creditsUsed = a._sum.creditsUsed || 0;
    const durationMs = a._sum.duration || 0;
    const perM = m?.apiCostPer1MTokens ?? FALLBACK_COST_PER_1M_TOKENS;
    const apiCost = m?.apiCostPerImage != null
      ? count * m.apiCostPerImage
      : (tokensIn / 1_000_000) * perM + (tokensOut / 1_000_000) * perM * OUTPUT_TOKEN_MULTIPLIER;

    r.calls += count;
    if (a.success) r.succeeded += count;
    else r.failed += count;
    r.creditsUsed += creditsUsed;
    r.estApiCost += apiCost;
    r.latencySum += durationMs;
    r.latencyCount += count;
  }

  const totalCalls = [...rows.values()].reduce((s, r) => s + r.calls, 0);

  const verdictFor = (r: Row) => {
    const successRate = r.calls > 0 ? r.succeeded / r.calls : 1;
    const share = totalCalls > 0 ? r.calls / totalCalls : 0;
    if (r.calls === 0) return 'deprecate' as const;
    if (successRate < 0.9) return 'review' as const;
    if (r.calls < 10) return 'deprecate' as const;
    if (successRate >= 0.95 && share >= 0.05) return 'promote' as const;
    return 'neutral' as const;
  };

  const models = [...rows.values()]
    .map((r) => {
      const successRate = r.calls > 0 ? Math.round((r.succeeded / r.calls) * 1000) / 10 : 0;
      const avgLatencyMs = r.latencyCount > 0 ? Math.round(r.latencySum / r.latencyCount) : null;
      const avgApiCost = r.calls > 0 ? Math.round((r.estApiCost / r.calls) * 10000) / 10000 : 0;
      return {
        modelId: r.modelId,
        name: r.name,
        type: r.type,
        calls: r.calls,
        successRate,
        failures: r.failed,
        avgLatencyMs,
        avgApiCost,
        totalCreditsUsed: Math.round(r.creditsUsed),
        estApiCost: Math.round(r.estApiCost * 100) / 100,
        verdict: verdictFor(r),
      };
    })
    .sort((a, b) => b.calls - a.calls);

  const totalApiCost = models.reduce((s, m) => s + m.estApiCost, 0);
  const totalCreditsUsed = models.reduce((s, m) => s + m.totalCreditsUsed, 0);

  return {
    summary: {
      totalCalls,
      totalApiCost: Math.round(totalApiCost * 100) / 100,
      totalCreditsUsed,
      modelsTracked: models.length,
    },
    models,
  };
}

// ─── 5. ALERTS ─────────────────────────────────────────────────────────

type Alert = {
  id: string;
  level: 'urgent' | 'warning' | 'info';
  title: string;
  detail?: string;
  metric?: string;
};

function buildAlerts(data: {
  activation: Awaited<ReturnType<typeof buildActivation>>;
  creditWall: Awaited<ReturnType<typeof buildCreditWall>>;
  featureConversion: Awaited<ReturnType<typeof buildFeatureConversion>>;
  modelInsights: Awaited<ReturnType<typeof buildModelInsights>>;
}): Alert[] {
  const alerts: Alert[] = [];

  // Activation drop-off — largest gap in funnel
  const { stages, periodSignups, conversionChangePct } = data.activation;
  if (periodSignups >= 10) {
    const engaged = stages.find((s) => s.key === 'engaged');
    const generated = stages.find((s) => s.key === 'generated');
    const paid = stages.find((s) => s.key === 'paid');

    if (engaged && engaged.count / Math.max(1, periodSignups) < 0.5) {
      alerts.push({
        id: 'engage-drop',
        level: 'urgent',
        title: `${periodSignups - engaged.count} new signups never opened the product`,
        detail: 'More than half of signups produced zero app events. Double-check onboarding redirects and email verification flow.',
        metric: `${Math.round((1 - engaged.count / periodSignups) * 100)}%`,
      });
    }
    if (generated && engaged && engaged.count > 0 && generated.count / engaged.count < 0.4) {
      alerts.push({
        id: 'first-gen-drop',
        level: 'warning',
        title: 'Most engaged users never run their first generation',
        detail: 'Consider promoting a prebuilt prompt or auto-running a demo on first paint to reduce empty-state friction.',
        metric: `${Math.round((generated.count / engaged.count) * 100)}% convert`,
      });
    }
    if (paid && generated && generated.count >= 20 && paid.count / generated.count < 0.05) {
      alerts.push({
        id: 'paywall-drop',
        level: 'warning',
        title: 'Generators rarely upgrade',
        detail: 'Only a small fraction of users who generated continue to paid. Revisit credit-wall CTA placement and plan pricing.',
        metric: `${Math.round((paid.count / generated.count) * 100)}%`,
      });
    }
  }

  // Conversion trend vs prior period
  if (Math.abs(conversionChangePct) >= 2) {
    alerts.push({
      id: 'conversion-trend',
      level: conversionChangePct < 0 ? 'warning' : 'info',
      title:
        conversionChangePct < 0
          ? `Paid conversion fell ${Math.abs(conversionChangePct)} pts vs prior period`
          : `Paid conversion up ${conversionChangePct} pts vs prior period`,
      metric: `${data.activation.conversionRatePct}%`,
    });
  }

  // Credit wall — heavy free users not converting
  const { stillFree, heavyUsers, convertedPct } = data.creditWall;
  if (heavyUsers >= 5 && stillFree / heavyUsers >= 0.6) {
    alerts.push({
      id: 'wall-unconverted',
      level: 'warning',
      title: `${stillFree} free users burned through their credits without upgrading`,
      detail: 'Consider an in-app plan nudge when remaining credits cross under 10, or a personalized low-credit email with a discount.',
      metric: `${Math.round((stillFree / heavyUsers) * 100)}% still free`,
    });
  }
  if (heavyUsers >= 5 && convertedPct >= 20) {
    alerts.push({
      id: 'wall-works',
      level: 'info',
      title: `Credit wall is converting ${convertedPct}% of heavy free users`,
      detail: 'Worth A/B testing a tighter wall (e.g. reduce free credits) or earlier upgrade prompts to see if conversion holds.',
    });
  }

  // Feature lift — biggest positive lift
  const best = data.featureConversion.features.find((f) => f.usersTouched >= 5 && f.liftPct >= 5);
  if (best) {
    alerts.push({
      id: `lift-${best.key}`,
      level: 'info',
      title: `${best.label} correlates with ${best.liftPct >= 0 ? '+' : ''}${best.liftPct} pts conversion`,
      detail: `Users who touched ${best.label.toLowerCase()} convert at ${best.conversionPct}% vs ${data.featureConversion.baselinePct}% baseline. Promote it earlier in the flow.`,
    });
  }

  // Model failures
  const highError = data.modelInsights.models.find((m) => m.calls >= 20 && m.successRate < 90);
  if (highError) {
    alerts.push({
      id: `model-error-${highError.modelId}`,
      level: 'urgent',
      title: `${highError.name} is failing ${100 - highError.successRate}% of calls`,
      detail: `${highError.failures} failures across ${highError.calls} calls this period. Check provider status or disable the model until resolved.`,
      metric: `${100 - highError.successRate}% fail`,
    });
  }

  // Dormant models — in catalog, no usage
  const totalCalls = data.modelInsights.summary.totalCalls;
  if (totalCalls >= 100) {
    const dormant = data.modelInsights.models.filter((m) => m.calls === 0);
    if (dormant.length >= 2) {
      alerts.push({
        id: 'dormant-models',
        level: 'info',
        title: `${dormant.length} models have zero usage this period`,
        detail: 'Consider hiding or archiving them to reduce choice overload in the model picker.',
      });
    }
  }

  // Urgent first, then warning, then info
  const order = { urgent: 0, warning: 1, info: 2 };
  return alerts.sort((a, b) => order[a.level] - order[b.level]).slice(0, 6);
}

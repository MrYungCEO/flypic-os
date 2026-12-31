import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

export async function GET() {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const weekStart = new Date(todayStart);
    weekStart.setDate(weekStart.getDate() - 7);
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const twoWeeksAgo = new Date(todayStart);
    twoWeeksAgo.setDate(twoWeeksAgo.getDate() - 14);

    const [totalGenerations, todayGens, weekGens, monthGens, recentGens, payments] = await Promise.all([
      // Total generations
      prisma.generation.count({ where: { userId } }),
      // Today's generations
      prisma.generation.count({ where: { userId, createdAt: { gte: todayStart } } }),
      // This week's generations
      prisma.generation.count({ where: { userId, createdAt: { gte: weekStart } } }),
      // This month's generations
      prisma.generation.count({ where: { userId, createdAt: { gte: monthStart } } }),
      // Recent generations for transaction list
      prisma.generation.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 20,
        select: { id: true, prompt: true, createdAt: true },
      }),
      // Recent payments (credit additions)
      prisma.payment.findMany({
        where: { userId, status: 'succeeded' },
        orderBy: { createdAt: 'desc' },
        take: 10,
        select: { id: true, planName: true, creditsGranted: true, createdAt: true },
      }),
    ]);

    // Estimate credits used (each generation ~2 credits average)
    const avgCreditPerGen = 2;

    // Build daily usage for last 14 days
    const dailyUsage: { date: string; credits: number; count: number }[] = [];
    for (let i = 13; i >= 0; i--) {
      const dayStart = new Date(todayStart);
      dayStart.setDate(dayStart.getDate() - i);
      const dayEnd = new Date(dayStart);
      dayEnd.setDate(dayEnd.getDate() + 1);

      const count = await prisma.generation.count({
        where: {
          userId,
          createdAt: { gte: dayStart, lt: dayEnd },
        },
      });

      dailyUsage.push({
        date: dayStart.toISOString().split('T')[0],
        credits: count * avgCreditPerGen,
        count,
      });
    }

    // Build recent transactions list (mix of generations and payments)
    const recentTransactions = [
      ...recentGens.map(g => ({
        id: g.id,
        type: 'generation' as const,
        credits: -avgCreditPerGen,
        description: g.prompt?.slice(0, 60) || 'Image generation',
        createdAt: g.createdAt.toISOString(),
      })),
      ...payments.map(p => ({
        id: p.id,
        type: 'payment' as const,
        credits: p.creditsGranted,
        description: `${p.planName} purchase`,
        createdAt: p.createdAt.toISOString(),
      })),
    ]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 20);

    return NextResponse.json({
      totalGenerations,
      creditsUsedToday: todayGens * avgCreditPerGen,
      creditsUsedThisWeek: weekGens * avgCreditPerGen,
      creditsUsedThisMonth: monthGens * avgCreditPerGen,
      dailyUsage,
      recentTransactions,
    });
  } catch (error) {
    console.error('Failed to fetch usage:', error);
    return NextResponse.json({ error: 'Failed to fetch usage' }, { status: 500 });
  }
}

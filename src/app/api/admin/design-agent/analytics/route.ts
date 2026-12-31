import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

/**
 * Get Design Agent analytics overview
 */
export async function GET(req: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Check if user is admin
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

    // Get overall stats
    const [
      totalConversationsToday,
      totalConversationsWeek,
      totalConversationsMonth,
      totalImagesGenerated,
      totalCreditsUsed,
      activeUsersToday,
      activeUsersWeek,
      activeUsersMonth,
      totalUsers,
      usageByAction,
      usageByModel,
    ] = await Promise.all([
      // Conversations today
      prisma.designInteraction.count({
        where: { createdAt: { gte: today } },
      }),
      // Conversations this week
      prisma.designInteraction.count({
        where: { createdAt: { gte: weekAgo } },
      }),
      // Conversations this month
      prisma.designInteraction.count({
        where: { createdAt: { gte: monthAgo } },
      }),
      // Total images generated
      prisma.designInteraction.count({
        where: { 
          toolsUsed: { has: 'generate_image' },
          createdAt: { gte: startDate },
        },
      }),
      // Total credits used
      prisma.designAgentUsageLog.aggregate({
        where: { createdAt: { gte: startDate } },
        _sum: { creditsUsed: true },
      }),
      // Active users today
      prisma.designInteraction.groupBy({
        by: ['userId'],
        where: { createdAt: { gte: today } },
      }),
      // Active users this week
      prisma.designInteraction.groupBy({
        by: ['userId'],
        where: { createdAt: { gte: weekAgo } },
      }),
      // Active users this month
      prisma.designInteraction.groupBy({
        by: ['userId'],
        where: { createdAt: { gte: monthAgo } },
      }),
      // Total connected users
      prisma.telegramConnection.count({
        where: { isActive: true },
      }),
      // Usage by action type
      prisma.designAgentUsageLog.groupBy({
        by: ['action'],
        where: { createdAt: { gte: startDate } },
        _count: true,
        _sum: { creditsUsed: true },
      }),
      // Usage by model
      prisma.designAgentUsageLog.groupBy({
        by: ['model'],
        where: { 
          createdAt: { gte: startDate },
          model: { not: null },
        },
        _count: true,
        _sum: { creditsUsed: true },
      }),
    ]);

    // Get daily breakdown for charts
    const dailyStats = await prisma.$queryRaw<Array<{
      date: Date;
      messages: bigint;
      images: bigint;
      users: bigint;
    }>>`
      SELECT 
        DATE_TRUNC('day', "createdAt") as date,
        COUNT(*) as messages,
        COUNT(CASE WHEN "toolsUsed" @> ARRAY['generate_image'] THEN 1 END) as images,
        COUNT(DISTINCT "userId") as users
      FROM "DesignInteraction"
      WHERE "createdAt" >= ${startDate}
      GROUP BY DATE_TRUNC('day', "createdAt")
      ORDER BY date ASC
    `;

    // Get hourly usage pattern
    const hourlyPattern = await prisma.$queryRaw<Array<{
      hour: number;
      count: bigint;
    }>>`
      SELECT 
        EXTRACT(HOUR FROM "createdAt") as hour,
        COUNT(*) as count
      FROM "DesignInteraction"
      WHERE "createdAt" >= ${startDate}
      GROUP BY hour
      ORDER BY hour ASC
    `;

    // Get top users
    const topUsers = await prisma.designInteraction.groupBy({
      by: ['userId'],
      where: { createdAt: { gte: startDate } },
      _count: true,
      orderBy: { _count: { userId: 'desc' } },
      take: 10,
    });

    // Enrich top users with user data
    const topUserIds = topUsers.map(u => u.userId);
    const topUsersData = await prisma.user.findMany({
      where: { id: { in: topUserIds } },
      select: {
        id: true,
        email: true,
        telegramConnection: {
          select: { username: true, firstName: true },
        },
      },
    });

    const enrichedTopUsers = topUsers.map(u => ({
      ...u,
      user: topUsersData.find(ud => ud.id === u.userId),
    }));

    // Get failed requests
    const failedRequests = await prisma.designAgentUsageLog.count({
      where: {
        success: false,
        createdAt: { gte: startDate },
      },
    });

    const totalRequests = await prisma.designAgentUsageLog.count({
      where: { createdAt: { gte: startDate } },
    });

    return NextResponse.json({
      overview: {
        conversations: {
          today: totalConversationsToday,
          week: totalConversationsWeek,
          month: totalConversationsMonth,
        },
        imagesGenerated: totalImagesGenerated,
        creditsUsed: totalCreditsUsed._sum.creditsUsed || 0,
        activeUsers: {
          today: activeUsersToday.length,
          week: activeUsersWeek.length,
          month: activeUsersMonth.length,
        },
        totalConnectedUsers: totalUsers,
        successRate: totalRequests > 0 
          ? Math.round(((totalRequests - failedRequests) / totalRequests) * 100) 
          : 100,
      },
      charts: {
        daily: dailyStats.map(d => ({
          date: d.date.toISOString().split('T')[0],
          messages: Number(d.messages),
          images: Number(d.images),
          users: Number(d.users),
        })),
        hourly: hourlyPattern.map(h => ({
          hour: Number(h.hour),
          count: Number(h.count),
        })),
      },
      usageByAction: usageByAction.map(u => ({
        action: u.action,
        count: u._count,
        creditsUsed: u._sum.creditsUsed || 0,
      })),
      usageByModel: usageByModel.map(u => ({
        model: u.model || 'unknown',
        count: u._count,
        creditsUsed: u._sum.creditsUsed || 0,
      })),
      topUsers: enrichedTopUsers,
    });
  } catch (error) {
    console.error('Failed to get analytics:', error);
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}

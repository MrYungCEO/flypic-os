import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

/**
 * Enhanced generation logs for admin — includes actual generation results,
 * image URLs, error details, duration, and model info.
 */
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
    const page = parseInt(searchParams.get('page') || '1');
    const limit = Math.min(parseInt(searchParams.get('limit') || '30'), 100);
    const filter = searchParams.get('filter') || 'all'; // all | success | errors
    const search = searchParams.get('search') || '';
    const model = searchParams.get('model') || '';
    const days = parseInt(searchParams.get('days') || '30');

    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    // Build where clause for usage logs
    const usageWhere: any = {
      createdAt: { gte: startDate },
    };

    if (filter === 'errors') usageWhere.success = false;
    if (filter === 'success') usageWhere.success = true;
    if (model) usageWhere.model = model;
    if (search) {
      usageWhere.OR = [
        { user: { email: { contains: search, mode: 'insensitive' } } },
        { errorMessage: { contains: search, mode: 'insensitive' } },
        { action: { contains: search, mode: 'insensitive' } },
      ];
    }

    // Build where clause for generations
    const genWhere: any = {
      createdAt: { gte: startDate },
    };
    if (model) genWhere.model = model;
    if (search) {
      genWhere.OR = [
        { prompt: { contains: search, mode: 'insensitive' } },
        { user: { email: { contains: search, mode: 'insensitive' } } },
      ];
    }

    const skip = (page - 1) * limit;

    // Fetch usage logs (includes errors), generations (includes results), and error summary in parallel
    const [usageLogs, usageTotal, generations, genTotal, errorSummary, modelBreakdown, recentErrors] = await Promise.all([
      prisma.designAgentUsageLog.findMany({
        where: usageWhere,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          user: {
            select: {
              id: true,
              email: true,
              displayName: true,
              avatarUrl: true,
              telegramConnection: {
                select: { username: true, firstName: true },
              },
            },
          },
        },
      }),
      prisma.designAgentUsageLog.count({ where: usageWhere }),

      // Recent generations with actual image results
      prisma.generation.findMany({
        where: genWhere,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          prompt: true,
          imageUrl: true,
          type: true,
          model: true,
          quality: true,
          aspectRatio: true,
          creditsUsed: true,
          duration: true,
          width: true,
          height: true,
          isPublic: true,
          createdAt: true,
          user: {
            select: {
              id: true,
              email: true,
              displayName: true,
              avatarUrl: true,
            },
          },
        },
      }),
      prisma.generation.count({ where: genWhere }),

      // Error summary by type
      prisma.designAgentUsageLog.groupBy({
        by: ['action'],
        where: {
          success: false,
          createdAt: { gte: startDate },
        },
        _count: true,
        orderBy: { _count: { action: 'desc' } },
      }),

      // Model performance breakdown
      prisma.designAgentUsageLog.groupBy({
        by: ['model', 'success'],
        where: { createdAt: { gte: startDate }, model: { not: null } },
        _count: true,
        _avg: { duration: true },
        _sum: { creditsUsed: true },
      }),

      // Recent errors with full details
      prisma.designAgentUsageLog.findMany({
        where: {
          success: false,
          createdAt: { gte: startDate },
        },
        take: 50,
        orderBy: { createdAt: 'desc' },
        include: {
          user: {
            select: {
              id: true,
              email: true,
              displayName: true,
              telegramConnection: {
                select: { username: true },
              },
            },
          },
        },
      }),
    ]);

    // Build model performance map
    const modelPerf: Record<string, { total: number; success: number; failed: number; avgDuration: number; credits: number }> = {};
    for (const row of modelBreakdown) {
      const m = row.model || 'unknown';
      if (!modelPerf[m]) modelPerf[m] = { total: 0, success: 0, failed: 0, avgDuration: 0, credits: 0 };
      modelPerf[m].total += row._count;
      if (row.success) {
        modelPerf[m].success += row._count;
      } else {
        modelPerf[m].failed += row._count;
      }
      modelPerf[m].avgDuration = row._avg.duration || 0;
      modelPerf[m].credits += row._sum.creditsUsed || 0;
    }

    return NextResponse.json({
      usageLogs,
      usageTotal,
      generations,
      genTotal,
      errorSummary: errorSummary.map(e => ({ action: e.action, count: e._count })),
      modelPerformance: Object.entries(modelPerf).map(([name, data]) => ({
        model: name,
        ...data,
        successRate: data.total > 0 ? Math.round((data.success / data.total) * 100) : 100,
      })),
      recentErrors,
      pagination: {
        page,
        limit,
        usageTotal,
        genTotal,
        totalPages: Math.ceil(Math.max(usageTotal, genTotal) / limit),
      },
    });
  } catch (error) {
    console.error('Failed to get generation logs:', error);
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}

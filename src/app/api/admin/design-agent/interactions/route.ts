import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

/**
 * Get Design Agent interactions/logs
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
    const page = parseInt(searchParams.get('page') || '1');
    const limit = parseInt(searchParams.get('limit') || '50');
    const userFilter = searchParams.get('userId');
    const actionFilter = searchParams.get('action');
    const modelFilter = searchParams.get('model');
    const startDate = searchParams.get('startDate');
    const endDate = searchParams.get('endDate');
    const successFilter = searchParams.get('success');

    const skip = (page - 1) * limit;

    // Build where clause
    const where: any = {};

    if (userFilter) {
      where.userId = userFilter;
    }

    if (actionFilter) {
      where.action = actionFilter;
    }

    if (modelFilter) {
      where.model = modelFilter;
    }

    if (successFilter !== null && successFilter !== undefined) {
      where.success = successFilter === 'true';
    }

    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) {
        where.createdAt.gte = new Date(startDate);
      }
      if (endDate) {
        where.createdAt.lte = new Date(endDate);
      }
    }

    const [logs, total] = await Promise.all([
      prisma.designAgentUsageLog.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          user: {
            select: {
              id: true,
              email: true,
              telegramConnection: {
                select: { username: true, firstName: true },
              },
            },
          },
        },
      }),
      prisma.designAgentUsageLog.count({ where }),
    ]);

    // Also get design interactions for more context
    const interactionLogs = await prisma.designInteraction.findMany({
      where: {
        ...(userFilter ? { userId: userFilter } : {}),
        ...(startDate || endDate ? {
          createdAt: {
            ...(startDate ? { gte: new Date(startDate) } : {}),
            ...(endDate ? { lte: new Date(endDate) } : {}),
          },
        } : {}),
      },
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            telegramConnection: {
              select: { username: true, firstName: true },
            },
          },
        },
      },
    });

    return NextResponse.json({
      usageLogs: logs,
      interactions: interactionLogs,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error('Failed to get interactions:', error);
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}

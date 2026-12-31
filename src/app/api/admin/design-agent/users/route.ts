import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

/**
 * Get all Telegram-connected users with their design agent data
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
    const limit = parseInt(searchParams.get('limit') || '20');
    const search = searchParams.get('search') || '';

    const skip = (page - 1) * limit;

    // Build where clause
    const where: any = {
      telegramConnection: { isNot: null },
    };

    if (search) {
      where.OR = [
        { email: { contains: search, mode: 'insensitive' } },
        { telegramConnection: { username: { contains: search, mode: 'insensitive' } } },
        { telegramConnection: { firstName: { contains: search, mode: 'insensitive' } } },
      ];
    }

    const [users, total] = await Promise.all([
      prisma.user.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          telegramConnection: true,
          brand: {
            select: {
              brandName: true,
              brandColors: true,
              brandVoice: true,
              industry: true,
            },
          },
          preferences: true,
          _count: {
            select: {
              designInteractions: true,
              designAgentUsageLogs: true,
              generations: true,
            },
          },
        },
      }),
      prisma.user.count({ where }),
    ]);

    // Check blocked status for each user
    const userIds = users.map(u => u.id);
    const blockedUsers = await prisma.designAgentUserBlock.findMany({
      where: { userId: { in: userIds } },
    });
    const blockedSet = new Set(blockedUsers.map(b => b.userId));

    const usersWithBlockStatus = users.map(u => ({
      ...u,
      isBlocked: blockedSet.has(u.id),
    }));

    return NextResponse.json({
      users: usersWithBlockStatus,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error('Failed to get Design Agent users:', error);
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}

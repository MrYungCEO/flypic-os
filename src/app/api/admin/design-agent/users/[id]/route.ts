import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * Get detailed user info including conversation history
 */
export async function GET(req: NextRequest, context: RouteContext) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Check if user is admin
    const admin = await prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });

    if (admin?.role !== 'admin') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { id } = await context.params;

    const user = await prisma.user.findUnique({
      where: { id },
      include: {
        telegramConnection: true,
        brand: {
          include: { assets: true },
        },
        preferences: true,
        designInteractions: {
          orderBy: { createdAt: 'desc' },
          take: 50,
        },
        conversationMessages: {
          orderBy: { createdAt: 'desc' },
          take: 100,
        },
        _count: {
          select: {
            designInteractions: true,
            designAgentUsageLogs: true,
            generations: true,
          },
        },
      },
    });

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    // Check if user is blocked
    const block = await prisma.designAgentUserBlock.findUnique({
      where: { userId: id },
    });

    // Get usage stats
    const usageStats = await prisma.designAgentUsageLog.aggregate({
      where: { userId: id },
      _sum: {
        tokensIn: true,
        tokensOut: true,
        creditsUsed: true,
      },
      _count: true,
    });

    return NextResponse.json({
      ...user,
      isBlocked: !!block,
      blockInfo: block,
      usageStats: {
        totalInteractions: usageStats._count,
        totalTokensIn: usageStats._sum.tokensIn || 0,
        totalTokensOut: usageStats._sum.tokensOut || 0,
        totalCreditsUsed: usageStats._sum.creditsUsed || 0,
      },
    });
  } catch (error) {
    console.error('Failed to get user details:', error);
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}

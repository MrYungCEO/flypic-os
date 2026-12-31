import { NextRequest, NextResponse } from 'next/server';
import { currentUser } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

/**
 * GET - Get usage statistics for the design agent
 */
export async function GET(req: NextRequest) {
  try {
    const user = await currentUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const period = searchParams.get('period') || '30d'; // 7d, 30d, 90d, all

    // Calculate date range
    let startDate: Date | undefined;
    const now = new Date();
    
    switch (period) {
      case '7d':
        startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        break;
      case '30d':
        startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
        break;
      case '90d':
        startDate = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
        break;
      case 'all':
      default:
        startDate = undefined;
    }

    // Build where clause
    const where: { userId: string; createdAt?: { gte: Date } } = { userId: user.id };
    if (startDate) {
      where.createdAt = { gte: startDate };
    }

    // Get aggregated stats
    const [
      totalInteractions,
      interactions,
      recentInteractions,
    ] = await Promise.all([
      prisma.designInteraction.count({ where }),
      prisma.designInteraction.findMany({
        where,
        select: {
          generatedImages: true,
          toolsUsed: true,
          tokensIn: true,
          tokensOut: true,
          costUsd: true,
        },
      }),
      prisma.designInteraction.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: {
          id: true,
          userMessage: true,
          generatedImages: true,
          createdAt: true,
        },
      }),
    ]);

    // Calculate totals
    let totalImages = 0;
    let totalTokensIn = 0;
    let totalTokensOut = 0;
    let totalCost = 0;
    const toolUsage: Record<string, number> = {};

    for (const interaction of interactions) {
      totalImages += interaction.generatedImages.length;
      totalTokensIn += interaction.tokensIn || 0;
      totalTokensOut += interaction.tokensOut || 0;
      totalCost += interaction.costUsd || 0;
      
      for (const tool of interaction.toolsUsed) {
        toolUsage[tool] = (toolUsage[tool] || 0) + 1;
      }
    }

    // Sort tools by usage
    const topTools = Object.entries(toolUsage)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 10)
      .map(([tool, count]) => ({ tool, count }));

    return NextResponse.json({
      period,
      stats: {
        totalInteractions,
        totalImages,
        totalTokensIn,
        totalTokensOut,
        totalCost: Math.round(totalCost * 100) / 100,
        avgImagesPerInteraction: totalInteractions > 0 
          ? Math.round((totalImages / totalInteractions) * 10) / 10 
          : 0,
        avgTokensPerInteraction: totalInteractions > 0
          ? Math.round((totalTokensIn + totalTokensOut) / totalInteractions)
          : 0,
      },
      topTools,
      recentInteractions,
    });
  } catch (error) {
    console.error('Get stats error:', error);
    return NextResponse.json({ error: 'Failed to get statistics' }, { status: 500 });
  }
}

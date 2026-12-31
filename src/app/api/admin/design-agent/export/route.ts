import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

/**
 * Export Design Agent data as CSV
 */
export async function GET(req: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return new Response('Unauthorized', { status: 401 });
    }

    // Check if user is admin
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });

    if (user?.role !== 'admin') {
      return new Response('Forbidden', { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const type = searchParams.get('type') || 'interactions';
    const startDate = searchParams.get('startDate');
    const endDate = searchParams.get('endDate');

    const where: any = {};
    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt.gte = new Date(startDate);
      if (endDate) where.createdAt.lte = new Date(endDate);
    }

    let csv = '';
    let filename = '';

    if (type === 'interactions') {
      const interactions = await prisma.designInteraction.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        include: {
          user: {
            select: {
              email: true,
              telegramConnection: {
                select: { username: true },
              },
            },
          },
        },
      });

      // Build CSV
      csv = 'Date,User Email,Telegram Username,Message,Tools Used,Images Generated,Tokens In,Tokens Out,Cost USD\n';
      
      for (const i of interactions) {
        const date = i.createdAt.toISOString();
        const email = i.user.email || '';
        const tgUsername = i.user.telegramConnection?.username || '';
        const message = `"${(i.userMessage || '').replace(/"/g, '""').substring(0, 200)}"`;
        const tools = i.toolsUsed.join(';');
        const images = i.generatedImages.length;
        const tokensIn = i.tokensIn || 0;
        const tokensOut = i.tokensOut || 0;
        const cost = i.costUsd || 0;

        csv += `${date},${email},${tgUsername},${message},${tools},${images},${tokensIn},${tokensOut},${cost}\n`;
      }

      filename = `design-agent-interactions-${new Date().toISOString().split('T')[0]}.csv`;
    } else if (type === 'usage') {
      const logs = await prisma.designAgentUsageLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        include: {
          user: {
            select: { email: true },
          },
        },
      });

      csv = 'Date,User Email,Action,Model,Tokens In,Tokens Out,Credits Used,Success,Duration MS,Error\n';

      for (const log of logs) {
        const date = log.createdAt.toISOString();
        const email = log.user.email || '';
        const action = log.action;
        const model = log.model || '';
        const tokensIn = log.tokensIn || 0;
        const tokensOut = log.tokensOut || 0;
        const credits = log.creditsUsed || 0;
        const success = log.success ? 'Yes' : 'No';
        const duration = log.duration || '';
        const error = `"${(log.errorMessage || '').replace(/"/g, '""')}"`;

        csv += `${date},${email},${action},${model},${tokensIn},${tokensOut},${credits},${success},${duration},${error}\n`;
      }

      filename = `design-agent-usage-${new Date().toISOString().split('T')[0]}.csv`;
    } else if (type === 'users') {
      const users = await prisma.user.findMany({
        where: {
          telegramConnection: { isNot: null },
        },
        include: {
          telegramConnection: true,
          brand: {
            select: { brandName: true, industry: true },
          },
          _count: {
            select: {
              designInteractions: true,
              generations: true,
            },
          },
        },
      });

      csv = 'User ID,Email,Telegram Username,Telegram First Name,Connected At,Brand Name,Industry,Total Interactions,Total Generations,Credits\n';

      for (const u of users) {
        csv += [
          u.id,
          u.email,
          u.telegramConnection?.username || '',
          u.telegramConnection?.firstName || '',
          u.telegramConnection?.connectedAt?.toISOString() || '',
          u.brand?.brandName || '',
          u.brand?.industry || '',
          u._count.designInteractions,
          u._count.generations,
          u.credits,
        ].join(',') + '\n';
      }

      filename = `design-agent-users-${new Date().toISOString().split('T')[0]}.csv`;
    }

    return new Response(csv, {
      headers: {
        'Content-Type': 'text/csv',
        'Content-Disposition': `attachment; filename="${filename}"`,
      },
    });
  } catch (error) {
    console.error('Failed to export data:', error);
    return new Response('Internal error', { status: 500 });
  }
}

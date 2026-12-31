import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * Block or unblock a user from using the Design Agent
 */
export async function POST(req: NextRequest, context: RouteContext) {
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
    const { blocked, reason } = await req.json();

    // Check if target user exists
    const targetUser = await prisma.user.findUnique({
      where: { id },
      select: { id: true },
    });

    if (!targetUser) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    if (blocked) {
      // Block the user
      await prisma.designAgentUserBlock.upsert({
        where: { userId: id },
        create: {
          userId: id,
          reason,
          blockedBy: userId,
        },
        update: {
          reason,
          blockedBy: userId,
          createdAt: new Date(),
        },
      });

      // Log the action
      await prisma.designAgentUsageLog.create({
        data: {
          userId: id,
          action: 'admin_block',
          metadata: { blockedBy: userId, reason },
        },
      });

      return NextResponse.json({ 
        success: true, 
        blocked: true,
        message: 'User has been blocked from the Design Agent',
      });
    } else {
      // Unblock the user
      await prisma.designAgentUserBlock.deleteMany({
        where: { userId: id },
      });

      // Log the action
      await prisma.designAgentUsageLog.create({
        data: {
          userId: id,
          action: 'admin_unblock',
          metadata: { unblockedBy: userId },
        },
      });

      return NextResponse.json({ 
        success: true, 
        blocked: false,
        message: 'User has been unblocked',
      });
    }
  } catch (error) {
    console.error('Failed to block/unblock user:', error);
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}

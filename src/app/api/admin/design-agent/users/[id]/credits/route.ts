import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * Adjust user credits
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
    const { amount, reason, operation = 'set' } = await req.json();

    if (typeof amount !== 'number' || isNaN(amount)) {
      return NextResponse.json({ error: 'Invalid amount' }, { status: 400 });
    }

    // Get current user
    const targetUser = await prisma.user.findUnique({
      where: { id },
      select: { id: true, credits: true },
    });

    if (!targetUser) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    let newCredits: number;
    let actualAdjustment: number;

    switch (operation) {
      case 'add':
        newCredits = targetUser.credits + amount;
        actualAdjustment = amount;
        break;
      case 'subtract':
        newCredits = Math.max(0, targetUser.credits - amount);
        actualAdjustment = targetUser.credits - newCredits;
        break;
      case 'set':
      default:
        newCredits = Math.max(0, amount);
        actualAdjustment = newCredits - targetUser.credits;
        break;
    }

    // Update credits
    const updatedUser = await prisma.user.update({
      where: { id },
      data: { credits: newCredits },
      select: { id: true, credits: true, email: true },
    });

    // Log the adjustment
    await prisma.designAgentUsageLog.create({
      data: {
        userId: id,
        action: 'admin_credit_adjustment',
        creditsUsed: actualAdjustment,
        metadata: {
          adjustedBy: userId,
          reason,
          operation,
          amount,
          previousCredits: targetUser.credits,
          newCredits,
        },
      },
    });

    return NextResponse.json({
      success: true,
      user: updatedUser,
      adjustment: {
        operation,
        amount,
        previousCredits: targetUser.credits,
        newCredits,
      },
    });
  } catch (error) {
    console.error('Failed to adjust credits:', error);
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

export async function POST(req: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { workflowId } = await req.json();
    if (!workflowId) return NextResponse.json({ error: 'workflowId required' }, { status: 400 });

    // Toggle like
    const existing = await prisma.workflowLike.findUnique({
      where: { userId_workflowId: { userId, workflowId } },
    });

    if (existing) {
      await prisma.workflowLike.delete({ where: { id: existing.id } });
      await prisma.visualWorkflow.update({
        where: { id: workflowId },
        data: { likeCount: { decrement: 1 } },
      });
      return NextResponse.json({ liked: false });
    } else {
      await prisma.workflowLike.create({ data: { userId, workflowId } });
      await prisma.visualWorkflow.update({
        where: { id: workflowId },
        data: { likeCount: { increment: 1 } },
      });
      return NextResponse.json({ liked: true });
    }
  } catch (error) {
    console.error('[Workflow Like] Error:', error);
    return NextResponse.json({ error: 'Failed' }, { status: 500 });
  }
}

// GET - check if user liked specific workflows
export async function GET(req: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ likedIds: [] });

    const likes = await prisma.workflowLike.findMany({
      where: { userId },
      select: { workflowId: true },
    });

    return NextResponse.json({ likedIds: likes.map(l => l.workflowId) });
  } catch {
    return NextResponse.json({ likedIds: [] });
  }
}

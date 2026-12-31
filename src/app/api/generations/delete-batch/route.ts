import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth/request-auth'; // Clerk session or FlyPic OAuth bearer (scoped)
import { prisma } from '@/lib/db';

/**
 * POST /api/generations/delete-batch - Delete multiple generations at once
 *
 * Body:
 * - ids: string[] - array of generation IDs to delete
 */
export async function POST(req: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { ids } = await req.json();

    if (!Array.isArray(ids) || ids.length === 0) {
      return NextResponse.json({ error: 'ids must be a non-empty array' }, { status: 400 });
    }

    // Verify ownership of all generations
    const owned = await prisma.generation.findMany({
      where: { id: { in: ids }, userId },
      select: { id: true },
    });

    const ownedIds = owned.map((g) => g.id);

    if (ownedIds.length === 0) {
      return NextResponse.json({ error: 'No matching generations found' }, { status: 404 });
    }

    // Delete related records first, then the generations
    await prisma.like.deleteMany({ where: { generationId: { in: ownedIds } } });
    await prisma.generationTag.deleteMany({ where: { generationId: { in: ownedIds } } });
    await prisma.generation.deleteMany({ where: { id: { in: ownedIds } } });

    return NextResponse.json({ success: true, deletedCount: ownedIds.length });
  } catch (error) {
    console.error('Batch delete error:', error);
    return NextResponse.json({ error: 'Failed to delete generations' }, { status: 500 });
  }
}

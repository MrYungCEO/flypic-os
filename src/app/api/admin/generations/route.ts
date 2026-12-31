/**
 * Admin Generations API
 * GET  — list all generations with search/filters
 * PATCH — toggle visibility on a generation
 */

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

async function requireAdmin() {
  const { userId } = await auth();
  if (!userId) return null;
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true },
  });
  return user?.role === 'admin' ? userId : null;
}

export async function GET(req: NextRequest) {
  try {
    const adminId = await requireAdmin();
    if (!adminId) return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });

    const { searchParams } = new URL(req.url);
    const page = parseInt(searchParams.get('page') || '1', 10);
    const limit = Math.min(parseInt(searchParams.get('limit') || '50', 10), 100);
    const search = searchParams.get('search') || '';
    const visibility = searchParams.get('visibility') || 'all'; // all | public | private
    const mediaType = searchParams.get('mediaType') || 'all'; // all | image | video
    const userId = searchParams.get('userId') || '';

    const where: any = {};
    if (visibility === 'public') where.isPublic = true;
    if (visibility === 'private') where.isPublic = false;
    if (mediaType !== 'all') where.type = mediaType;
    if (userId) where.userId = userId;
    if (search) {
      where.OR = [
        { prompt: { contains: search, mode: 'insensitive' } },
        { user: { email: { contains: search, mode: 'insensitive' } } },
        { user: { displayName: { contains: search, mode: 'insensitive' } } },
      ];
    }

    const [generations, total] = await Promise.all([
      prisma.generation.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          prompt: true,
          imageUrl: true,
          type: true,
          isPublic: true,
          model: true,
          quality: true,
          creditsUsed: true,
          createdAt: true,
          likeCount: true,
          aspectRatio: true,
          user: { select: { id: true, email: true, displayName: true, avatarUrl: true, subscriptionStatus: true } },
        },
      }),
      prisma.generation.count({ where }),
    ]);

    return NextResponse.json({
      generations,
      total,
      page,
      totalPages: Math.ceil(total / limit),
    });
  } catch (error) {
    console.error('[Admin/Generations] GET error:', error);
    return NextResponse.json({ error: 'Failed' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const adminId = await requireAdmin();
    if (!adminId) return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });

    const { generationId, isPublic } = await req.json();
    if (!generationId) return NextResponse.json({ error: 'generationId required' }, { status: 400 });

    await prisma.generation.update({
      where: { id: generationId },
      data: { isPublic: !!isPublic },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('[Admin/Generations] PATCH error:', error);
    return NextResponse.json({ error: 'Failed' }, { status: 500 });
  }
}

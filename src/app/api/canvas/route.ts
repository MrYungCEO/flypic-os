import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

export async function GET(req: NextRequest) {
    const { userId } = await auth();
    if (!userId) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const tab = searchParams.get('tab') || 'history';
    const limit = parseInt(searchParams.get('limit') || '20');
    const cursor = searchParams.get('cursor');
    const mediaType = searchParams.get('mediaType'); // 'image' | 'video' | 'vector' | null (all)
    const search = searchParams.get('search');

    if (tab === 'history') {
        const where: any = { userId };
        if (cursor) where.id = { lt: cursor };
        if (mediaType) where.type = mediaType;
        if (search) where.prompt = { contains: search, mode: 'insensitive' };

        const generations = await prisma.generation.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            take: limit + 1,
            select: {
                id: true,
                imageUrl: true,
                prompt: true,
                createdAt: true,
                type: true,
            },
        });

        const hasMore = generations.length > limit;
        const items = hasMore ? generations.slice(0, -1) : generations;
        const nextCursor = hasMore ? items[items.length - 1]?.id : null;

        return NextResponse.json({ items, hasMore, nextCursor });
    }

    if (tab === 'community') {
        const where: any = { isPublic: true };
        if (cursor) where.id = { lt: cursor };
        if (mediaType) where.type = mediaType;
        if (search) where.prompt = { contains: search, mode: 'insensitive' };

        const generations = await prisma.generation.findMany({
            where,
            orderBy: [{ likeCount: 'desc' }, { createdAt: 'desc' }],
            take: limit + 1,
            select: {
                id: true,
                imageUrl: true,
                prompt: true,
                createdAt: true,
                type: true,
                likeCount: true,
                user: {
                    select: {
                        displayName: true,
                        avatarUrl: true,
                    },
                },
            },
        });

        const hasMore = generations.length > limit;
        const items = hasMore ? generations.slice(0, -1) : generations;
        const nextCursor = hasMore ? items[items.length - 1]?.id : null;

        return NextResponse.json({ items, hasMore, nextCursor });
    }

    return NextResponse.json({ items: [], hasMore: false, nextCursor: null });
}

import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/db';

export async function GET(req: NextRequest) {
    const url = new URL(req.url);
    const q = url.searchParams.get('q')?.trim() || '';

    const whereArticle: any = { isPublished: true };
    if (q) {
        whereArticle.OR = [
            { title: { contains: q, mode: 'insensitive' } },
            { excerpt: { contains: q, mode: 'insensitive' } },
            { body: { contains: q, mode: 'insensitive' } },
            { tags: { has: q.toLowerCase() } },
        ];
    }

    const [categories, articles] = await Promise.all([
        prisma.kbCategory.findMany({
            where: { isPublished: true },
            orderBy: { sortOrder: 'asc' },
            include: { _count: { select: { articles: { where: { isPublished: true } } } } },
        }),
        prisma.kbArticle.findMany({
            where: whereArticle,
            orderBy: [{ isFeatured: 'desc' }, { sortOrder: 'asc' }, { createdAt: 'desc' }],
            take: q ? 50 : 200,
            select: {
                id: true,
                slug: true,
                title: true,
                excerpt: true,
                isFeatured: true,
                categoryId: true,
                tags: true,
                viewCount: true,
                helpfulCount: true,
            },
        }),
    ]);

    return NextResponse.json({ categories, articles });
}

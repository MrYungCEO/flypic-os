import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/db';

export async function GET(_req: NextRequest, ctx: { params: Promise<{ slug: string }> }) {
    const { slug } = await ctx.params;

    const article = await prisma.kbArticle.findUnique({
        where: { slug },
        include: { category: true },
    });

    if (!article || !article.isPublished) {
        return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    // Increment view count async — don't block response
    prisma.kbArticle.update({ where: { id: article.id }, data: { viewCount: { increment: 1 } } }).catch(() => { });

    return NextResponse.json({ article });
}

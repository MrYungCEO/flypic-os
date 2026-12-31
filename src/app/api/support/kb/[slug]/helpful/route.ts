import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/db';

export async function POST(req: NextRequest, ctx: { params: Promise<{ slug: string }> }) {
    const { slug } = await ctx.params;
    const body = await req.json().catch(() => ({}));
    const helpful = body.helpful !== false;

    const article = await prisma.kbArticle.findUnique({ where: { slug }, select: { id: true, isPublished: true } });
    if (!article || !article.isPublished) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    await prisma.kbArticle.update({
        where: { id: article.id },
        data: helpful ? { helpfulCount: { increment: 1 } } : { unhelpfulCount: { increment: 1 } },
    });

    return NextResponse.json({ ok: true });
}

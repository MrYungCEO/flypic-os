import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSupportAdmin } from '@/lib/support/auth';

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const { user, error } = await requireSupportAdmin();
    if (error || !user) return NextResponse.json({ error }, { status: error === 'Forbidden' ? 403 : 401 });
    const { id } = await ctx.params;
    const article = await prisma.kbArticle.findUnique({ where: { id }, include: { category: true } });
    if (!article) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    return NextResponse.json({ article });
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const { user, error } = await requireSupportAdmin();
    if (error || !user) return NextResponse.json({ error }, { status: error === 'Forbidden' ? 403 : 401 });
    const { id } = await ctx.params;
    const body = await req.json().catch(() => ({}));
    const data: any = {};
    if (typeof body.title === 'string') data.title = body.title;
    if (typeof body.slug === 'string') data.slug = body.slug;
    if (typeof body.categoryId === 'string') data.categoryId = body.categoryId;
    if (typeof body.body === 'string') data.body = body.body;
    if (typeof body.excerpt === 'string' || body.excerpt === null) data.excerpt = body.excerpt;
    if (Array.isArray(body.tags)) data.tags = body.tags.map((t: any) => String(t).toLowerCase());
    if (typeof body.isPublished === 'boolean') data.isPublished = body.isPublished;
    if (typeof body.isFeatured === 'boolean') data.isFeatured = body.isFeatured;
    if (typeof body.sortOrder === 'number') data.sortOrder = body.sortOrder;

    const article = await prisma.kbArticle.update({ where: { id }, data });
    return NextResponse.json({ article });
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const { user, error } = await requireSupportAdmin();
    if (error || !user) return NextResponse.json({ error }, { status: error === 'Forbidden' ? 403 : 401 });
    const { id } = await ctx.params;
    await prisma.kbArticle.delete({ where: { id } });
    return NextResponse.json({ ok: true });
}

import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSupportAdmin } from '@/lib/support/auth';

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const { user, error } = await requireSupportAdmin();
    if (error || !user) return NextResponse.json({ error }, { status: error === 'Forbidden' ? 403 : 401 });
    const { id } = await ctx.params;
    const body = await req.json().catch(() => ({}));
    const data: any = {};
    if (typeof body.name === 'string') data.name = body.name;
    if (typeof body.slug === 'string') data.slug = body.slug;
    if (typeof body.description === 'string' || body.description === null) data.description = body.description;
    if (typeof body.icon === 'string' || body.icon === null) data.icon = body.icon;
    if (typeof body.sortOrder === 'number') data.sortOrder = body.sortOrder;
    if (typeof body.isPublished === 'boolean') data.isPublished = body.isPublished;
    const category = await prisma.kbCategory.update({ where: { id }, data });
    return NextResponse.json({ category });
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const { user, error } = await requireSupportAdmin();
    if (error || !user) return NextResponse.json({ error }, { status: error === 'Forbidden' ? 403 : 401 });
    const { id } = await ctx.params;
    await prisma.kbCategory.delete({ where: { id } });
    return NextResponse.json({ ok: true });
}

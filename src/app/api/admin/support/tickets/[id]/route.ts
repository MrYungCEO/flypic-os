import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSupportAdmin } from '@/lib/support/auth';

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const { user, error } = await requireSupportAdmin();
    if (error || !user) return NextResponse.json({ error }, { status: error === 'Forbidden' ? 403 : 401 });

    const { id } = await ctx.params;
    const ticket = await prisma.supportTicket.findUnique({
        where: { id },
        include: {
            user: { select: { id: true, email: true, displayName: true, avatarUrl: true, role: true, credits: true, subscriptionStatus: true, planId: true, createdAt: true } },
            messages: { orderBy: { createdAt: 'asc' } },
        },
    });
    if (!ticket) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    return NextResponse.json({ ticket });
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const { user, error } = await requireSupportAdmin();
    if (error || !user) return NextResponse.json({ error }, { status: error === 'Forbidden' ? 403 : 401 });

    const { id } = await ctx.params;
    const body = await req.json().catch(() => ({}));
    const data: any = {};

    const validStatuses = ['open', 'pending', 'resolved', 'closed'];
    const validPriorities = ['low', 'normal', 'high', 'urgent'];
    const validCategories = ['general', 'billing', 'bug', 'feature', 'account', 'other'];

    if (body.status && validStatuses.includes(body.status)) {
        data.status = body.status;
        if (body.status === 'resolved' || body.status === 'closed') {
            data.resolvedAt = new Date();
        } else {
            data.resolvedAt = null;
        }
    }
    if (body.priority && validPriorities.includes(body.priority)) data.priority = body.priority;
    if (body.category && validCategories.includes(body.category)) data.category = body.category;
    if (Array.isArray(body.tags)) data.tags = body.tags.map((t: any) => String(t).toLowerCase()).slice(0, 20);
    if (typeof body.assignedTo === 'string' || body.assignedTo === null) data.assignedTo = body.assignedTo;

    const ticket = await prisma.supportTicket.update({ where: { id }, data });
    return NextResponse.json({ ticket });
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const { user, error } = await requireSupportAdmin();
    if (error || !user) return NextResponse.json({ error }, { status: error === 'Forbidden' ? 403 : 401 });
    const { id } = await ctx.params;
    await prisma.supportTicket.delete({ where: { id } });
    return NextResponse.json({ ok: true });
}

import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSupportUser } from '@/lib/support/auth';

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const { user, error } = await requireSupportUser();
    if (error || !user) return NextResponse.json({ error }, { status: 401 });

    const { id } = await ctx.params;
    const ticket = await prisma.supportTicket.findUnique({
        where: { id },
        include: {
            messages: {
                where: { isInternal: false },
                orderBy: { createdAt: 'asc' },
            },
        },
    });

    if (!ticket) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    if (ticket.userId !== user.id) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    return NextResponse.json({ ticket });
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const { user, error } = await requireSupportUser();
    if (error || !user) return NextResponse.json({ error }, { status: 401 });

    const { id } = await ctx.params;
    const existing = await prisma.supportTicket.findUnique({ where: { id }, select: { userId: true } });
    if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    if (existing.userId !== user.id) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const body = await req.json().catch(() => ({}));
    const data: any = {};
    if (body.status === 'closed' || body.status === 'open') data.status = body.status;
    if (body.status === 'closed') data.resolvedAt = new Date();

    const ticket = await prisma.supportTicket.update({ where: { id }, data });
    return NextResponse.json({ ticket });
}

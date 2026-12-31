import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSupportUser } from '@/lib/support/auth';

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const { user, error } = await requireSupportUser();
    if (error || !user) return NextResponse.json({ error }, { status: 401 });

    const { id } = await ctx.params;
    const ticket = await prisma.supportTicket.findUnique({ where: { id }, select: { userId: true, status: true } });
    if (!ticket) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    if (ticket.userId !== user.id) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const body = await req.json().catch(() => ({}));
    const text = String(body.body || '').trim();
    if (!text || text.length < 1) {
        return NextResponse.json({ error: 'Message body required' }, { status: 400 });
    }

    const now = new Date();
    const [message] = await prisma.$transaction([
        prisma.supportMessage.create({
            data: {
                ticketId: id,
                authorId: user.id,
                authorRole: 'user',
                authorEmail: user.email,
                body: text.slice(0, 10000),
            },
        }),
        prisma.supportTicket.update({
            where: { id },
            data: {
                lastMessageAt: now,
                status: ticket.status === 'resolved' || ticket.status === 'closed' ? 'open' : ticket.status,
            },
        }),
    ]);

    return NextResponse.json({ message }, { status: 201 });
}

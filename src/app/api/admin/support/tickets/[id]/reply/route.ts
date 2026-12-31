import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { ensureUserExists, requireSupportAdmin } from '@/lib/support/auth';
import { sendSupportReplyEmail } from '@/lib/email';

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const { user, error } = await requireSupportAdmin();
    if (error || !user) return NextResponse.json({ error }, { status: error === 'Forbidden' ? 403 : 401 });

    const { id } = await ctx.params;
    const ticket = await prisma.supportTicket.findUnique({
        where: { id },
        select: {
            id: true,
            status: true,
            subject: true,
            user: { select: { id: true, email: true, displayName: true } },
        },
    });
    if (!ticket) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    const body = await req.json().catch(() => ({}));
    const text = String(body.body || '').trim();
    const isInternal = body.isInternal === true;
    const newStatus = typeof body.status === 'string' ? body.status : null;

    if (!text || text.length < 1) {
        return NextResponse.json({ error: 'Message body required' }, { status: 400 });
    }

    await ensureUserExists(user);

    const now = new Date();
    const updateData: any = {
        lastMessageAt: now,
    };
    if (newStatus && ['open', 'pending', 'resolved', 'closed'].includes(newStatus)) {
        updateData.status = newStatus;
        if (newStatus === 'resolved' || newStatus === 'closed') {
            updateData.resolvedAt = now;
        }
    } else if (!isInternal && ticket.status === 'open') {
        updateData.status = 'pending';
    }

    const [message] = await prisma.$transaction([
        prisma.supportMessage.create({
            data: {
                ticketId: id,
                authorId: user.id,
                authorRole: 'staff',
                authorEmail: user.email,
                body: text.slice(0, 10000),
                isInternal,
            },
        }),
        prisma.supportTicket.update({ where: { id }, data: updateData }),
    ]);

    // Notify the ticket owner by email for non-internal replies.
    // Fire-and-forget: email failures must not block the reply response.
    if (!isInternal && ticket.user?.email) {
        await sendSupportReplyEmail({
            userId: ticket.user.id,
            email: ticket.user.email,
            displayName: ticket.user.displayName,
            ticketId: id,
            ticketSubject: ticket.subject,
            replyBody: text,
            messageId: message.id,
            staffName: user.displayName,
        });
    }

    return NextResponse.json({ message }, { status: 201 });
}

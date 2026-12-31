import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { ensureUserExists, requireSupportUser } from '@/lib/support/auth';

export async function GET() {
    const { user, error } = await requireSupportUser();
    if (error || !user) return NextResponse.json({ error }, { status: 401 });

    const tickets = await prisma.supportTicket.findMany({
        where: { userId: user.id },
        orderBy: { lastMessageAt: 'desc' },
        include: {
            _count: { select: { messages: true } },
        },
    });

    return NextResponse.json({ tickets });
}

export async function POST(req: NextRequest) {
    const { user, error } = await requireSupportUser();
    if (error || !user) return NextResponse.json({ error }, { status: 401 });

    let body: any;
    try {
        body = await req.json();
    } catch {
        return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
    }

    const subject = String(body.subject || '').trim();
    const message = String(body.message || '').trim();
    const category = String(body.category || 'general');
    const priority = String(body.priority || 'normal');

    if (!subject || subject.length < 3) {
        return NextResponse.json({ error: 'Subject is required' }, { status: 400 });
    }
    if (!message || message.length < 3) {
        return NextResponse.json({ error: 'Message is required' }, { status: 400 });
    }
    const validCategories = ['general', 'billing', 'bug', 'feature', 'account', 'other'];
    const validPriorities = ['low', 'normal', 'high', 'urgent'];
    if (!validCategories.includes(category)) {
        return NextResponse.json({ error: 'Invalid category' }, { status: 400 });
    }
    if (!validPriorities.includes(priority)) {
        return NextResponse.json({ error: 'Invalid priority' }, { status: 400 });
    }

    await ensureUserExists(user);

    const now = new Date();
    const ticket = await prisma.supportTicket.create({
        data: {
            userId: user.id,
            subject: subject.slice(0, 200),
            category,
            priority,
            status: 'open',
            lastMessageAt: now,
            messages: {
                create: {
                    authorId: user.id,
                    authorRole: 'user',
                    authorEmail: user.email,
                    body: message.slice(0, 10000),
                },
            },
        },
        include: {
            messages: true,
            _count: { select: { messages: true } },
        },
    });

    return NextResponse.json({ ticket }, { status: 201 });
}

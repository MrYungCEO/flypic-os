import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSupportAdmin } from '@/lib/support/auth';

export async function GET(req: NextRequest) {
    const { user, error } = await requireSupportAdmin();
    if (error || !user) {
        return NextResponse.json({ error }, { status: error === 'Forbidden' ? 403 : 401 });
    }

    const url = new URL(req.url);
    const status = url.searchParams.get('status');
    const priority = url.searchParams.get('priority');
    const category = url.searchParams.get('category');
    const q = url.searchParams.get('q')?.trim();

    const where: any = {};
    if (status && status !== 'all') where.status = status;
    if (priority && priority !== 'all') where.priority = priority;
    if (category && category !== 'all') where.category = category;
    if (q) {
        where.OR = [
            { subject: { contains: q, mode: 'insensitive' } },
            { user: { email: { contains: q, mode: 'insensitive' } } },
        ];
    }

    const [tickets, counts] = await Promise.all([
        prisma.supportTicket.findMany({
            where,
            orderBy: [{ status: 'asc' }, { lastMessageAt: 'desc' }],
            take: 200,
            include: {
                user: { select: { id: true, email: true, displayName: true, avatarUrl: true, role: true } },
                _count: { select: { messages: true } },
            },
        }),
        prisma.supportTicket.groupBy({
            by: ['status'],
            _count: { _all: true },
        }),
    ]);

    const statusCounts: Record<string, number> = { open: 0, pending: 0, resolved: 0, closed: 0 };
    for (const c of counts) statusCounts[c.status] = c._count._all;

    return NextResponse.json({ tickets, counts: statusCounts });
}

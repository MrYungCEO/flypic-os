import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

/**
 * Per-error drill-down.
 *
 * GET /api/admin/errors/{id}
 *   → full ErrorEvent row + the user record (if any) + sibling events sharing
 *     the same fingerprint (so the admin can see recurrence context).
 */

export async function GET(
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> },
) {
    try {
        const { userId } = await auth();
        if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        const me = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
        if (me?.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

        const { id } = await params;
        if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 });

        const event = await prisma.errorEvent.findUnique({ where: { id } });
        if (!event) return NextResponse.json({ error: 'Not found' }, { status: 404 });

        // Sibling occurrences — same fingerprint, recent window, for context.
        const siblings = await prisma.errorEvent.findMany({
            where: { fingerprint: event.fingerprint, id: { not: event.id } },
            orderBy: { createdAt: 'desc' },
            take: 20,
            select: {
                id: true,
                createdAt: true,
                level: true,
                statusCode: true,
                userId: true,
                model: true,
                provider: true,
            },
        });

        // User record for the offending user, if known
        const user = event.userId
            ? await prisma.user.findUnique({
                  where: { id: event.userId },
                  select: { id: true, email: true, displayName: true, credits: true, subscriptionStatus: true, createdAt: true },
              })
            : null;

        // First/last seen + total count for this fingerprint (all time)
        const [totalOccurrences, firstSeenRow, lastSeenRow, uniqueUsers] = await Promise.all([
            prisma.errorEvent.count({ where: { fingerprint: event.fingerprint } }),
            prisma.errorEvent.findFirst({
                where: { fingerprint: event.fingerprint },
                orderBy: { createdAt: 'asc' },
                select: { createdAt: true },
            }),
            prisma.errorEvent.findFirst({
                where: { fingerprint: event.fingerprint },
                orderBy: { createdAt: 'desc' },
                select: { createdAt: true },
            }),
            prisma.errorEvent.findMany({
                where: { fingerprint: event.fingerprint, userId: { not: null } },
                distinct: ['userId'],
                select: { userId: true },
            }),
        ]);

        return NextResponse.json({
            event: {
                ...event,
                createdAt: event.createdAt.toISOString(),
            },
            fingerprintStats: {
                totalOccurrences,
                firstSeen: firstSeenRow?.createdAt?.toISOString() ?? null,
                lastSeen: lastSeenRow?.createdAt?.toISOString() ?? null,
                uniqueUsers: uniqueUsers.length,
            },
            siblings: siblings.map((s) => ({ ...s, createdAt: s.createdAt.toISOString() })),
            user,
        });
    } catch (error) {
        console.error('[Admin Error Detail]', error);
        return NextResponse.json({ error: 'Failed to fetch error detail' }, { status: 500 });
    }
}

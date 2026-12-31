import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

export async function GET(req: Request) {
    try {
        const { userId } = await auth();
        if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
        if (user?.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

        const { searchParams } = new URL(req.url);
        const limit = Math.min(parseInt(searchParams.get('limit') || '50'), 200);
        const cursor = searchParams.get('cursor');
        const action = searchParams.get('action');
        const entityType = searchParams.get('entityType');
        const search = searchParams.get('search');

        const where: any = {};
        if (action) where.action = { contains: action };
        if (entityType) where.entityType = entityType;
        if (search) {
            where.OR = [
                { adminEmail: { contains: search, mode: 'insensitive' } },
                { action: { contains: search, mode: 'insensitive' } },
                { entityId: { contains: search, mode: 'insensitive' } },
            ];
        }

        const logs = await prisma.adminAuditLog.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            take: limit + 1,
            ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        });

        const hasMore = logs.length > limit;
        if (hasMore) logs.pop();

        // Enrich generation entries with imageUrl from Generation table if not in metadata
        const generationLogs = logs.filter(
            (l) => l.action === 'generation.created' && !(l.metadata as any)?.imageUrl
        );
        if (generationLogs.length > 0) {
            // Look up recent generations by userId + approximate createdAt
            const enrichments = await Promise.all(
                generationLogs.map(async (log) => {
                    const gen = await prisma.generation.findFirst({
                        where: {
                            userId: log.adminId,
                            createdAt: {
                                gte: new Date(new Date(log.createdAt).getTime() - 10000),
                                lte: new Date(new Date(log.createdAt).getTime() + 10000),
                            },
                        },
                        select: { imageUrl: true, prompt: true },
                        orderBy: { createdAt: 'desc' },
                    });
                    return { logId: log.id, gen };
                })
            );
            for (const { logId, gen } of enrichments) {
                if (gen) {
                    const log = logs.find((l) => l.id === logId);
                    if (log) {
                        (log as any).metadata = {
                            ...((log.metadata as any) || {}),
                            imageUrl: gen.imageUrl,
                            prompt: gen.prompt,
                        };
                    }
                }
            }
        }

        // Get total count for the filter
        const totalCount = await prisma.adminAuditLog.count({ where });

        // Get action type counts for filter badges
        const actionCounts = await prisma.adminAuditLog.groupBy({
            by: ['entityType'],
            _count: true,
        });

        return NextResponse.json({
            logs,
            nextCursor: hasMore ? logs[logs.length - 1]?.id : null,
            hasMore,
            totalCount,
            actionCounts: actionCounts.map(a => ({ type: a.entityType, count: a._count })),
        });
    } catch (error: any) {
        console.error('Audit log error:', error);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}

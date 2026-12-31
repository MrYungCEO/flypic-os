import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

/**
 * Admin error dashboard data.
 *
 * Everything is sourced from the ErrorEvent table (populated by
 * captureException / captureGenerationFailure / captureExternalApiFailure).
 * The DesignAgentUsageLog table is used purely for request-volume + success
 * rate calculations.
 *
 * GET  /api/admin/errors?range=1h|24h|7d|30d
 */

type StatusBucket = '4xx-client' | '401/403-auth' | '404-not-found' | '408/504-timeout' | '429-rate-limit' | '5xx-server' | '502/503-upstream' | 'no-status';

function classifyStatus(code: number | null | undefined): StatusBucket {
    if (!code) return 'no-status';
    if (code === 401 || code === 403) return '401/403-auth';
    if (code === 404) return '404-not-found';
    if (code === 408 || code === 504) return '408/504-timeout';
    if (code === 429) return '429-rate-limit';
    if (code === 502 || code === 503) return '502/503-upstream';
    if (code >= 500) return '5xx-server';
    if (code >= 400) return '4xx-client';
    return 'no-status';
}

export async function GET(req: NextRequest) {
    try {
        const { userId } = await auth();
        if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
        if (user?.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

        const range = req.nextUrl.searchParams.get('range') || '24h';
        const now = new Date();
        let since: Date;

        switch (range) {
            case '1h': since = new Date(now.getTime() - 60 * 60 * 1000); break;
            case '24h': since = new Date(now.getTime() - 24 * 60 * 60 * 1000); break;
            case '7d': since = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000); break;
            case '30d': since = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000); break;
            default: since = new Date(now.getTime() - 24 * 60 * 60 * 1000);
        }

        const where = { createdAt: { gte: since } };

        const [
            totalErrors,
            errorsBySurface,
            errorsByProvider,
            errorsByModel,
            errorsByLevel,
            errorsByName,
            statusRows,
            topUsersRaw,
            recentErrors,
        ] = await Promise.all([
            prisma.errorEvent.count({ where }),
            prisma.errorEvent.groupBy({
                by: ['surface'],
                where,
                _count: true,
                orderBy: { _count: { surface: 'desc' } },
            }),
            prisma.errorEvent.groupBy({
                by: ['provider'],
                where: { ...where, provider: { not: null } },
                _count: true,
                orderBy: { _count: { provider: 'desc' } },
            }),
            prisma.errorEvent.groupBy({
                by: ['model'],
                where: { ...where, model: { not: null } },
                _count: true,
                orderBy: { _count: { model: 'desc' } },
            }),
            prisma.errorEvent.groupBy({
                by: ['level'],
                where,
                _count: true,
            }),
            prisma.errorEvent.groupBy({
                by: ['errorName'],
                where: { ...where, errorName: { not: null } },
                _count: true,
                orderBy: { _count: { errorName: 'desc' } },
                take: 15,
            }),
            prisma.errorEvent.findMany({
                where,
                select: { statusCode: true },
            }),
            prisma.errorEvent.groupBy({
                by: ['userId'],
                where: { ...where, userId: { not: null } },
                _count: true,
                orderBy: { _count: { userId: 'desc' } },
                take: 10,
            }),
            prisma.errorEvent.findMany({
                where,
                orderBy: { createdAt: 'desc' },
                take: 150,
                select: {
                    id: true,
                    surface: true,
                    level: true,
                    message: true,
                    errorName: true,
                    userId: true,
                    provider: true,
                    model: true,
                    statusCode: true,
                    fingerprint: true,
                    endpoint: true,
                    createdAt: true,
                },
            }),
        ]);

        // ── Top issues (fingerprint-grouped) ──
        // Group by fingerprint to show recurring errors.
        const fingerprintGroups = await prisma.errorEvent.groupBy({
            by: ['fingerprint'],
            where,
            _count: true,
            _min: { createdAt: true },
            _max: { createdAt: true },
            orderBy: { _count: { fingerprint: 'desc' } },
            take: 12,
        });

        // Hydrate with a representative row (latest) + unique user count for each.
        const topIssues = await Promise.all(
            fingerprintGroups.map(async (g) => {
                const [sample, uniqueUsers] = await Promise.all([
                    prisma.errorEvent.findFirst({
                        where: { fingerprint: g.fingerprint, ...where },
                        orderBy: { createdAt: 'desc' },
                        select: {
                            id: true,
                            surface: true,
                            level: true,
                            message: true,
                            errorName: true,
                            provider: true,
                            model: true,
                            statusCode: true,
                        },
                    }),
                    prisma.errorEvent.findMany({
                        where: { fingerprint: g.fingerprint, userId: { not: null }, ...where },
                        distinct: ['userId'],
                        select: { userId: true },
                    }),
                ]);
                return {
                    fingerprint: g.fingerprint,
                    count: g._count,
                    firstSeen: g._min.createdAt?.toISOString() ?? null,
                    lastSeen: g._max.createdAt?.toISOString() ?? null,
                    affectedUsers: uniqueUsers.length,
                    sample,
                };
            }),
        );

        // ── Request volume / success rate (from DesignAgentUsageLog) ──
        const [totalGens, failedGens, modelStats, modelFailures] = await Promise.all([
            prisma.designAgentUsageLog.count({ where: { createdAt: { gte: since } } }),
            prisma.designAgentUsageLog.count({ where: { createdAt: { gte: since }, success: false } }),
            prisma.designAgentUsageLog.groupBy({
                by: ['model'],
                where: { createdAt: { gte: since }, model: { not: null } },
                _count: true,
            }),
            prisma.designAgentUsageLog.groupBy({
                by: ['model'],
                where: { createdAt: { gte: since }, success: false, model: { not: null } },
                _count: true,
            }),
        ]);
        const failureMap = new Map(modelFailures.map((f) => [f.model, f._count]));

        const modelLastErrors = await prisma.errorEvent.findMany({
            where: { ...where, model: { not: null } },
            orderBy: { createdAt: 'desc' },
            distinct: ['model'],
            select: { id: true, model: true, message: true, errorName: true, statusCode: true, createdAt: true },
            take: 30,
        });
        const lastErrorMap = new Map(
            modelLastErrors.map((e) => [e.model, { id: e.id, error: e.message, errorName: e.errorName, statusCode: e.statusCode, time: e.createdAt }]),
        );

        const modelHealth = modelStats
            .filter((m) => m.model)
            .map((m) => {
                const failed = failureMap.get(m.model) || 0;
                const le = lastErrorMap.get(m.model);
                return {
                    model: m.model!,
                    total: m._count,
                    failed,
                    rate: m._count > 0 ? Math.round((failed / m._count) * 1000) / 10 : 0,
                    lastErrorId: le?.id ?? null,
                    lastError: le?.error?.slice(0, 200) || null,
                    lastErrorName: le?.errorName ?? null,
                    lastErrorStatus: le?.statusCode ?? null,
                    lastErrorTime: le?.time?.toISOString() || null,
                };
            })
            .sort((a, b) => b.rate - a.rate);

        // ── Hourly trend (with total request volume for context) ──
        const hours = range === '1h' ? 12 : 24;
        const bucketMs = range === '1h' ? 5 * 60 * 1000 : 60 * 60 * 1000;
        const hourlyErrors: { hour: string; errors: number; total: number }[] = [];
        for (let i = hours - 1; i >= 0; i--) {
            const bucketStart = new Date(now.getTime() - (i + 1) * bucketMs);
            const bucketEnd = new Date(now.getTime() - i * bucketMs);
            const [errors, total] = await Promise.all([
                prisma.errorEvent.count({ where: { createdAt: { gte: bucketStart, lt: bucketEnd } } }),
                prisma.designAgentUsageLog.count({ where: { createdAt: { gte: bucketStart, lt: bucketEnd } } }),
            ]);
            hourlyErrors.push({ hour: bucketStart.toISOString(), errors, total });
        }

        // ── Status code classification ──
        const statusBuckets = new Map<string, number>();
        for (const r of statusRows) {
            const key = classifyStatus(r.statusCode);
            statusBuckets.set(key, (statusBuckets.get(key) || 0) + 1);
        }
        const byStatusCode = [...statusBuckets.entries()]
            .map(([bucket, count]) => ({ bucket, count }))
            .sort((a, b) => b.count - a.count);

        // ── Top affected users ──
        const topUserIds = topUsersRaw.map((u) => u.userId).filter((v): v is string => !!v);
        const topUserRecords = topUserIds.length > 0
            ? await prisma.user.findMany({
                  where: { id: { in: topUserIds } },
                  select: { id: true, email: true, displayName: true },
              })
            : [];
        const userMap = new Map(topUserRecords.map((u) => [u.id, u]));
        const topUsers = topUsersRaw.map((u) => ({
            userId: u.userId,
            count: u._count,
            email: u.userId ? userMap.get(u.userId)?.email ?? null : null,
            displayName: u.userId ? userMap.get(u.userId)?.displayName ?? null : null,
        }));

        const totalRequests = totalGens;
        const errorRate = totalRequests > 0 ? Math.round((totalErrors / totalRequests) * 1000) / 10 : 0;
        const successRate = totalRequests > 0 ? Math.round(((totalRequests - failedGens) / totalRequests) * 1000) / 10 : 100;

        return NextResponse.json({
            range,
            generatedAt: now.toISOString(),
            // KPIs
            errorRate,
            totalErrors,
            totalRequests,
            successRate,
            // Breakdowns
            errorsByAction: errorsBySurface.map((e) => ({ action: e.surface, count: e._count })),
            errorsByProvider: errorsByProvider.map((e) => ({ provider: e.provider, count: e._count })),
            errorsByModel: errorsByModel.map((e) => ({ model: e.model, count: e._count })),
            errorsByLevel: errorsByLevel.map((e) => ({ level: e.level, count: e._count })),
            errorsByName: errorsByName.map((e) => ({ name: e.errorName, count: e._count })),
            byStatusCode,
            topUsers,
            topIssues,
            // Lists
            recentErrors: recentErrors.map((e) => ({
                id: e.id,
                action: e.surface,
                error: e.message?.slice(0, 400),
                errorName: e.errorName,
                model: e.model,
                provider: e.provider,
                level: e.level,
                statusCode: e.statusCode,
                fingerprint: e.fingerprint,
                endpoint: e.endpoint,
                time: e.createdAt.toISOString(),
                userId: e.userId,
            })),
            modelHealth,
            hourlyErrors,
        });
    } catch (error) {
        console.error('[Admin Errors API]', error);
        return NextResponse.json({ error: 'Failed to fetch error data' }, { status: 500 });
    }
}

/**
 * GET /api/jobs/:id and GET /api/jobs?active=1 logic, framework-free so the
 * owner scoping is unit-tested. The route only supplies the Clerk user id.
 */

import { prisma as defaultPrisma } from '@/lib/db';
import { PJ_ACTIVE_STATUSES } from './config';
import { isProviderJobParams, providerJobView, tickProviderJob, type ProviderJobDeps } from './service';

/** How long a status request waits for an in-progress tick before answering with the current row. */
const TICK_WAIT_MS = 8_000;

const LEGACY_FIELDS = [
    'id', 'status', 'type', 'modelId', 'resultUrl', 'resultText', 'resultScenarios',
    'error', 'errorCode', 'creditsCharged', 'createdAt', 'startedAt', 'finishedAt',
] as const;

function legacy(job: any) {
    const out: Record<string, unknown> = {};
    for (const k of LEGACY_FIELDS) out[k] = job[k] ?? null;
    return out;
}

export async function jobStatusForOwner(
    userId: string | null | undefined,
    jobId: string,
    opts: { tick?: boolean; deps?: Partial<ProviderJobDeps> } = {}
): Promise<{ status: number; body: Record<string, unknown> }> {
    if (!userId) return { status: 401, body: { error: 'Unauthorized' } };
    const db = opts.deps?.prisma ?? defaultPrisma;
    let job = await db.job.findUnique({ where: { id: jobId } });
    // Same 404 for "missing" and "someone else's" — never confirm another user's job exists.
    if (!job || job.userId !== userId) return { status: 404, body: { error: 'Not found' } };

    if (isProviderJobParams(job.params)) {
        if (opts.tick !== false && (PJ_ACTIVE_STATUSES as readonly string[]).includes(job.status)) {
            const tick = tickProviderJob(job.id, { force: true, deps: opts.deps }).catch(() => 'poll_error');
            await Promise.race([tick, new Promise((r) => setTimeout(r, TICK_WAIT_MS))]);
            job = (await db.job.findUnique({ where: { id: jobId } })) ?? job;
        }
        const now = opts.deps?.now?.() ?? Date.now();
        return { status: 200, body: { ...legacy(job), providerJob: providerJobView(job, now) } };
    }
    return { status: 200, body: legacy(job) };
}

/** The owner's in-flight + recently finished provider jobs (for the generating cards after a reload). */
export async function listProviderJobsForOwner(
    userId: string | null | undefined,
    opts: { kinds?: string[]; recentMs?: number; deps?: Partial<ProviderJobDeps> } = {}
): Promise<{ status: number; body: Record<string, unknown> }> {
    if (!userId) return { status: 401, body: { error: 'Unauthorized' } };
    const db = opts.deps?.prisma ?? defaultPrisma;
    const now = opts.deps?.now?.() ?? Date.now();
    const since = new Date(now - (opts.recentMs ?? 30 * 60_000));
    const rows: any[] = await db.job.findMany({
        where: {
            userId,
            ...(opts.kinds?.length ? { type: { in: opts.kinds } } : {}),
            OR: [
                { status: { in: [...PJ_ACTIVE_STATUSES] } },
                { finishedAt: { gte: since } },
            ],
        },
        orderBy: { createdAt: 'desc' },
        take: 20,
    });
    const jobs = rows.filter((j) => isProviderJobParams(j.params)).map((j) => providerJobView(j, now));
    return { status: 200, body: { jobs } };
}

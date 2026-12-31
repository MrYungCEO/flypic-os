/**
 * Scheduled-workflow helpers for MCP. Ownership-scoped reads/writes of the
 * `ScheduledWorkflow` table (the queue behind the studio's "Scheduled" tab).
 * All functions take an already-resolved userId.
 */

import { prisma } from '@/lib/db';

const SELECT = {
    id: true,
    workflowId: true,
    workflowName: true,
    workflowType: true,
    scheduledAt: true,
    status: true,
    errorMessage: true,
    executedAt: true,
    createdAt: true,
} as const;

function serialize(s: { scheduledAt: Date; executedAt: Date | null; createdAt: Date; [k: string]: unknown }) {
    return {
        ...s,
        scheduledAt: s.scheduledAt.toISOString(),
        executedAt: s.executedAt ? s.executedAt.toISOString() : null,
        createdAt: s.createdAt.toISOString(),
    };
}

export async function listScheduledWorkflows(opts: {
    userId: string;
    status?: string | null;
    limit?: number;
}) {
    const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
    const where: Record<string, unknown> = { userId: opts.userId };
    if (opts.status) where.status = opts.status;
    const rows = await prisma.scheduledWorkflow.findMany({
        where: where as any,
        orderBy: { scheduledAt: 'desc' },
        take: limit,
        select: SELECT,
    });
    return { scheduled: rows.map(serialize) };
}

export type CancelScheduledResult =
    | { kind: 'cancelled'; id: string }
    | { kind: 'not_found' }
    | { kind: 'not_cancellable'; status: string };

export async function cancelScheduledWorkflow(opts: { userId: string; id: string }): Promise<CancelScheduledResult> {
    const row = await prisma.scheduledWorkflow.findFirst({
        where: { id: opts.id, userId: opts.userId },
        select: { id: true, status: true },
    });
    if (!row) return { kind: 'not_found' };
    if (row.status !== 'pending') {
        return { kind: 'not_cancellable', status: row.status };
    }
    await prisma.scheduledWorkflow.update({
        where: { id: row.id },
        data: { status: 'cancelled' },
    });
    return { kind: 'cancelled', id: row.id };
}

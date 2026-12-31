import { NextResponse } from 'next/server';
import { localJobs } from '@/lib/local-models/jobs';
import { currentUserIdOrNull, localDisabledResponse, localErrorResponse } from '@/lib/local-models/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/local/cancel — stop a local (ComfyUI) generation.
 * Body `{ jobId? }`: without a jobId it stops the active job (the running one,
 * else the oldest queued). Unknown job / no active job is a clean no-op: `{ cancelled: false, job: null }`.
 */
export async function POST(req: Request) {
    const disabled = localDisabledResponse();
    if (disabled) return disabled;
    const body = (await req.json().catch(() => ({}))) as { jobId?: unknown };
    const jobId = typeof body.jobId === 'string' && body.jobId ? body.jobId : null;
    const userId = await currentUserIdOrNull();
    const mine = (j: { userId: string | null }) => !j.userId || j.userId === userId;

    let target;
    if (jobId) {
        // A named job only — never fall back to someone else's render.
        target = localJobs.get(jobId);
        if (target && !mine(target)) target = undefined;
    } else {
        const active = localJobs.active().filter(mine);
        target = active.find(j => j.status === 'running') ?? active[0];
    }
    if (!target) return NextResponse.json({ cancelled: false, job: null, reason: 'No active local generation' });

    try {
        const job = await localJobs.cancel(target.id);
        return NextResponse.json({ cancelled: job?.status === 'cancelled', job: job ?? null });
    } catch (err) {
        return localErrorResponse(err, 'Could not cancel the job');
    }
}

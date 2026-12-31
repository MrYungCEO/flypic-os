import { NextResponse } from 'next/server';
import { localJobs } from '@/lib/local-models/jobs';
import { currentUserIdOrNull, localDisabledResponse, localErrorResponse } from '@/lib/local-models/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface RouteParams {
    params: Promise<{ jobId: string }>;
}

async function ownedJob(jobId: string) {
    const job = localJobs.get(jobId);
    if (!job) return null;
    if (job.userId && job.userId !== (await currentUserIdOrNull())) return null;
    return job;
}

/** GET /api/generate/local/:jobId — current job snapshot (poll fallback for the SSE stream). */
export async function GET(_req: Request, { params }: RouteParams) {
    const disabled = localDisabledResponse();
    if (disabled) return disabled;
    const { jobId } = await params;
    const job = await ownedJob(jobId);
    if (!job) return NextResponse.json({ error: 'Job not found' }, { status: 404 });
    return NextResponse.json({ job: localJobs.snapshot(jobId) });
}

/** DELETE /api/generate/local/:jobId — cancel (dequeue or interrupt) the ComfyUI prompt. */
export async function DELETE(_req: Request, { params }: RouteParams) {
    const disabled = localDisabledResponse();
    if (disabled) return disabled;
    const { jobId } = await params;
    const job = await ownedJob(jobId);
    if (!job) return NextResponse.json({ error: 'Job not found' }, { status: 404 });
    try {
        return NextResponse.json({ job: await localJobs.cancel(jobId) });
    } catch (err) {
        return localErrorResponse(err, 'Could not cancel the job');
    }
}

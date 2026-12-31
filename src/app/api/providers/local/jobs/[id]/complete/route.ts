import { NextResponse } from 'next/server';
import { localCallerUserId } from '@/lib/local-provider/auth';
import { completeLocalJob } from '@/lib/provider-jobs/local';

export const dynamic = 'force-dynamic';

/** Finish: { workerId, leaseId, status: 'succeeded', outputUrl } saves to the user's library; { status: 'failed', error } fails the job. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
    const userId = await localCallerUserId(req);
    const { id } = await params;
    const body = await req.json().catch(() => null);
    const { status, body: out } = await completeLocalJob(userId, id, body);
    return NextResponse.json(out, { status, headers: { 'Cache-Control': 'no-store' } });
}

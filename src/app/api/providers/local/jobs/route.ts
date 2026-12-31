import { NextResponse } from 'next/server';
import { localCallerUserId } from '@/lib/local-provider/auth';
import { claimLocalJob } from '@/lib/provider-jobs/local';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Worker long-poll: GET /api/providers/local/jobs?workerId=…&waitMs=25000
 * → { job } (claimed for this worker) or { job: null } after waiting.
 */
export async function GET(req: Request) {
    const userId = await localCallerUserId(req);
    const url = new URL(req.url);
    const waitRaw = url.searchParams.get('waitMs');
    const { status, body } = await claimLocalJob(userId, url.searchParams.get('workerId'), {
        waitMs: waitRaw == null ? undefined : Number(waitRaw),
        signal: req.signal,
    });
    return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

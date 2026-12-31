import { NextResponse } from 'next/server';
import { localCallerUserId } from '@/lib/local-provider/auth';
import { localJobProgress } from '@/lib/provider-jobs/local';

export const dynamic = 'force-dynamic';

/** Worker progress: { workerId, leaseId, progress (0..1), stage?, message? }. 409 { cancel: true } = stop. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
    const userId = await localCallerUserId(req);
    const { id } = await params;
    const body = await req.json().catch(() => null);
    const { status, body: out } = await localJobProgress(userId, id, body);
    return NextResponse.json(out, { status, headers: { 'Cache-Control': 'no-store' } });
}

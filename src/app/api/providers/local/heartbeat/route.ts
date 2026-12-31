import { NextResponse } from 'next/server';
import { localCallerUserId } from '@/lib/local-provider/auth';
import { heartbeatWorker } from '@/lib/local-provider/workers';

export const dynamic = 'force-dynamic';

/** Worker heartbeat (~every 15s). `{ status: 'offline' }` deregisters; `'unavailable'` = ComfyUI down. */
export async function POST(req: Request) {
    const userId = await localCallerUserId(req);
    const body = await req.json().catch(() => null);
    const { status, body: out } = await heartbeatWorker(userId, body);
    return NextResponse.json(out, { status, headers: { 'Cache-Control': 'no-store' } });
}

import { NextResponse } from 'next/server';
import { localCallerUserId } from '@/lib/local-provider/auth';
import { registerWorker } from '@/lib/local-provider/workers';

export const dynamic = 'force-dynamic';

/** FlyPic Desktop registers this machine as the user's `local` provider. Protocol: docs/LOCAL_PROVIDER.md. */
export async function POST(req: Request) {
    const userId = await localCallerUserId(req);
    const body = await req.json().catch(() => null);
    const { status, body: out } = await registerWorker(userId, body);
    return NextResponse.json(out, { status, headers: { 'Cache-Control': 'no-store' } });
}

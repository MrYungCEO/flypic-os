import { NextResponse } from 'next/server';
import { localCallerUserId } from '@/lib/local-provider/auth';
import { localStatusForUser } from '@/lib/local-provider/workers';

export const dynamic = 'force-dynamic';

/** The signed-in user's FlyPic Desktop machines and which local models are runnable now. */
export async function GET(req: Request) {
    const userId = await localCallerUserId(req);
    const { status, body } = await localStatusForUser(userId);
    return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

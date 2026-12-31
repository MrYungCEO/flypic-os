/** GET /api/oauth/grants — the signed-in user's connected apps (Clerk session only). */
import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { listGrantsForUser } from '@/lib/oauth/store';

export const dynamic = 'force-dynamic';

export async function GET() {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    return NextResponse.json({ apps: await listGrantsForUser(userId) }, { headers: { 'Cache-Control': 'no-store' } });
}

/** DELETE /api/oauth/grants/:id — disconnect an app: revokes the grant and all its tokens (Clerk session only). */
import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { revokeGrantForUser } from '@/lib/oauth/store';

export const dynamic = 'force-dynamic';

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const { id } = await params;
    const ok = await revokeGrantForUser(userId, id);
    if (!ok) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    return NextResponse.json({ ok: true });
}

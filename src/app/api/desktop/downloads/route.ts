import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth/request-auth';
import { prisma } from '@/lib/db';
import { desktopDownloadsFor } from '@/lib/desktop-downloads-access';

export const dynamic = 'force-dynamic';

/** FlyPic Desktop installer manifest — open to Free and guest users (see src/lib/desktop-downloads-access.ts). */
export async function GET() {
  const { userId } = await auth().catch(() => ({ userId: null as string | null }));
  const user = userId
    ? await prisma.user.findUnique({ where: { id: userId }, select: { subscriptionStatus: true, role: true } }).catch(() => null)
    : null;
  const { status, body } = desktopDownloadsFor(userId ?? null, user);
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

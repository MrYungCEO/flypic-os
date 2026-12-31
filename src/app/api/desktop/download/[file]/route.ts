import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth/request-auth';
import { prisma } from '@/lib/db';
import { presignGet } from '@/lib/storage';
import { rateLimit } from '@/lib/rate-limit';
import { logPlatformEvent } from '@/lib/audit';
import { DESKTOP_DOWNLOAD_RATE, desktopFileFor } from '@/lib/desktop-downloads-access';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'private, no-store' };

/**
 * One FlyPic Desktop release file — open to Free and guest users
 * (src/lib/desktop-downloads-access.ts). Returns 302 to a short-lived presigned
 * URL (valid 10 min), or `{ url, expiresAt }` with ?format=json (what /download
 * fetches at click time).
 */
export async function GET(req: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const { userId } = await auth().catch(() => ({ userId: null as string | null }));
  const user = userId
    ? await prisma.user.findUnique({ where: { id: userId }, select: { subscriptionStatus: true, role: true, email: true } }).catch(() => null)
    : null;

  const forwarded = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  const guestRateKey = forwarded || req.headers.get('x-real-ip')?.trim() || 'guest';

  const result = await desktopFileFor(userId ?? null, user, decodeURIComponent(file), {
    presign: (key, opts) => presignGet(key, opts),
    rateLimit: (key) => rateLimit(key, DESKTOP_DOWNLOAD_RATE.limit, DESKTOP_DOWNLOAD_RATE.windowMs).success,
    guestRateKey,
    logDownload: (e) =>
      logPlatformEvent({
        action: 'desktop.download',
        entityType: 'desktop_release',
        entityId: e.fileName,
        userId: e.userId ?? undefined,
        userEmail: user?.email ?? undefined,
        metadata: { version: e.version, expiresAt: e.expiresAt.toISOString(), guest: !e.userId },
      }),
  });

  const wantsJson = new URL(req.url).searchParams.get('format') === 'json';
  if (result.status === 200 && !wantsJson) {
    return NextResponse.redirect(String(result.body.url), { status: 302, headers: NO_STORE });
  }
  return NextResponse.json(result.body, { status: result.status, headers: NO_STORE });
}

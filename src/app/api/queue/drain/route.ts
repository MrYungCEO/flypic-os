import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth/request-auth'; // Clerk session or FlyPic OAuth bearer (scoped)
import { drainUserQueue } from '@/lib/queue/drain';

export const maxDuration = 300;

/**
 * User-triggered drain for their own queue. Called by the client while it
 * polls a queued job — this guarantees drains fire without relying on
 * next/server `after()` or the 1-minute cron.
 */
export async function POST() {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const ran = await drainUserQueue(userId);
    return NextResponse.json({ success: true, ran });
  } catch (error: any) {
    console.error('[queue/drain] drainUserQueue failed:', error);
    return NextResponse.json(
      { error: error?.message ?? 'drain failed' },
      { status: 500 },
    );
  }
}

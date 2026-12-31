import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth/request-auth'; // Clerk session or FlyPic OAuth bearer (scoped)
import { jobStatusForOwner } from '@/lib/provider-jobs/status';

export const dynamic = 'force-dynamic';

/**
 * Owner-scoped job status. Provider jobs (long video / motion transfer) also
 * carry `providerJob` — elapsed time, typical duration, retries, real error —
 * and each poll may advance the job one step (lease-guarded, ≤ every 8s).
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { userId } = await auth();
  const { id } = await params;
  const { status, body } = await jobStatusForOwner(userId, id);
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

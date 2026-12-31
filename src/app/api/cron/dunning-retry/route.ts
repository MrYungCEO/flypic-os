import { rejectUnauthorizedCron } from '@/lib/cron-auth';
/**
 * Dunning retry cron.
 *
 * Runs hourly: walks every FailedPayment whose nextRetryAt has elapsed, sends
 * the appropriate email for that retry step, and suspends accounts that have
 * exhausted the 4-attempt schedule.
 *
 * Configured in vercel.json. Protect with CRON_SECRET like the other crons.
 */

import { NextResponse } from 'next/server';
import { processDueRetries } from '@/lib/dunning';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const unauthorized = rejectUnauthorizedCron(request);
  if (unauthorized) return unauthorized;

  try {
    const result = await processDueRetries(200);
    return NextResponse.json({ success: true, ...result });
  } catch (err) {
    console.error('[cron] dunning-retry failed', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unknown error' },
      { status: 500 }
    );
  }
}

import { rejectUnauthorizedCron } from '@/lib/cron-auth';
import { NextResponse } from 'next/server';
import { drainAllQueues } from '@/lib/queue/drain';
import { drainProviderJobs } from '@/lib/provider-jobs/service';

export const maxDuration = 300;

/**
 * Safety-net drain + durable provider job poller (docs/DURABLE_JOBS.md).
 * The cron process (scripts/cron-runner.mjs) hits this every minute — the in-request
 * after() drain handles the fast path, but this catches jobs stranded by
 * timeouts or crashes.
 */
export async function GET(request: Request) {
  const unauthorized = rejectUnauthorizedCron(request);
  if (unauthorized) return unauthorized;

  try {
    // Long provider jobs (video / motion transfer) first: each tick is a
    // lease-guarded GET to the provider, finalized once into the feed. Bounded
    // to 90s so the generation queue below still gets its budget.
    const providerJobs = await drainProviderJobs({ budgetMs: 90_000 }).catch((err) => {
      console.error('[queue-drain] provider jobs drain failed:', err);
      return { checked: 0, outcomes: { error: 1 } };
    });
    const result = await drainAllQueues();
    return NextResponse.json({ success: true, ...result, providerJobs });
  } catch (error: any) {
    console.error('[queue-drain] Cron failed:', error);
    return NextResponse.json({ error: error?.message ?? 'cron failed' }, { status: 500 });
  }
}

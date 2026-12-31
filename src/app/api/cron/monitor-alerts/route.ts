import { rejectUnauthorizedCron } from '@/lib/cron-auth';
import { NextResponse } from 'next/server';
import { evaluateAlerts, pruneErrorEvents } from '@/lib/monitoring/alerts';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Cron entry point for the monitoring alert evaluator.
 * Runs every few minutes via Vercel Cron (see vercel.json).
 */
export async function GET(request: Request) {
  const unauthorized = rejectUnauthorizedCron(request);
  if (unauthorized) return unauthorized;

  const result = await evaluateAlerts();

  // Periodic retention sweep — runs once per invocation but cheap.
  let pruned = 0;
  try {
    pruned = await pruneErrorEvents(30);
  } catch (err) {
    console.error('[cron:monitor-alerts] prune failed', err);
  }

  return NextResponse.json({ ok: true, pruned, ...result });
}

import { rejectUnauthorizedCron } from '@/lib/cron-auth';
/**
 * Email queue worker — runs every few minutes via Vercel Cron.
 *
 * Picks up any EmailLog rows that are `queued` with `scheduledFor <= now`
 * and attempts them, with exponential backoff on failure.
 *
 * Setup: add to vercel.json crons with a schedule like "*\/5 * * * *".
 * Protected by CRON_SECRET header (same pattern as existing crons).
 */

import { NextResponse } from 'next/server';
import { processEmailQueue } from '@/lib/email';

export async function GET(request: Request) {
  const unauthorized = rejectUnauthorizedCron(request);
  if (unauthorized) return unauthorized;

  const batch = Number(new URL(request.url).searchParams.get('batch') || 50);
  try {
    const result = await processEmailQueue(Math.min(Math.max(batch, 1), 200));
    return NextResponse.json({ success: true, ...result });
  } catch (err) {
    console.error('[cron:email-queue] worker failed:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}

export const dynamic = 'force-dynamic';

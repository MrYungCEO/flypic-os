import { rejectUnauthorizedCron } from '@/lib/cron-auth';
/**
 * Weekly usage summary — runs every Monday morning via Vercel Cron.
 *
 * Iterates users who have at least one Generation in the past 7 days (or
 * are still sitting on credits but inactive), aggregates their activity,
 * and enqueues a branded summary email.
 *
 * Add to vercel.json: { "path": "/api/cron/weekly-summary", "schedule": "0 14 * * 1" }
 * (14:00 UTC = 09:00 ET / 06:00 PT Monday — tweakable via CRON schedule.)
 */

import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { sendWeeklySummaryEmail } from '@/lib/email';

const MAX_USERS_PER_RUN = 2000;

export async function GET(request: Request) {
  const unauthorized = rejectUnauthorizedCron(request);
  if (unauthorized) return unauthorized;

  try {
    const summary = await runWeeklySummary();
    return NextResponse.json({ success: true, ...summary });
  } catch (err) {
    console.error('[cron:weekly-summary] failed:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}

async function runWeeklySummary() {
  const now = new Date();
  const weekEnd = now;
  const weekStart = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  // Candidates: users with any generation in the past 7 days, plus
  // users with >50 credits who haven't heard from us in 14+ days (re-engagement).
  const activeUserIds = await prisma.generation.findMany({
    where: { createdAt: { gte: weekStart } },
    distinct: ['userId'],
    select: { userId: true },
    take: MAX_USERS_PER_RUN,
  });

  const userIds = new Set(activeUserIds.map((r) => r.userId));

  // Pull dormant-but-funded users (bounded)
  const reengagement = await prisma.user.findMany({
    where: {
      credits: { gte: 50 },
      OR: [
        { lastWeeklySummaryAt: null },
        { lastWeeklySummaryAt: { lt: new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000) } },
      ],
    },
    select: { id: true },
    take: 500,
  });
  for (const r of reengagement) userIds.add(r.id);

  let sent = 0;
  let skipped = 0;
  let errored = 0;

  for (const userId of userIds) {
    try {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          email: true,
          displayName: true,
          credits: true,
          currentStreak: true,
          emailPreferences: true,
          lastWeeklySummaryAt: true,
        },
      });
      if (!user?.email) {
        skipped++;
        continue;
      }

      // Respect opt-out early (service layer also checks, but save the DB queries)
      const prefs = (user.emailPreferences || {}) as { weeklySummary?: boolean };
      if (prefs.weeklySummary === false) {
        skipped++;
        continue;
      }
      // Don't resend if already sent in last 6 days
      if (
        user.lastWeeklySummaryAt &&
        user.lastWeeklySummaryAt.getTime() > now.getTime() - 6 * 24 * 60 * 60 * 1000
      ) {
        skipped++;
        continue;
      }

      const gens = await prisma.generation.findMany({
        where: { userId: user.id, createdAt: { gte: weekStart, lte: weekEnd } },
        select: { type: true, model: true, creditsUsed: true, prompt: true, likeCount: true },
      });

      const totalGenerations = gens.length;
      const imagesGenerated = gens.filter((g) => g.type !== 'video').length;
      const videosGenerated = gens.filter((g) => g.type === 'video').length;
      const creditsUsed = gens.reduce((sum, g) => sum + (g.creditsUsed || 0), 0);

      const modelTally = new Map<string, number>();
      for (const g of gens) {
        if (g.model) modelTally.set(g.model, (modelTally.get(g.model) || 0) + 1);
      }
      const topModel =
        [...modelTally.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || null;

      const topPromptSnippet =
        gens
          .slice()
          .sort((a, b) => (b.likeCount || 0) - (a.likeCount || 0))[0]?.prompt || null;

      await sendWeeklySummaryEmail({
        userId: user.id,
        email: user.email,
        displayName: user.displayName,
        weekStart,
        weekEnd,
        totalGenerations,
        imagesGenerated,
        videosGenerated,
        creditsUsed,
        creditsRemaining: user.credits,
        topModel,
        topPromptSnippet,
        currentStreak: user.currentStreak || 0,
      });
      sent++;
    } catch (err) {
      errored++;
      console.error(`[cron:weekly-summary] failed for ${userId}:`, err);
    }
  }

  return { total: userIds.size, sent, skipped, errored, weekStart: weekStart.toISOString(), weekEnd: weekEnd.toISOString() };
}

export const dynamic = 'force-dynamic';
// Long-running loop — bump timeout
export const maxDuration = 300;

#!/usr/bin/env node
/**
 * Cron runner — replaces Vercel Cron.
 *
 * Calls the app's /api/cron/* routes on their schedules with
 * `Authorization: Bearer $CRON_SECRET`. Dependency-free so it runs straight
 * from the production image (`node scripts/cron-runner.mjs`) as the Fly
 * `cron` process group.
 *
 *   CRON_SECRET     required — same value the web process has
 *   CRON_BASE_URL   default http://localhost:3000
 *
 *   node scripts/cron-runner.mjs                 run forever
 *   node scripts/cron-runner.mjs --list          print the schedule table
 *   node scripts/cron-runner.mjs --once <path>   fire one job now and exit
 *
 * Schedules are evaluated in UTC, as they were on Vercel.
 */

import { pathToFileURL } from 'node:url';

// Carried over 1:1 from the old vercel.json `crons` block.
export const JOBS = [
  { path: '/api/cron/queue-drain', schedule: '* * * * *' },
  { path: '/api/cron/status-check', schedule: '*/2 * * * *' },
  { path: '/api/cron/monitor-alerts', schedule: '*/3 * * * *' },
  { path: '/api/cron/execute-scheduled', schedule: '*/5 * * * *' },
  { path: '/api/cron/email-queue', schedule: '*/5 * * * *' },
  { path: '/api/cron/provider-alerts', schedule: '*/30 * * * *' },
  { path: '/api/cron/dunning-retry', schedule: '0 * * * *' },
  { path: '/api/cron/weekly-summary', schedule: '0 14 * * 1' },
];

// Longest route budget was 300s on Vercel; allow a little headroom.
const REQUEST_TIMEOUT_MS = 330_000;

function fieldMatches(field, value) {
  return field.split(',').some((part) => {
    const [range, stepRaw] = part.split('/');
    const step = stepRaw ? Number(stepRaw) : 1;
    if (range === '*') return value % step === 0;
    const [lo, hi = lo] = range.split('-').map(Number);
    return value >= lo && value <= hi && (value - lo) % step === 0;
  });
}

/** True when a 5-field cron expression fires at `date` (UTC, minute resolution). */
export function cronMatches(schedule, date) {
  const [minute, hour, dayOfMonth, month, dayOfWeek] = schedule.trim().split(/\s+/);
  return (
    fieldMatches(minute, date.getUTCMinutes()) &&
    fieldMatches(hour, date.getUTCHours()) &&
    fieldMatches(dayOfMonth, date.getUTCDate()) &&
    fieldMatches(month, date.getUTCMonth() + 1) &&
    fieldMatches(dayOfWeek, date.getUTCDay())
  );
}

const inFlight = new Set();

export async function runJob(job, { baseUrl, secret, fetchImpl = fetch, log = console.log }) {
  // Never stack a job on top of its own previous run.
  if (inFlight.has(job.path)) {
    log(`[cron] skip ${job.path} — previous run still in flight`);
    return { skipped: true };
  }
  inFlight.add(job.path);
  const started = Date.now();
  try {
    const res = await fetchImpl(`${baseUrl}${job.path}`, {
      headers: { authorization: `Bearer ${secret}` },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    await res.arrayBuffer().catch(() => {});
    log(`[cron] ${job.path} -> ${res.status} in ${Date.now() - started}ms`);
    return { status: res.status };
  } catch (err) {
    log(`[cron] ${job.path} failed after ${Date.now() - started}ms: ${err?.message ?? err}`);
    return { error: String(err?.message ?? err) };
  } finally {
    inFlight.delete(job.path);
  }
}

async function main() {
  const args = process.argv.slice(2);
  if (args[0] === '--list') {
    for (const job of JOBS) console.log(`${job.schedule.padEnd(14)} ${job.path}`);
    return;
  }

  const secret = process.env.CRON_SECRET;
  const baseUrl = (process.env.CRON_BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');
  if (!secret) {
    console.error('[cron] CRON_SECRET is not set — refusing to start');
    process.exit(1);
  }

  if (args[0] === '--once') {
    const job = JOBS.find((j) => j.path === args[1]);
    if (!job) {
      console.error(`[cron] unknown job "${args[1]}" — see --list`);
      process.exit(1);
    }
    const result = await runJob(job, { baseUrl, secret });
    process.exit(result.status && result.status < 400 ? 0 : 1);
  }

  console.log(`[cron] started — ${JOBS.length} jobs against ${baseUrl}`);
  const tick = () => {
    const now = new Date();
    for (const job of JOBS) {
      if (cronMatches(job.schedule, now)) void runJob(job, { baseUrl, secret });
    }
    // Re-arm on the next minute boundary so drift never skips a minute.
    setTimeout(tick, 60_000 - (Date.now() % 60_000) + 50);
  };
  setTimeout(tick, 60_000 - (Date.now() % 60_000) + 50);

  for (const signal of ['SIGTERM', 'SIGINT']) {
    process.on(signal, () => {
      console.log(`[cron] ${signal} — exiting`);
      process.exit(0);
    });
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main();
}

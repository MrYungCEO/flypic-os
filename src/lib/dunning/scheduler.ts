/**
 * Dunning — retry schedule
 *
 * Attempt 1 runs the moment we hear about a failure; subsequent attempts wait
 * 1 day, then 3 days, then 7 days. After the 4th attempt (cumulative 11-day
 * window) the account is suspended if still unpaid.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/** Offsets from firstFailedAt, one per attempt. Length determines maxAttempts. */
export const RETRY_INTERVALS_MS: readonly number[] = [
  0,
  1 * DAY_MS,
  3 * DAY_MS,
  7 * DAY_MS,
];

export const MAX_ATTEMPTS = RETRY_INTERVALS_MS.length;

export function computeNextRetry(
  firstFailedAt: Date,
  completedAttempts: number
): Date | null {
  if (completedAttempts >= RETRY_INTERVALS_MS.length) return null;
  const offset = RETRY_INTERVALS_MS[completedAttempts];
  return new Date(firstFailedAt.getTime() + offset);
}

export function isFinalAttempt(completedAttempts: number): boolean {
  return completedAttempts >= RETRY_INTERVALS_MS.length - 1;
}

/** Human-readable label for an attempt number — used in emails + admin UI. */
export function attemptLabel(attemptNumber: number): string {
  switch (attemptNumber) {
    case 1: return 'First attempt';
    case 2: return 'Second attempt (1 day later)';
    case 3: return 'Third attempt (3 days later)';
    case 4: return 'Final attempt (7 days later)';
    default: return `Attempt #${attemptNumber}`;
  }
}

/**
 * Durable provider jobs — statuses, per-model time budgets, lease timing.
 * See docs/DURABLE_JOBS.md.
 *
 * Long provider calls (Higgsfield video + Genjutsu motion transfer, Replicate
 * video / Kling motion control) are never awaited inside an HTTP request. The
 * route submits, persists a `Job` row and returns `{ jobId }`; the cron drain
 * (and the owner's own status polls) advance the row until it is terminal.
 */

/** Job.status values used by provider jobs (the generation queue uses queued/running). */
export const PJ_STATUS = {
    /** Row persisted, provider POST not confirmed yet. Never resubmitted if stuck. */
    submitting: 'submitting',
    /** Accepted by the provider; waiting for its result. */
    pending: 'provider_pending',
    /** Leased by one worker (poll / finalize / recorded resubmit). */
    leased: 'provider_polling',
    succeeded: 'succeeded',
    failed: 'failed',
} as const;

export const PJ_ACTIVE_STATUSES = [PJ_STATUS.submitting, PJ_STATUS.pending, PJ_STATUS.leased] as const;

/** Job.type for provider jobs (the generation queue uses image/text/...). */
export type ProviderJobKind = 'video' | 'motion-transfer' | 'image';
export type ProviderJobProvider = 'higgsfield' | 'replicate' | 'local';

/**
 * `local` provider jobs (FlyPic Desktop pull-workers, docs/LOCAL_PROVIDER.md).
 * `provider_pending` = queued for the user's desktop; `provider_polling` =
 * claimed by one worker (startedAt is the claim/lease token, the lease id is
 * stored as the job's requestId).
 */
/** A queued local job no online worker picks up within this long fails (`local_worker_offline`). */
export const LOCAL_UNCLAIMED_MAX_MS = 10 * 60_000;
/** A claimed job whose worker has been silent (no heartbeat/progress) this long goes back to the queue. */
export const LOCAL_WORKER_LOST_MS = 3 * 60_000;
/** At most this many claims per job (the first + one re-queue after a lost worker). */
export const LOCAL_MAX_CLAIMS = 2;

/**
 * A lease older than this is treated as abandoned (machine restart / crash)
 * and may be taken over. Covers a slow download + re-upload of a large video.
 */
export const LEASE_MS = 10 * 60_000;

/** A `submitting` row older than this had its POST outcome lost; it fails safe (no resubmit). */
export const SUBMIT_STALE_MS = 10 * 60_000;

/** Poll backoff: first poll after 10s, ×1.5 each time, capped at 60s (cron ticks every minute anyway). */
export const POLL_MIN_MS = 10_000;
export const POLL_MAX_MS = 60_000;
export function nextPollDelayMs(polls: number): number {
    return Math.min(POLL_MAX_MS, Math.round(POLL_MIN_MS * Math.pow(1.5, Math.max(0, polls))));
}

/** At most one resubmit, and only after a provider-reported generic failure. */
export const MAX_SUBMITS = 2;

export interface ModelTiming {
    /** Stop polling (and fail with errorCode `provider_timeout`) after this long. */
    maxAgeMs: number;
    /** Shown to the user as "usually takes ~N min". */
    typicalSec: number;
}

const MIN = 60_000;

/**
 * Per-model budgets. Genjutsu motion transfer ran > 4m40s twice in prod on
 * 2026-10-03 (and was still running at Higgsfield), so its budget is 45 min.
 * Matched in order; first hit wins.
 */
const TIMINGS: Array<{ match: (provider: string, modelId: string, kind: string) => boolean; timing: ModelTiming; label: string }> = [
    { label: 'Local (FlyPic Desktop) video / motion swap', match: (p, _m, k) => p === 'local' && k !== 'image', timing: { maxAgeMs: 90 * MIN, typicalSec: 10 * 60 } },
    { label: 'Local (FlyPic Desktop) image', match: (p) => p === 'local', timing: { maxAgeMs: 30 * MIN, typicalSec: 90 } },
    { label: 'Higgsfield Genjutsu motion transfer', match: (p, m) => p === 'higgsfield' && /genjutsu/i.test(m), timing: { maxAgeMs: 45 * MIN, typicalSec: 8 * 60 } },
    { label: 'Kling motion control (Replicate / Higgsfield)', match: (_p, m) => /motion[-_ ]?control/i.test(m), timing: { maxAgeMs: 40 * MIN, typicalSec: 6 * 60 } },
    { label: 'Any motion transfer', match: (_p, _m, k) => k === 'motion-transfer', timing: { maxAgeMs: 40 * MIN, typicalSec: 6 * 60 } },
    { label: 'Higgsfield video', match: (p, _m, k) => p === 'higgsfield' && k === 'video', timing: { maxAgeMs: 30 * MIN, typicalSec: 3 * 60 } },
    { label: 'Replicate video', match: (p, _m, k) => p === 'replicate' && k === 'video', timing: { maxAgeMs: 30 * MIN, typicalSec: 3 * 60 } },
    { label: 'Image (handed off after the request wait)', match: (_p, _m, k) => k === 'image', timing: { maxAgeMs: 20 * MIN, typicalSec: 60 } },
];

const DEFAULT_TIMING: ModelTiming = { maxAgeMs: 30 * MIN, typicalSec: 3 * 60 };

export function timingFor(provider: string, modelId: string, kind: string): ModelTiming {
    return TIMINGS.find((t) => t.match(provider, modelId, kind))?.timing ?? DEFAULT_TIMING;
}

/** For docs / admin display. */
export function timingTable(): Array<{ label: string; maxAgeMin: number; typicalMin: number }> {
    return TIMINGS.map((t) => ({ label: t.label, maxAgeMin: t.timing.maxAgeMs / MIN, typicalMin: t.timing.typicalSec / 60 }));
}

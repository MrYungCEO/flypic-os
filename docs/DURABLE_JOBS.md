# Durable provider jobs

**Problem (prod, 2026-10-03):** long Higgsfield jobs were polled *inside* the
HTTP request. Genjutsu request `75d2601b-93ee-4b06-aff7-5c4c660edc4b` was
submitted at 12:44:10 and "timed out" on our side at 12:48:50. The user retried, and
`763ecf81-4432-4257-813b-fa129682c37c` timed out the same way (12:49:06 → 12:53:47).
Higgsfield kept running and billing both jobs on the user's own BYOK account, and
neither result reached the feed.

**Rule now:** no HTTP request waits for a provider to finish. Routes submit,
persist a `Job` row, and return `202 { jobId }`. The background drain finishes
the job.

## Flow

```
client ──POST /api/video | /api/motion-transfer──▶ route
   route: validate · plan gate · BYOK gate · source checks (no network to provider yet)
   1. Job row created           status=submitting   (params = exact provider body + feed metadata)
   2. ONE provider POST         (Higgsfield createHiggsfieldRequest / Replicate createPrediction)
   3. Job row updated           status=provider_pending, providerResponseRaw.requestId, attempts=1
   4. 202 { jobId, requestId, predictionId, typicalSec, maxAgeSec }
client ── shows a persistent "generating" card bound to jobId (ProviderJobCards)
       ── polls GET /api/jobs/:id every 5s, with no give-up; GET /api/jobs?active=1 after a reload
cron (every minute)  ── /api/cron/queue-drain → drainProviderJobs()
status poll (owner)  ── tickProviderJob(force, ≤ every 8s)
   tick = claim lease (CAS) → provider GET → pending: back off · failed: real reason · succeeded:
          download → put() to storage (deterministic key) → in ONE transaction: CAS job→succeeded
          + Generation.create (the feed entry) + generationId on the job
```

Code: `src/lib/provider-jobs/` (`config.ts` budgets, `adapters.ts` provider
GETs, `service.ts` submit/tick/drain/view, `submit.ts` route helpers,
`status.ts` owner-scoped handlers, `handoff.ts`, `recover.ts`). UI:
`src/components/provider-jobs/ProviderJobCards.tsx`.

### What uses it

| Path | Before | Now |
|---|---|---|
| `/api/video` Higgsfield (all video models) | `runHiggsfield` wait of 280s | durable job, 202 |
| `/api/video` Replicate video | `waitForPrediction` wait of 300s | durable job, 202 |
| `/api/motion-transfer` every Higgsfield MOTION_MODELS entry (Genjutsu, Kling 3 / 2.6 MC Pro/Std, Wan 3.0 Prime / 3.0 / 2.7 R2V) | `runHiggsfield` wait of 280s | durable job, 202 — via `submitMotionJob` (`provider-jobs/motion.ts`) |
| `/api/motion-transfer` Kling 2.6 MC (Replicate) | prediction id + client polling, 10-min client give-up | durable job, 202 via `submitMotionJob`; legacy `GET ?predictionId=` answers from the job (no duplicate feed row) |
| MCP `generate_video` / `motion_transfer`, visual-workflow video nodes, Higgsfield image worker (`ai-generation`) | inline wait; on timeout the result was lost | still wait inline (callers need the URL), but when **our** wait ends the still-running request is **adopted** as a durable job (`handoff.ts`), saved to the feed when done, and **never resubmitted** |
| `/api/video` Atlas Cloud | inline | unchanged; unreachable under pure BYOK (there is no Atlas BYOK key) |

### Job row (existing `Job` table — **no migration**)

| column | provider-job meaning |
|---|---|
| `status` | `submitting` → `provider_pending` ⇄ `provider_polling` (leased) → `succeeded` / `failed` |
| `provider`, `modelId`, `type` | `higgsfield`/`replicate`, the picked model, `video` / `motion-transfer` / `image` |
| `params` | `{ pj:1, submitModelId, input (exact body), label, output (feed metadata) }` |
| `providerResponseRaw` | `{ requestId, statusUrl, submittedAt, nextPollAt, polls, lastStatus, lastError, retries[], resubmitInFlight, maxAgeMs, typicalSec, generationId, origin, last (trimmed provider body) }` |
| `startedAt` | **lease token**: when the current worker took the row |
| `attempts` | provider POSTs for this job (1, or 2 after the single recorded retry) |
| `resultUrl`, `error`, `errorCode`, `finishedAt` | outcome |

Provider statuses are new strings, so the generation queue's zombie sweeps
(which only touch `queued`/`running`) never kill a provider job.

`errorCode` values: `provider_failed`, `provider_content_filter`,
`provider_timeout` (we stopped waiting, nothing was resubmitted), `submit_failed`
(the POST itself errored), `submit_unknown` (crash between the POST and the
update, failed safe), `resubmit_unknown` (crash during the one retry, failed safe).

### Concurrency (2 web machines + 1 cron machine)

* Every state change is `updateMany WHERE id AND status [AND startedAt = leaseToken]`.
* Only the lease holder polls, finalizes, or resubmits. A lease older than
  `LEASE_MS` (10 min) is taken over (machine restart). The old holder's later writes
  hit the token CAS and fail (`lost_race`). The feed row is created in the
  same transaction as the CAS that marks the job `succeeded`, so a result is saved
  **exactly once**.
* The storage key is deterministic (`<prefix>/<userId>-<jobId>.mp4`), so a takeover
  re-upload overwrites the same object.
* The cron calls `CRON_BASE_URL` (`web.process.flypic-web.internal`), so the drain runs
  on whichever web machine answers. That's fine because of the leases.

### Retry and resubmit rules

* We **never** resubmit because *we* stopped waiting (`provider_timeout`, handoff, lost submit).
* The existing "retry once" applies only to a **provider-reported generic failure**
  (Higgsfield `failed` + empty or "Generation failed"), at most once per job, and
  only within the first half of the max age. It is recorded in
  `providerResponseRaw.retries[]` and `attempts=2`. The card shows a **"retried once"**
  badge so the user knows their account may show two runs.
* Before that POST the row is marked `resubmitInFlight`. If a takeover finds the mark
  set, it fails the job (`resubmit_unknown`) and does **not** POST again.

## Per-model max ages (`src/lib/provider-jobs/config.ts`)

| Model / path | Max age (stop polling) | "Usually takes" shown |
|---|---|---|
| Higgsfield Genjutsu motion transfer | **45 min** | ~8 min |
| Kling motion control (Replicate / Higgsfield) | 40 min | ~6 min |
| Any other motion transfer | 40 min | ~6 min |
| Higgsfield video | 30 min | ~3 min |
| Replicate video | 30 min | ~3 min |
| Image handed off after the request-time wait | 20 min | ~1 min |

Polling backoff: 10s, then ×1.5, capped at 60s. The cron ticks every minute, and a
watching owner's status poll can tick at most every 8s. A provider GET error or a
missing key never fails a job early. It is shown on the card (`note`) and retried
until the max age is reached.

Typical durations are estimates (Genjutsu ran past 4m40s twice in prod).
Tune them in `config.ts`.

## Client

* `ProviderJobCards` (mounted in UnifiedStudio's main area for `video` and
  `motion-transfer`, and on the Motion Transfer page) shows: label, spinner,
  live elapsed m:ss, "usually ~N min", the provider's own status, "retried once",
  and a "safe to leave or reload" note. On success: "saved to your feed" plus a
  thumbnail; the studio grid refreshes and, if the job was started in this tab, the
  video opens. On failure: the real provider reason and request id.
* Survives reload: job ids live in `localStorage['flypic_provider_jobs_v1']`
  and the server is asked for in-flight jobs (`GET /api/jobs?active=1&kinds=…`,
  owner-scoped), so cards also appear on another tab or device.
* There is no client give-up. Polling stops only when the server reports a terminal state.
* `GET /api/jobs/:id` is owner-scoped. Anonymous gets 401; a missing job or someone
  else's job gets 404. The response carries `providerJob` (a safe view: never the
  provider input or key).

## Recovery of lost jobs

GET-only, using the **user's** stored BYOK key, server-side. A fetch guard throws on
any non-GET to `api.higgsfield.ai` / `api.replicate.com`. If the request completed,
the output is copied to storage and saved to the user's feed once. Re-running reports
`already_saved`. If the request is still running, it is adopted and the cron finishes it.
Recovered jobs are created at the submit limit, so nothing resubmits them.

**Option A — inside production (recommended; the runtime image has no tsx):**
sign in to flypic.ai as an admin and run this from the browser console:

```js
// dry run first (no writes) — shows Higgsfield's status / output url
await (await fetch('/api/admin/provider-jobs/recover', { method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ provider: 'higgsfield', requestId: '75d2601b-93ee-4b06-aff7-5c4c660edc4b', userId: 'user_3CRUheIRqLvGNomQ5ma20ER4PO1', kind: 'motion-transfer' }) })).json()
// then save it to the feed
await (await fetch('/api/admin/provider-jobs/recover', { method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ provider: 'higgsfield', requestId: '75d2601b-93ee-4b06-aff7-5c4c660edc4b', userId: 'user_3CRUheIRqLvGNomQ5ma20ER4PO1', kind: 'motion-transfer', confirm: true }) })).json()
// repeat both for 763ecf81-4432-4257-813b-fa129682c37c
```

**Option B — the script, from a checkout with the production server env**
(`DATABASE_URL`, `BYOK_ENCRYPTION_KEY`, `S3_*` / `S3_PUBLIC_BASE_URL`):

```bash
npx tsx scripts/recover-provider-job.mts --provider higgsfield \
  --request-id 75d2601b-93ee-4b06-aff7-5c4c660edc4b --user user_3CRUheIRqLvGNomQ5ma20ER4PO1 --dry-run
npx tsx scripts/recover-provider-job.mts --provider higgsfield \
  --request-id 75d2601b-93ee-4b06-aff7-5c4c660edc4b --user user_3CRUheIRqLvGNomQ5ma20ER4PO1
npx tsx scripts/recover-provider-job.mts --provider higgsfield \
  --request-id 763ecf81-4432-4257-813b-fa129682c37c --user user_3CRUheIRqLvGNomQ5ma20ER4PO1 --dry-run
npx tsx scripts/recover-provider-job.mts --provider higgsfield \
  --request-id 763ecf81-4432-4257-813b-fa129682c37c --user user_3CRUheIRqLvGNomQ5ma20ER4PO1
```

`--model` defaults to Genjutsu for `--kind motion-transfer` (the default for
Higgsfield). `--prompt` sets the feed caption. Caveat: whether Higgsfield still
serves an output URL hours or days later is unverified. If the GET reports
`completed` but the download fails three times, the provider URL is saved as-is.

## Tests

```bash
npm run -s test:provider-jobs   # 24 tests (incl. motion-durable: every MOTION_MODELS entry → durable submit), mocked providers + in-memory DB (fake-db.ts)
npm run -s test:byok            # existing 157
bash scripts/tsc-baseline-diff.sh d62496d   # no new tsc errors
```

Covered: a 12-min job (old timeout 4m40s) completes via cron; two concurrent drains
plus a status poll finalize once; a machine dying mid-finalize is taken over and the
zombie can't double-save; a restart resumes the same request id; a provider failure
surfaces the real reason and request id; a generic failure is resubmitted exactly once
and recorded; our own timeout and a lost submit never resubmit; the `runHiggsfield`
timeout hands off; status endpoint auth; recovery is GET-only, idempotent, and the
dry run writes nothing.

## Real-app verification (2026-10-03)

This was run in the real app: `next dev --webpack` on :3100 from this worktree.
- **Database:** a throwaway docker Postgres with the schema pushed, never Neon.
- **Sign-in:** the Clerk *dev* instance (sign-in ticket for the owner's dev account).
- **Higgsfield:** mocked by a `NODE_OPTIONS=--require` fetch preload. Every provider call was logged; none reached the real API.
- **Cron:** a loop calling `/api/cron/queue-drain` every 60s with the cron bearer secret.

Puppeteer drove the real Motion Transfer page (Genjutsu, inputs picked "From feed"):
- After Generate, the card appears with a live timer and "usually ~8 min".
- A reload brings back the same card for the same job.
- Studio video mode shows the same in-flight card.
- With the page closed, only the cron drain advanced the job; the DB went `provider_pending` → `succeeded`.
- On return the card says "Done … saved to your feed" and the video is in the studio feed.
- A provider failure shows the real reason plus request id.
- Ran at 1440 and 390 widths.
- Anonymous `GET /api/jobs/:id` returned 401.
- Final tally: 7 jobs, 7 provider POSTs, `attempts=1` on all, one feed row per succeeded job.
- A dev-server restart mid-job was also exercised: both pending jobs finalized on the next cron tick.

Found while testing (pre-existing, not changed here): `src/lib/storage.ts`
does `process.env.S3_ENDPOINT ??= process.env.AWS_ENDPOINT_URL_S3`. When the
AWS var is unset this stores the *string* `"undefined"`, so
`isStorageConfigured()` is true on any machine without Tigris env and
`put()` throws `Invalid URL`. Prod has the Tigris vars, so it's unaffected. Locally,
provider jobs kept retrying (`lastError: Invalid URL`) without failing or resubmitting
until the `S3_*` vars were set to empty strings.

## Deploy notes

* **Migration: none.** Uses existing `Job` columns.
* The web and cron process groups (`deploy/fly/fly.toml`) are unchanged. The cron
  already hits `/api/cron/queue-drain` every minute; it now drains provider jobs
  first (90s budget), then the generation queue.
* Prod build args from `deploy/fly/fly.toml` `[build.args]`: set
  `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` to the `pk_live_…` value in
  `../flypic/.env.local.bak-prod-clerk`, and fill `S3_PUBLIC_BASE_URL` (Tigris
  virtual-host URL). The other `NEXT_PUBLIC_*` values are already filled.
* During rollout, old browser tabs may still poll `GET /api/motion-transfer?predictionId=`.
  That path now answers from the job, so no duplicate feed rows.
* After deploy, run the two recoveries above (owner).

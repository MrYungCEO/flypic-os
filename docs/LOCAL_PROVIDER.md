# Local provider — FlyPic Desktop as a pull-worker (cloud side)

Spec: `flypic-local-comfyui/docs/LOCAL_PROVIDER_AND_MOTION_SWAP.md` §A. This file
is the exact worker ↔ cloud contract. The desktop app (flypic-local-comfyui)
implements the worker half.

A FlyPic Desktop install registers its machine as the user's **`local`
provider**. The cloud routes jobs for local models (e.g. `motion-swap`) to it.
The worker **pulls** jobs, so nothing connects into the user's machine and NAT
is not a problem. It runs them on local ComfyUI and uploads the result.

- Local generation is free: no credits are reserved or charged, and no provider key is needed.
- A local model is `ready` **only** while one of the user's workers is online
  and advertising it. Otherwise every surface shows "open FlyPic Desktop to
  enable" (never the BYOK key prompt).
- Jobs reuse the durable provider-jobs system (`src/lib/provider-jobs`): the
  same `Job` rows, statuses, cron drain, `/api/jobs/:id` status and exactly-once
  finalize as Higgsfield and Replicate.

## Auth

Every endpoint below authenticates as **the FlyPic user**. Accepted forms:

| Credential | Header |
|---|---|
| FlyPic OAuth access token (Connect FlyPic / InfiniBot) with scope `generate` | `Authorization: Bearer fpo_…` |
| FlyPic API token (the MCP token from /mcp) | `Authorization: Bearer fp_…` |
| Clerk session cookie | (browser) |

A worker belongs to the user who registered it. Any other user gets a 404 for
that worker or its jobs.

### Pro only

FlyPic Desktop is a **Pro** feature (plan feature `localModels`; legacy
Creator/Studio and admins count as Pro). `register`, `heartbeat` and the
`jobs` long-poll return **402** for any other plan:

```json
{ "error": "Local models require FlyPic Pro. Upgrade to Pro to run FlyPic Desktop on your own GPU.",
  "code": "local_pro_required", "feature": "localModels", "plan": "starter",
  "upgradeTo": "pro", "upgradeUrl": "/app?mode=billing" }
```

A heartbeat refused this way also marks the worker `offline` (the user
downgraded). The desktop should stop polling and show "Upgrade to Pro".
`GET /status` answers 200 with `entitled: false` and the same `code` instead
of the machine list, and a cloud generation for a local model gets the same 402
before anything is queued. Installer links (`GET /api/desktop/downloads`) are
Pro-only too.

## Timing constants

| | |
|---|---|
| Heartbeat cadence (returned as `heartbeatIntervalMs`) | 15 s |
| Worker counts as online if last seen within (`onlineWindowMs`) | 45 s |
| Long-poll max hold (`waitMs` is capped) | 25 s |
| Queued job with no online worker for the model fails after | 10 min (`local_worker_offline`) |
| Claimed job whose worker has been silent this long goes back to the queue (once) | 3 min, then `local_worker_lost` |
| Max job age: local video / motion swap, local image | 90 min, 30 min (`provider_timeout`) |

**Liveness:** the cloud sees the worker as alive if any of these is recent:
a heartbeat, a long-poll (`GET /jobs`), or a progress post. Send progress at
least every ~60 s during long sampling.

## 1. Register

`POST /api/providers/local/register`

```json
{
  "machineId": "stable-per-install-uuid",
  "name": "Studio PC",
  "platform": "linux",
  "appVersion": "0.4.0",
  "comfyuiUp": true,
  "gpu": { "name": "RTX 4090", "vramGb": 24 },
  "models": [
    { "modelId": "motion-swap", "name": "Motion Swap", "type": "video" },
    { "modelId": "krea2-local", "name": "Krea 2 (Local)", "type": "image",
      "description": "…", "inputSchema": { } }
  ]
}
```

→ `200`

```json
{
  "workerId": "clx…",
  "status": "online",
  "acceptedModels": ["motion-swap", "krea2-local"],
  "rejectedModels": [{ "modelId": "flux-dev", "reason": "model id belongs to a cloud model" }],
  "heartbeatIntervalMs": 15000,
  "onlineWindowMs": 45000
}
```

- Registering again with the same `machineId` returns the **same** `workerId` and replaces the advertised list.
- `models[].modelId` must match `^[a-z0-9][a-z0-9._/-]{0,79}$` (case-insensitive). `type` must be `image` or `video`. `type` is optional only for built-in catalog ids. Up to 50 models are accepted. `inputSchema` is dropped if its JSON is over 8 KB.
- An id that already belongs to a cloud `AiModel` row on another provider is rejected, so a worker can never take over a cloud model.
- `comfyuiUp: false` → `status: "unavailable"`. The worker stays registered, but jobs are never routed to it.

## 2. Heartbeat / mark unavailable / deregister

`POST /api/providers/local/heartbeat`

```json
{ "workerId": "clx…", "comfyuiUp": true, "gpu": { }, "models": [ ] }
```

- `models` is optional; if present it re-advertises the list.
- `"status": "unavailable"` → keep registered but don't route (e.g. ComfyUI is down, or setup is installing).
- `"status": "offline"` → deregister (send on quit or sign-out).

→ `200 { "ok": true, "workerId", "status", "heartbeatIntervalMs" }`
→ `404 { "code": "worker_unknown" }` → call register again.

## 3. Pull jobs (long-poll)

`GET /api/providers/local/jobs?workerId=clx…&waitMs=25000`

The cloud holds the request for up to `waitMs` (max 25 s). Each poll also
counts as a heartbeat. Only jobs for models **this** worker advertises are
returned, oldest first. Claiming is an atomic compare-and-swap, so with several
machines each job goes to exactly one.

→ `200 { "job": null, "retryAfterMs": 0 }` → poll again right away.
(If the worker is `unavailable`, the response is `{ job: null, reason, retryAfterMs: 15000 }`.)

→ `200 { "job": { … } }`:

```json
{
  "jobId": "cmj…",
  "leaseId": "lease_9f…",
  "modelId": "motion-swap",
  "kind": "motion-transfer",
  "label": "Motion Swap",
  "input": {
    "prompt": "a knight in silver armour",
    "mode": "replace",
    "video": "https://…/uploads/drive.mp4",
    "referenceImage": "https://…/uploads/char.png",
    "steps": 6
  },
  "output": { "contentType": "video/mp4", "ext": "mp4" },
  "createdAt": "2026-10-04T12:00:00.000Z",
  "maxAgeSec": 5400
}
```

Every later call for this job must include `workerId` + `leaseId`. If the job
was re-queued, cancelled or timed out, the lease is void and the cloud answers
`409 { "code": "lease_lost", "cancel": true }`. The worker must then abort the
ComfyUI run and drop the result.

### `input` field names

Cloud generation requests are normalised to these names:

| `input` key | taken from (request body) |
|---|---|
| `video` | `video` \| `videoUrl` |
| `referenceImage` | `referenceImage` \| `startImage` \| `referenceImages[0]` \| `image` |
| `startImage`, `endImage`, `image`, `referenceImages[]` | same name |
| `prompt`, `negativePrompt`, `mode`, `aspectRatio`, `duration`, `resolution`, `width`, `height`, `frames`, `length`, `fps`, `steps`, `cfg`, `seed`, `faceStrength`, `poseStrength`, `count` | same name |
| anything in `params: { … }` | merged last (≤ 8 KB) |

Media inputs are always `https` URLs in FlyPic storage (plain `http` is allowed
only outside production). The cloud rejects inline `data:` payloads. The worker
downloads the media itself.

`motion-swap` requires `video` + `referenceImage`. Defaults (`mode: replace`,
`resolution`, `frames: 77`, `fps: 16`, …) are applied by the desktop.

## 4. Progress

`POST /api/providers/local/jobs/:jobId/progress`

```json
{ "workerId": "clx…", "leaseId": "lease_…", "progress": 0.42, "stage": "sampling", "message": "step 3/6" }
```

`progress` is a fraction from 0 to 1. Values from 0 to 100 are also accepted
and divided by 100. → `200 { "ok": true, "cancel": false }` | `409 { "cancel": true }`.

The owner sees it in `GET /api/jobs/:id` → `providerJob.progress` / `providerJob.stage`.

## 5. Upload the output

`POST /api/providers/local/jobs/:jobId/upload-url`

```json
{ "workerId": "clx…", "leaseId": "lease_…", "contentType": "video/mp4", "size": 12345678 }
```

→ `200 { "uploadUrl", "method": "PUT", "headers": { "Content-Type": "video/mp4" }, "outputUrl", "expiresInSec": 1800 }`

`PUT` the file bytes to `uploadUrl` with exactly `headers`. The URL is
presigned with the exact `size`. Allowed content types: `video/mp4`,
`video/webm`, `video/quicktime`, `image/png`, `image/jpeg`, `image/webp`,
`image/gif`. Max size is 1 GB. The key is deterministic
(`local/<userId>-<jobId>.<ext>`), so a retried upload overwrites the same object.

## 6. Complete

`POST /api/providers/local/jobs/:jobId/complete`

Success:

```json
{ "workerId": "clx…", "leaseId": "lease_…", "status": "succeeded", "outputUrl": "<outputUrl from upload-url>" }
```

→ `200 { "ok": true, "status": "succeeded", "generationId", "resultUrl" }`. The
output is saved to the user's FlyPic library (`Generation`: `model` = modelId,
`keySource: 'local'`, `creditsUsed: 0`, private unless the request set
`isPublic: true`). The job update and the library insert happen in one
transaction under the lease, so the result is saved exactly once. A retried
complete (for example after a lost response) returns `alreadyCompleted: true`
with the same `generationId`.

`outputUrl` must be the object that upload-url issued for **this** job.
Anything else gets `400 invalid_output_url`.

Failure (report the real error):

```json
{ "workerId": "clx…", "leaseId": "lease_…", "status": "failed", "error": "CUDA out of memory (WanVideoSampler)", "errorCode": "oom" }
```

→ the job fails with `errorCode: local_<errorCode>` (default `local_failed`).
The user sees "FlyPic Desktop could not finish this job: <error>".

## Status for UIs

`GET /api/providers/local/status` →
`{ online, workersOnline, models: [modelId…], workers: [{ workerId, name, status, online, comfyuiUp, gpu, lastSeenAt, models }] }`

`GET /api/byok/status` now also carries `local: { online, workersOnline, models }`.
The studio readiness hook uses it.

## Cloud generation side

| Surface | Behaviour for a local model |
|---|---|
| `POST /api/video`, `POST /api/generate` | Checked **before** any plan, BYOK or credit gate. Worker online → `202 { jobId, provider: "local", creditsUsed: 0, runsOn: "desktop" }`. No worker → `409 { code: "local_worker_required", provider: "local", hint, action: "open_flypic_desktop" }`. Missing input → `400 { code: "missing_input", missing }`. |
| `GET /api/models` | Local rows: `provider: "local"`, `ready`, `readyReason` (`worker_online` \| `no_worker_online`), `runsOn: "desktop"`, `badge: "Runs on your machine (FlyPic Desktop)"`, `hint`, `keyRequired: false`, `creditCost: 0`, `local.workersOnline`. Built-in catalog models (`motion-swap`) are always listed. Models only a worker advertises are listed while it is online. |
| MCP `list_models` | Same fields. `generate_video` / `generate_image` with a local model returns a jobId → `poll_job`. If no worker is online, the error hint says to open FlyPic Desktop. |
| Studio | `ModelReadinessBadge` shows "Runs on your machine (FlyPic Desktop)" or "Open FlyPic Desktop to enable". `requireReady` and a 409 `local_worker_required` open the **LocalDesktopModal**, not the key setup. |

### Job lifecycle (Job table, no new columns)

| status | meaning for `provider = 'local'` |
|---|---|
| `provider_pending` | queued for the user's desktop (`providerResponseRaw.requestId = "queued"`) |
| `provider_polling` | claimed by a worker. `startedAt` is the lease token, `requestId` = `leaseId`, `providerResponseRaw.local = { workerId, claims, progress, stage, … }`, and `attempts` = number of claims |
| `succeeded` / `failed` | terminal; `resultUrl` / `error` / `errorCode` |

`tickProviderJob` hands `local` jobs to `tickLocalJob` (src/lib/provider-jobs/local.ts).
This tick never calls a provider and never resolves a key. The cron
`/api/cron/queue-drain` uses it to apply the time limits above.

New table: `LocalWorker` (migration `20261004000000_add_local_workers`).

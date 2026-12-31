# Local provider protocol v1 — FlyPic Desktop worker ↔ cloud FlyPic

This is the contract between the **FlyPic Desktop pull worker**
(`src/lib/local-provider/`, this repo) and the **cloud endpoints** deployed from
`feat/local-provider-cloud` (flypic.ai v23: `src/app/api/providers/local/*`,
`src/lib/local-provider/workers.ts`, `src/lib/provider-jobs/local.ts`, documented
in that repo's `docs/LOCAL_PROVIDER.md`). **The cloud is the source of truth;
this file mirrors it.** Types live in `src/lib/local-provider/protocol.ts`.

Tests: `__tests__/mock-servers.ts` ports the cloud's register / heartbeat /
claim / lease / upload-url / complete rules; `worker-job-roundtrip.test.ts`
drives the real worker + real ComfyUI runtime (mock ComfyUI) through a full job,
`worker.test.ts` covers the failure paths, `worker-online.test.ts` the status
mapping. `npm run test:local-provider`.

## Model

- The desktop is a **pull worker**. It only makes outbound HTTPS calls to cloud
  FlyPic. Nothing listens on the user's machine, so NAT and firewalls don't matter.
- One worker per desktop install, **one job at a time**.
- Local generation is free: no credits are reserved or charged and no provider
  key is needed. The cloud provider type is **`local`**.
- Cloud jobs are normal durable provider jobs: `provider_pending` (queued) →
  `provider_polling` (claimed, leased) → `succeeded` | `failed`.

## Auth

```
Authorization: Bearer fp_live_…        # the user's FlyPic API token (the "Connect FlyPic" token from /mcp)
Content-Type: application/json         # on POST
X-FlyPic-Worker-Protocol: 1            # sent; ignored by the cloud today
```

The cloud also accepts an `fpo_…` OAuth token (scope `generate`) or a Clerk
session. Every worker and job is scoped to the token's user; another user's
worker id gets 404. The worker sends the token **only to the cloud origin**;
media and presigned upload URLs on other hosts get no token.

## Model ids

The desktop registry uses `local/<key>` (`local/motion-swap`). **On the wire
the worker uses the bare key** (`motion-swap`): the cloud's built-in catalog,
`routeLocalGeneration` and the job-claim filter all match `modelId` exactly, so
an advertised `local/motion-swap` would be a different model and no job would
ever be claimed. Jobs arrive with the bare key; the worker maps it back with
`desktopModelId()` (a `local/` prefix is tolerated).

The cloud has no `available` flag: it routes to whatever is advertised. So the
worker advertises **only models that can run now** (ComfyUI up and every node +
weight present) — `cloudAdverts()` in protocol.ts. A model that is still
installing is simply not listed, and the cloud shows "open FlyPic Desktop".

## Endpoints

Paths are relative to the cloud base URL (default `https://flypic.ai`,
override with `FLYPIC_CLOUD_URL`).

### 1. `POST /api/providers/local/register`

Sent on connect, and again whenever the cloud answers 404 (`worker_unknown`).

```jsonc
{
  "machineId": "6f1c…",              // stable per install → the cloud returns the same workerId
  "name": "studio-pc",
  "platform": "win32",
  "appVersion": "1.2.0",
  "comfyuiUp": true,                 // REQUIRED — the only field the cloud uses for status;
                                     // false/missing ⇒ stored "unavailable" ⇒ never gets jobs
  "status": "online",                // "unavailable" is stored as-is; anything else ⇒ online iff comfyuiUp
  "gpu": { "name": "NVIDIA GeForce RTX 4090", "vramTotal": 25757220864, "vramFree": 24000000000 },  // or null
  "models": [
    { "modelId": "motion-swap", "name": "Motion Swap", "type": "video",
      "description": "…", "inputSchema": { … } }          // inputSchema dropped by the cloud if > 8 KB
  ],
  // informational, ignored by the cloud:
  "protocol": 1, "comfy": { "reachable": true }, "app": { "name": "flypic-desktop", "version": "1.2.0", "platform": "win32", "arch": "x64" }
}
```

Response `200`:

```jsonc
{ "workerId": "clx…", "status": "online", "acceptedModels": ["motion-swap"],
  "rejectedModels": [], "heartbeatIntervalMs": 15000, "onlineWindowMs": 45000 }
```

The worker adopts `heartbeatIntervalMs`. A model id that belongs to a cloud
`AiModel` row is rejected (logged by the worker).

### 2. `POST /api/providers/local/heartbeat`

Every `heartbeatIntervalMs` (15 s):

```jsonc
{ "workerId": "clx…", "status": "busy", "comfyuiUp": true, "gpu": { … }, "models": [ …as register… ] }
```

`models` re-advertises the list (so a model that finishes installing becomes
routable on the next heartbeat). Response `200 { ok, workerId, status, heartbeatIntervalMs }`;
`404 { code: "worker_unknown" }` → register again.

**Deregister** = heartbeat `{ "workerId": "clx…", "status": "offline", "comfyuiUp": false }`.
There is no separate deregister route. Sent on app quit
(Electron `before-quit` → desktop `POST /api/local/provider {action:"stop"}`)
and on disconnect.

**ComfyUI down:** heartbeats carry `status: "unavailable"`, `comfyuiUp: false`,
`models: []`, and the worker stops polling for jobs until ComfyUI is back.

Liveness: the cloud treats a worker as online while a heartbeat, poll or
progress post arrived in the last 45 s.

### 3. `GET /api/providers/local/jobs?workerId=…&waitMs=25000`

Long-poll (the cloud caps `waitMs` at 25 000). Each poll counts as a heartbeat.
The cloud atomically claims the oldest queued job for a model this worker
advertises:

```jsonc
{ "job": {
    "jobId": "cmj…",
    "leaseId": "lease_9f…",          // send back on every call for this job
    "modelId": "motion-swap",
    "kind": "motion-transfer",
    "label": "Motion Swap",
    "input": {
      "prompt": "a knight in silver armour",
      "video": "https://…/drive.mp4",              // media = plain https URL strings
      "referenceImage": "https://…/char.png",
      "referenceImages": ["https://…/char.png"],   // only when the request sent an array
      "duration": 5, "seed": 7
    },
    "output": { "contentType": "video/mp4", "ext": "mp4" },
    "createdAt": "2026-10-04T12:00:00.000Z",
    "maxAgeSec": 5400
} }
```

`{ "job": null, "retryAfterMs": 0 }` → poll again. If the cloud has the worker
as unavailable it answers `{ job: null, reason, retryAfterMs: 15000 }`; the
worker waits `min(retryAfterMs, heartbeat interval)`.

**Media inputs:** string values of `video`, `referenceImage`,
`referenceImages[]`, `startImage`, `endImage`, `image` (and any `{ url }`
object). The worker downloads each URL **once** (the same URL in
`referenceImage` and `referenceImages[0]` is fetched once), enforcing https and
size caps (image 30 MB, video 400 MB, audio 80 MB), and copies it into
ComfyUI's input folder. Other fields go as-is to the model's `normalize()`.

### Lease

Every later call carries `workerId` + `leaseId`. If the job was cancelled,
re-queued (worker silent 3 min) or timed out, the lease is void and the cloud
answers `409 { code: "lease_lost", cancel: true }`. The worker then aborts the
ComfyUI run and drops the job (it does not post a result).

### 4. `POST /api/providers/local/jobs/:jobId/progress`

On stage changes, otherwise at most once a second:

```jsonc
{ "workerId": "clx…", "leaseId": "lease_…", "progress": 0.47, "stage": "Generating · step 3/6", "message": "step 3/6" }
```

`progress` 0..1, monotonic; `stage` ≤ 60 chars. → `200 { ok: true, cancel: false }`.
A **cloud cancel arrives as 409** on the next progress post; 404 also abandons the job.

### 5. `POST /api/providers/local/jobs/:jobId/upload-url`

```jsonc
{ "workerId": "clx…", "leaseId": "lease_…", "contentType": "video/mp4", "size": 18234567 }
```

→ `200 { "uploadUrl", "method": "PUT", "headers": { "Content-Type": "video/mp4" }, "outputUrl", "expiresInSec": 1800 }`

The worker `PUT`s the bytes to `uploadUrl` with exactly `headers` (presigned
for the exact `size`; max 1 GB; content types `video/mp4|webm|quicktime`,
`image/png|jpeg|webp|gif`). Key is deterministic (`local/<userId>-<jobId>.<ext>`).
400 (bad type/size) or 503 (storage off) → the job fails with `upload_failed`.

### 6. `POST /api/providers/local/jobs/:jobId/complete`

Success — `outputUrl` must be the one upload-url returned for this job:

```jsonc
{ "workerId": "clx…", "leaseId": "lease_…", "status": "succeeded", "outputUrl": "https://…/local/<userId>-<jobId>.mp4" }
```

→ `200 { ok: true, status: "succeeded", generationId, resultUrl }`. The cloud
saves a `Generation` (`keySource: 'local'`, `creditsUsed: 0`) and finishes the
job in one transaction; a retried complete returns `alreadyCompleted: true`.

Failure — `error` is the real message (e.g. ComfyUI's exception):

```jsonc
{ "workerId": "clx…", "leaseId": "lease_…", "status": "failed",
  "error": "MiniMaxH3ReferenceToVideo: CUDA out of memory", "errorCode": "generation_failed" }
```

The cloud stores `errorCode: local_<errorCode>` and shows "FlyPic Desktop
could not finish this job: <error>".

| `errorCode` | meaning |
|---|---|
| `unsupported_model` | this desktop build can't load the model |
| `invalid_input` | validation failed (message lists the problems) |
| `input_download_failed` | a media URL couldn't be fetched / not https / too large |
| `model_not_installed` | ComfyUI lost nodes/weights since the last advert; automatic setup started |
| `comfy_unavailable` | ComfyUI went down |
| `generation_failed` | ComfyUI reported an error |
| `upload_failed` | upload-url refused, or the PUT failed |
| `worker_shutdown` | the app was closed mid-job |
| `cancelled` | cancelled on the desktop itself |

A cloud-side cancel is **not** completed (the lease is already void).

## Error handling on the worker side

| cloud answer | worker does |
|---|---|
| network error, 429, 5xx | exponential backoff from 1 s to 60 s, then retry |
| 401 / 403 | stops and shows "reconnect FlyPic Desktop" (no retry storm) |
| 404 on heartbeat or poll | registers again (same `machineId` → same `workerId`) |
| 409 / 404 on progress | aborts the render and drops the job |
| 409 on complete | logs and drops the result (job already re-queued/cancelled) |

## Motion Swap inputs

Model key `motion-swap`, desktop id `local/motion-swap`, type `video`, provider `local`.
MiniMax H3 Character Replacement (open weights, runs in the user's ComfyUI): the
performer in the driving clip is replaced by the reference character; motion,
camera timing, scene and the clip's audio are kept.

| field | type | default | notes |
|---|---|---|---|
| `video` | media URL (required) | — | driving clip; trimmed to `durationSeconds` from its start |
| `referenceImages` | media URL[] (required, 1–3) | — | the character to swap in; the cloud's single `referenceImage` is accepted as an alias |
| `prompt` | string | built-in | extra direction; FlyPic adds the replacement instruction with `<Picture i>` / `<Video 1>` tags. A prompt that already uses the tags is sent as is |
| `subject` | string ≤ 60 chars | `person` | what SAM3 finds and replaces in the clip |
| `resolution` | `480p` \| `576p` \| `720p` | `720p` | ResolutionSelector megapixels 0.4 / 0.5 / 0.9; sizes are multiples of 32 |
| `aspectRatio` | `auto` \| `1:1` `2:3` `3:2` `3:4` `4:3` `9:16` `16:9` `21:9` | `auto` | `auto` = nearest to the probed clip, else 16:9 |
| `durationSeconds` (alias `duration`) | 2–15 | 5 | capped by the clip length; frames = seconds × 24 snapped up to 17k+5 |
| `steps` / `sampler` / `scheduler` | 1–50 / enum / enum | 20 / `res_multistep` / `simple` | |
| `seed` | int | -1 (random) | |
| `keepAudio` | bool | true | feed the clip's soundtrack to H3 and mux it into the result (ignored for silent clips) |

## Desktop-side endpoints (loopback only)

`/api/local/provider`, guarded like the setup routes:

- `GET` returns the status.
- `POST {action:"connect", token, baseUrl?}` saves the token and starts the worker.
- `POST {action:"start"}` starts the worker.
- `POST {action:"stop"}` deregisters and keeps the token.
- `DELETE` deregisters and forgets the token.

The worker also auto-starts on server boot (`instrumentation.ts`) once a token
is saved. You can supply the token through `FLYPIC_CLOUD_TOKEN` in `<userData>/flypic.env`,
and turn the worker off with `FLYPIC_LOCAL_PROVIDER=off`.

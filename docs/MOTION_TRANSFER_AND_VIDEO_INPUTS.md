# Motion Transfer and video inputs

FlyPic runs every model on the user's own provider key (pure BYOK). This page
covers the two motion-transfer models and the models that accept a video input.

## Motion Transfer page

`src/components/MotionTransferPage.tsx` → `POST /api/motion-transfer`
(form field `model`).

| `model` | Provider / key | Inputs | Limits | Flow |
| --- | --- | --- | --- | --- |
| `kling-v2.6-motion-control` (default) | Replicate `kwaivgi/kling-v2.6-motion-control` | 1 character image (`image`), motion video (`video`) | MP4/MOV, 3–30s, ≤100 MB; 1080p → Kling `pro` | POST returns `predictionId`, the page polls `GET ?predictionId=` |
| `higgsfield-genjutsu` | Higgsfield `/higgsfield/genjutsu/motion-transfer/v1.0` | 1–8 character images (`image_urls`), source video (`video_url`), optional prompt | Source 4–30s (longer is trimmed to 30s by Higgsfield), 480p/720p/1080p, ≤100 MB upload | Runs to completion inside the POST through `runHiggsfield` (as `/api/video` does) |

For both models the page uploads files straight to public storage
(`/api/upload/token`, Tigris public URL), then sends the URLs. Each model shows
its own readiness badge (Replicate key / Higgsfield key) and its own limits.
"Use from feed" picks images or videos from the user's generations.

Genjutsu path (server): input validation → Higgsfield plan feature gate →
BYOK Higgsfield key (else 428 `provider_setup_required`) → source video
type/size (HEAD) and length (client metadata) → `runHiggsfield`: the source
**video and images** are HEAD-checked before the paid submit, a generic
`failed` is resubmitted once, and failures return the user-facing
`HiggsfieldJobError` message with the `requestId` (HTTP 502). The output is
re-hosted to storage and saved as a `video` Generation, so it shows in the feed.

### Genjutsu contract

Source: https://docs.higgsfield.ai/docs/models/genjutsu/motion-transfer.md
(fetched 2026-10-03).

```
POST https://api.higgsfield.ai/higgsfield/genjutsu/motion-transfer/v1.0
Authorization: Key <key_id>:<key_secret>
{ "video_url": "<public uri>",          // required, source ≥4s, trimmed to 30s
  "image_urls": ["<public uri>", ...],  // required, 1–8, ordered
  "prompt": "",                          // optional, ≤10000 chars
  "resolution": "720p" }                 // optional, 480p | 720p | 1080p
additionalProperties: false
→ { request_id, status: "queued", status_url, cancel_url }
→ completed: { status: "completed", video: { url } }   // length follows the source
```

Price (Higgsfield): $0.318 per input second at 480p, $0.681 at 720p, rounded up
to whole seconds.

**Not yet confirmed live.** No Higgsfield key was available when this was
built, so the contract is the documented one. It is isolated in
`genjutsuMotionTransferInput` (`src/lib/higgsfield-catalog.ts`). To confirm:
`HIGGSFIELD_API_KEY=<id>:<secret> GENJUTSU_VIDEO_URL=<public 4–30s mp4> GENJUTSU_IMAGE_URL=<public image> npx tsx scripts/higgsfield-genjutsu-smoke.mts`
(billed). The docs mention an `Idempotency-Key` header; FlyPic does not send
one yet, the same as the other Higgsfield endpoints.

## Video inputs

The capability lives in `src/lib/video-input.ts` (`VideoInputCapability`:
mode `optional | required`, body field, string/array shape, min/max seconds,
max MB, formats, evidence URL). `videoInputFor(model)` returns it, or null for
a model that takes no video.

- **UI**: in the generate studio (`UnifiedStudio`, video mode) a **Video**
  button (`VideoInputButton`: upload or "From feed") appears only when the
  selected model has a capability. Type, size and length are checked before
  the upload. Models whose length comes from the source video hide the
  duration buttons.
- **API**: `/api/video` and the MCP `generate_video` tool take `videoUrl`. A
  video sent to a model without the capability is rejected (400 / tool error),
  never silently dropped; a required video must be present and public https.
  The URL goes into the model's own field.
- **MCP**: `generate_video` gains `videoUrl`; the new `motion_transfer` tool
  runs Genjutsu (`videoUrl`, `characterImages[1–8]`, `prompt`, `resolution`);
  `list_models` shows `videoInput` for capable models.

### Video-capable models and evidence

Higgsfield (doc pages `https://docs.higgsfield.ai/docs/models/<page>.md`,
checked against the live doc schemas by
`npx tsx scripts/higgsfield-video-spec-check.mts`):

| Endpoint | Video field | Mode | Limits (documented) |
| --- | --- | --- | --- |
| `/higgsfield/genjutsu/motion-transfer/v1.0` | `video_url` | required | 4–30s, + 1–8 images |
| `/higgsfield/genjutsu/object-swap/v1.0` | `video_url` | required | 4–30s, ≥409,600 px/frame, + 1–8 images |
| `/kling-video/motion-control/std`, `/pro` (Kling 2.6) | `video_url` | required | 3–30s, ≤100 MB, + `image_url` |
| `/kling-video/v3/motion-control/std`, `/pro` | `video_url` | required | 3–30s, ≤100 MB, + `image_url` |
| `/kling-video/o3/video-edit` | `video_urls[1]` | required | 3–15.5s, ≤200 MB |
| `/kling-video/omni/video-edit` | `video_urls[1]` | required | 3–10s, ≤200 MB |
| `/kling-video/o3/video-reference`, `/omni/video-reference` | `video_urls[1]` | required | output 3–10s |
| `/bytedance/seedance-2.5/video-edit` | `video_url` | required | ≤30s budget |
| `/bytedance/seedance-2.5/video-extend` | `video_url` | required | ≤30s budget, output 4–30s |
| `/bytedance/seedance-2.5/reference-to-video` | `video_urls` | optional | ≤10 videos / 30s |
| `/bytedance/seedance-2.0/reference-to-video` | `video_urls` | optional | ≤3 videos, 15s each |
| `/wan/v2.6/reference-to-video` | `video_urls` | required | 1–3 videos, output 5 or 10s |
| `/wan/v2.7/reference-to-video` | `video_urls` | optional | ≤5 refs total |
| `/alibaba/wan-3.0/reference-to-video`, `/alibaba/wan-3.0-prime/...` | `video_urls` | optional | clips 1–30s, total ≤30s |
| `/minimax/h3/reference-to-video` | `video_urls` | optional | ≤3 videos, 15s budget |
| `/higgsfield/cinema-studio/4.0` | `video_urls` | optional | ≤10 videos, 30s budget |

Not wired: `/higgsfield/genjutsu/restyle/v1.0` takes `video_url` but also
requires a `preset_id` from its presets endpoint, and there is no preset UI yet.
Apart from Genjutsu motion transfer, these appear only when the user's
Higgsfield key lists them (`GET /models`). A discovered path id picks up its
contract automatically.

Replicate (each model's `https://replicate.com/<model>/api/schema`):

| Model | Field | Mode | Limits |
| --- | --- | --- | --- |
| `kwaivgi/kling-v2.6-motion-control` | `video` | required | MP4/MOV, ≤100 MB, 3–30s (+ `image`) |
| `bytedance/seedance-2.0`, `bytedance/seedance-2.0-fast` | `reference_videos[]` | optional | ≤3 videos, total ≤15s |
| `xai/grok-imagine-video` | `video` | optional | ≤8.7s, MP4/MOV/WebM (edit mode) |

No other video model in the Replicate list (`src/lib/replicate.ts`) or the
seeds takes a video input.

### Limits enforced by FlyPic

- Client: format, size (≤ model limit, capped at the 100 MB upload limit) and
  length from `<video>` metadata, before the upload.
- Server: public https URL; on `/api/motion-transfer`, type and size from a
  HEAD of the uploaded object. Length is checked against the length the client
  reports (`videoDurationSec`). The server does not probe the media itself, so
  the provider stays the final check for length.

## Tests

```
npm run test:byok                                   # incl. higgsfield-video-input.test.ts
npx tsx scripts/higgsfield-video-spec-check.mts     # bodies vs live doc schemas (no key)
```

## Motion-swap model list (studio Motion mode + Motion Transfer page)

`src/lib/motion-models.ts` → `MOTION_MODELS` is the single list behind the studio's
Motion mode picker, the Motion Transfer page and the `model` field of
`POST /api/motion-transfer` (unknown keys → 400). Entries are derived from
`REPLICATE_VIDEO_INPUTS` and `HIGGSFIELD_VIDEO_ENDPOINTS` (limits, bodies, doc URLs):

| key | provider | kind |
|---|---|---|
| `kling-v2.6-motion-control` (default) | Replicate | motion control |
| `higgsfield-genjutsu` | Higgsfield | motion control |
| `higgsfield-kling-3-mc-pro` / `-std` | Higgsfield | motion control |
| `higgsfield-kling-2.6-mc-pro` / `-std` | Higgsfield | motion control |
| `higgsfield-wan-3.0-prime-r2v`, `higgsfield-wan-3.0-r2v`, `higgsfield-wan-2.7-r2v` | Higgsfield | reference-guided (prompt required; default prompt if empty; duration = source length clamped) |

Excluded: Wan 2.6 reference-to-video (no image field), Kling O3/Omni video-reference/edit,
Seedance 2.x reference/edit/extend, MiniMax H3 reference, Cinema Studio 4.0, Genjutsu object swap —
their contracts don't pair a character image with a driving video.
Higgsfield entries need the Pro `higgsfield` plan feature (402 `feature_locked`) and the user's
Higgsfield key (428); Replicate needs only the Replicate key. The studio persists the pick as
`motionModelKey` in its saved settings.

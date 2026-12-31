# Video trim

Free, server-side cuts. No AI provider, no BYOK key, no credits.

## How it runs
- `POST /api/video/trim` `{ sourceUrl | libraryId, startSec, endSec, precise? }` returns
  `{ item: { id, url, durationSec, startSec, endSec, mode, sourceDurationSec, sourceId, prompt, createdAt } }`.
  Auth works with a Clerk session or a FlyPic OAuth bearer token with the `library:write` scope.
- MCP tool `trim_video` (src/lib/mcp/server.ts) has the same inputs and calls the same service.
- `src/lib/video-trim.ts` is the pure core (validation, ffmpeg argv, duration parsing,
  source trust and the `referenceFitSec` helper). `src/lib/video-trim-service.ts` handles
  download, probe, cut, store and the library row.
- Steps:
  1. A fast stream copy (`-ss` before `-i`, `-t len`, `-c copy`).
  2. If that fails, or keyframe snapping moves the length by more than 0.25s, the clip is
     re-encoded frame-accurately as H.264/AAC (yuv420p). `precise:true` always re-encodes.
  3. The output is a +faststart MP4 stored at `uploads/<userId>/trims/…`.
  4. A private `Generation` row is added (`type: video`, `model: video-trim`, `creditsUsed: 0`).
     It inherits the source's project.
- Allowed sources: the user's own library rows, matched by id or URL, plus our own storage
  (S3_PUBLIC_BASE_URL / S3 endpoint / Tigris / legacy Vercel Blob). Private/LAN hosts are
  always refused. Sources are capped at 200 MB.

## ffmpeg
Uses `FFMPEG_PATH` if set, otherwise `ffmpeg` on PATH. The Dockerfile runtime stage installs
Debian's `ffmpeg` (`apt-get install --no-install-recommends ffmpeg`). Without it the route
answers `503 ffmpeg_unavailable`.

## UI
`src/components/video-trim/VideoTrimmerModal.tsx` provides a preview, Start/End handles
(drag, or arrow keys; Shift moves 1s), the new length and a fit/too-long note.

It opens from:
- the Dashboard gallery hover action on a video,
- the History viewer's "Trim" button (videos only),
- the studio reference-video picker (`VideoInputButton`): "Trim this clip to Ns" when a clip
  is too long,
- the Motion page ("Trim video" / "Trim this clip to Ns").

The trimmed clip is selected automatically as the reference.

Duration fit is `referenceFitSec(cap, outputSec)`, which takes the smaller of:
- `maxDurationSec`
- `combinedMaxSec − output` (Wan 3.0: 30s for reference plus output)

Tests: `npm run test:video-trim` (fake ffmpeg/storage/db; no real encode).

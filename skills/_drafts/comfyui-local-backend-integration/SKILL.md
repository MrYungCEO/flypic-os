---
name: comfyui-local-backend-integration
description: Connect a local ComfyUI server to a Next.js app as a generation backend (graph builder, job manager, SSE progress, uploads, storage), make it survive known failures, and verify every mode by using the real UI against live ComfyUI.
---
# ComfyUI Local Backend Integration

## When to use
- You're adding local-GPU generation (ComfyUI at `http://127.0.0.1:8188` or similar) to a web app that already has a cloud generation UI, and it should appear there as a "(Local)" model.
- You're adding more modes or models (for example t2v, i2v, reference, first/last frame, lip-sync, camera) to an existing ComfyUI integration.
- Local jobs are misbehaving: duplicates on the GPU, the ComfyUI queue stuck, uploads failing above about 10 MB, progress that never ends, or stretched output.
- You're picking up a half-finished ComfyUI integration after a crash or restart.

## How to apply
1. **Resume, don't restart.** Run `git log --stat` on the branch and read `docs/LOCAL_MODELS.md` (or the equivalent) first. Then query the live backend: `GET $COMFYUI_URL/object_info` for installed nodes, the loader nodes' option lists for weights, and `/system_stats` for the GPU. Build only against nodes and weights that actually exist.
2. **Layer the code so routes don't depend on the model:**
   - `<model>/spec.ts`: a client-safe request type, defaults, validation and per-mode rules.
   - `<model>/graph.ts`: a pure `request → ComfyUI API-format graph` function, unit-testable with no network.
   - `registry.ts`: a `LocalModelDefinition` listing required nodes and weights. A status route (`/api/local/status?fresh=1`) reports reachability and anything missing, and the model shows in the picker only when that check passes. Production can't reach ComfyUI, so the model stays hidden there automatically.
   - Generic routes: upload, chunked upload, `POST /api/generate/local` returning `202 {jobId}`, a snapshot GET, SSE `/events`, cancel via DELETE, and a media route with Range support for disk storage.
   - Storage: Blob when a token exists, otherwise disk. `COMFYUI_URL` comes only from server env, never from a request.
3. **Build the job manager** as a `globalThis` singleton so it survives HMR. Restart the dev server after editing it. It submits to `/prompt` with a `client_id`, follows ComfyUI's websocket or `/history` for progress, then downloads the output and stores it.
4. **Add these protections from the start.** Each one was a real failure:
   - **Idempotent submits.** Chromium resends a POST after `ERR_NETWORK_CHANGED` if no response bytes arrived, which queues a second full GPU render. Send a `clientRequestId` with each click. The server maps it to the existing job, and that has to hold for concurrent duplicates too.
   - **Chunked uploads.** Next's proxy cuts off request bodies over 10 MB, which shows up as "Failed to parse body as FormData". Send files over 8 MB as raw chunks with `x-upload-id`, `x-chunk-offset` and `x-upload-total` headers, and check offsets so a resent chunk does nothing. Send frame data URLs as files, not base64 JSON.
   - **Silent videos.** `VHS_LoadVideo` evaluates its lazy audio output even when nothing is connected to it. On a file with no audio stream, the ffmpeg error kills ComfyUI's prompt worker thread. HTTP keeps answering but the queue never runs again. On upload, ffprobe each video. If it has no audio track, remux it with a silent AAC track and copy the video stream. Keep `hasAudio=false` in metadata.
   - **Lost and stalled jobs.** If a prompt is missing from both `/queue` and `/history` for a few seconds, ComfyUI probably restarted, so fail the job with "ComfyUI lost this job". If a running job gets no events for 10 minutes, interrupt it and fail it as stalled.
   - **Aspect ratio.** Image-to-video nodes stretch the first frame onto the canvas. When a start frame is given, snap the aspect ratio to the nearest supported ratio of that image. Constrain portrait outputs in the player so they don't overflow.
   - **Frame counts.** Snap durations to the model's frame grid (for MiniMax H3, `17k+5` frames).
5. **Leave billing alone.** Local runs write a history row with `creditsUsed: 0`, private by default. Signed-out callers still get their video, stored under an `anon/` prefix with no DB row. Record the user's credit balance before and after the runs to prove nothing was charged.
6. **Add stable hooks for headless testing.** Put `data-*` attributes on hidden file inputs and mode controls so puppeteer can drive them.
7. **Verify with the real UI, for every mode.** Sign in with a Clerk sign-in token in headless system Chrome. For each mode: set the inputs in the panel, click Create, confirm the graph was queued on ComfyUI, watch SSE progress in the overlay, confirm the mp4 shows in the player, and confirm the history row. Use Draft quality to save GPU time. Check each output for content, not just existence:
   - For image-to-video, frame 0 should match the start image.
   - For keyframe modes, sample a strip of frames and check they follow the intended sequence.
   - For lip-sync, run the output audio through Whisper and confirm it gives back the input speech.
   - For reference modes, check that each referenced image shows up in the output.
   Keep screenshots, logs, mp4s and frame strips in an evidence folder, and add a STATUS table with generation IDs to the docs.
8. **Report honestly.** List the mode combinations you didn't render and the quality tiers you didn't run. Report `tsc --noEmit` separately if the build uses `ignoreBuildErrors`. Compare lint errors against the pre-branch baseline, not just "clean".

## Rules
- Never accept the ComfyUI URL, node class names or file paths from client input. Use server env and the registry only.
- Never let a local run go through the credit or billing path.
- Never send large media as base64 JSON or single multipart bodies through Next routes. Over 8 MB, use chunked upload.
- Never pass a track-less video to `VHS_LoadVideo`. Remux it with silent audio first.
- Never assume a job will reach a terminal state on its own. Always keep lost-prompt and stall detection.
- Never run `prisma generate` in a worktree whose `node_modules` is shared with a checkout that has a different schema.
- Always make the generate POST idempotent with a per-click client request ID.
- Always keep `graph.ts` pure and test it separately from the network path.
- Always verify each mode by driving the real UI against live ComfyUI and checking the content of the output, then record the evidence and the untested gaps in the docs.
# FlyPic Desktop: local ComfyUI as a cloud provider + Motion Swap (Wan 2.2 Animate)

Two linked features so FlyPic Desktop users can generate on their OWN machine's
local models through their cloud FlyPic account, and a new **Motion Swap** model
(Wan 2.2 Animate character/motion transfer) that runs on local ComfyUI with
automatic ComfyUI setup.

Source video the Motion Swap workflow is based on:
https://www.youtube.com/watch?v=Ff-_9m32Qq0  (Wan 2.2 Animate character swap in ComfyUI).
If the video actually uses a different model variant, keep the structure and swap
the model/node ids — leave `// VERIFY:` on anything not confirmed.

## A. Local ComfyUI as a cloud provider (pull-worker bridge)
Goal: the FlyPic **desktop** app registers the machine as a `local` provider on
the user's cloud FlyPic account. The cloud routes jobs for local-only models
(e.g. Motion Swap) to the connected desktop, which runs them on local ComfyUI and
uploads the result. Pull-worker (NAT-friendly; no inbound to the user's machine).

**Desktop side (this repo, flypic-local-comfyui):**
- Reuse the existing cloud connection (the InfiniBot/FlyPic OAuth/token the desktop
  already has, or Connect FlyPic) to authenticate to cloud FlyPic.
- On connect: POST the machine's available LOCAL models (from the local-models
  catalog, incl. Motion Swap) to a cloud endpoint `/api/providers/local/register`
  → returns a workerId. Heartbeat every ~15s with status (online, GPU, ComfyUI up).
- Worker loop: long-poll `/api/providers/local/jobs?workerId=…` (or SSE/websocket)
  for jobs assigned to this worker. For each job: map params → the local ComfyUI
  workflow, submit to ComfyUI (reuse src/lib/local-models runner), stream progress
  back (`/api/providers/local/jobs/:id/progress`), on finish upload the output to
  FlyPic storage and POST the result (`/api/providers/local/jobs/:id/complete`).
  Report failures with the real error.
- Offline/no-ComfyUI → deregister / mark unavailable so the cloud won't route there
  and the model shows "needs your desktop app running".

**Cloud side (flypic release repo, release/flypic-2026-10-03):**
- A `local` provider type. Models whose provider is `local` are only `ready` when
  the user has an online local worker advertising that model.
- The register/jobs/progress/complete endpoints above (auth = the FlyPic user;
  scope a worker to its user). A job for a local model is queued to that user's
  online worker (durable provider-jobs system already exists — reuse it).
- In the studio + MCP `list_models`, local models show with a "runs on your
  machine (FlyPic Desktop)" badge and, when no worker is online, a clear
  "open FlyPic Desktop to enable" hint instead of a provider-key prompt.
- Keep it BYOK-consistent: local generation costs the user nothing (their GPU);
  no credits, no provider key.

Document the exact worker↔cloud JSON protocol in docs/ as you build it.

## B. Motion Swap model (Wan 2.2 Animate) — local ComfyUI
Add a local model `motion-swap` (display "Motion Swap") , type video, provider
`local`.

**Inputs (map these to the ComfyUI workflow):**
- `video` (required) — the DRIVING/source video (motion + pose the output follows).
- `referenceImage` (required) — the character/subject to swap IN.
- `prompt` (optional) — style/appearance/scene text.
- `mode` — `replace` (swap the character in the footage, keep background — Wan
  Animate "replacement/mix") or `animate` (put the reference character into motion
  from the driving video). Default `replace`.
- params with sane defaults + `// VERIFY:` against the video: `resolution`
  (e.g. 640 or 720p), `length`/`frames` (e.g. 77), `fps` (16), `steps`, `cfg`,
  `seed`, optional `faceStrength`/`poseStrength`.

**ComfyUI workflow:** ship the Wan 2.2 Animate character-swap workflow in ComfyUI
**API format** (prompt graph) as a template file (e.g.
src/lib/local-models/workflows/motion-swap.wan22-animate.json), with the input
nodes (LoadVideo for driving clip, LoadImage for reference, the WanAnimate/
WanVideo sampler, pose/face/background detectors) parameterized by the inputs
above. Base it on the official Comfy template / Kijai WanVideoWrapper graph; mark
node ids that need confirming with `// VERIFY:`.

**Auto ComfyUI setup (reuse feat/desktop-production installer):** add the Motion
Swap requirements to the requirements manifest so the desktop installer auto-pulls
them when ComfyUI is detected:
- model: Wan2.2-Animate-14B (diffusion) + its VAE + text encoder (umt5) — into the
  right ComfyUI model subdirs. `// VERIFY:` exact filenames/URLs from the
  Comfy-Org / Kijai repos.
- custom nodes: the Wan Animate / WanVideoWrapper nodes + pose (DWPose) + SAM2 /
  background nodes the workflow needs, with pip deps.
- After install, refresh /object_info and verify the required nodes loaded.
Once ComfyUI is installed, setup + control is automatic (the existing detector +
installer + setup wizard handles download/install/verify — extend them, don't
rebuild).

## Verify
- Desktop + cloud each: `npx next build` / the desktop build green; unit tests for
  the worker protocol (mock cloud + mock ComfyUI), the Motion Swap param→workflow
  mapping, and the manifest entries. NEVER run a real multi-GB model download or a
  live generation in tests — mock them.
- Report every `// VERIFY:` (model URLs/filenames, ComfyUI node ids, workflow graph
  specifics) that needs confirming against the actual video/workflow + a real
  ComfyUI, plus what the owner must do to finish (e.g. first real ComfyUI run).

## CORRECTION (authoritative): Motion Swap = MiniMax H3 Character Replacement (LOCAL, open-weights)
The video is SOTAI's "MiniMax H3 Character Replacement: The Fastest ComfyUI Workflow"
(https://www.youtube.com/watch?v=Ff-_9m32Qq0). MiniMax H3 is **open-weights** and runs
**locally in ComfyUI** — NOT cloud, NOT Wan. DISCARD the Wan 2.2 Animate motion-swap the
desktop agent built (motion-swap.wan22-animate.json, motion-swap/graph.ts|spec.ts|definition.ts,
and the Wan entries in requirements.ts). Replace with the H3 Character Replacement workflow.

Exact workflow (from RunComfy sam3-ref2va + SOTAI):
- MODELS (H3 already installed on the user's machine — DETECT & reuse, do NOT re-download if present;
  only pull what's missing):
  - MiniMax H3 Ref2VA diffusion (Comfy-Org MiniMax-H3 bundle) via UNETLoader
  - Video VAE + Audio VAE via VAELoader
  - Qwen3-VL 32B text encoder via CLIPLoader
  - SAM 3.1 Multiplex segmentation (Comfy-Org HF)
- CUSTOM NODES: LoadVideo, VideoSlice, GetVideoComponents, SAM3_Detect, CLIPTextEncode,
  MiniMaxH3ReferenceToVideo (core), ImageCompositeMasked, ResolutionSelector,
  RandomNoise/BasicScheduler/KSamplerSelect/BasicGuider/SamplerCustomAdvanced,
  CreateVideo/SaveVideo, DapaoH3VideoPromptNode (prompt).
- INPUTS: source/driving video (LoadVideo); 1–3 reference character images (→ MiniMaxH3ReferenceToVideo);
  SAM3 mask auto-detected from a subject text (default "person"); prompt (DapaoH3VideoPromptNode);
  optional reference audio (from source clip).
- PARAMS: resolution (ResolutionSelector), duration seconds → frames (Float+ComfyMathExpression),
  seed, sampler/scheduler/steps.
- FLOW: source video → VideoSlice → GetVideoComponents → SAM3_Detect("person") → mask →
  (reference image + masked motion frames + audio) → MiniMaxH3ReferenceToVideo → SamplerCustomAdvanced →
  VAEDecode → CreateVideo (merge original audio) → SaveVideo. Replaces ONLY the performer; keeps
  original motion, camera timing, scene/background.
- Ship this as the ComfyUI API-format workflow template (motion-swap.minimax-h3.json) parameterized by
  the inputs above. `// VERIFY:` exact node ids/model filenames against a real install + SOTAI's GH repo.
Requirements manifest: mark the H3 diffusion/VAE/Qwen3-VL as "detect, reuse if present" (already installed);
only SAM 3.1 + the custom nodes are auto-pulled if missing. KEEP the local-provider worker as-is.

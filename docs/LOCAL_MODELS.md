# Local models (ComfyUI backend)

Flypic can run generation on a ComfyUI server next to the Next.js process
instead of a cloud provider. Local runs use the same studio UI, show live
progress, land in the user's generation history, and **never touch credits
or billing**.

The first local model is **MiniMax H3 (Local)** — joint video + audio. Three
local **image** models run the same way: **Krea 2 Turbo**, **FLUX.2 Klein 9B**
and **SDXL 1.0** (see [Local image models](#local-image-models)).

## Setup

1. Run ComfyUI with the MiniMax H3 nodes (`comfy_extras/nodes_minimax_h3.py`),
   VideoHelperSuite, and these weights:

   | Loader | File |
   |---|---|
   | `UNETLoader` | `minimax_h3_ref2va_pruned_int8_convrot.safetensors` |
   | `LoraLoaderModelOnly` | `minimax_h3_fl2v_turbo_8step_v1.0_comfyui_bf16.safetensors` |
   | `CLIPLoader` (type `minimax`) | `qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors` |
   | `VAELoader` | `minimax_h3_video_vae_fp16.safetensors`, `minimax_h3_audio_vae_fp32.safetensors` |

2. Optional env (all server-side):

   | Var | Default | |
   |---|---|---|
   | `COMFYUI_URL` | `http://127.0.0.1:8188` | ComfyUI base URL (never taken from requests) |
   | `FLYPIC_LOCAL_MODELS` | on | `off` hides local models and disables the local routes |
   | `FLYPIC_LOCAL_STORAGE` | `auto` | `auto` = Vercel Blob when `BLOB_READ_WRITE_TOKEN` is set, else disk; or force `blob` / `disk` |
   | `FLYPIC_LOCAL_OUTPUT_DIR` | `<cwd>/.local-generations` | Disk storage root (served by `/api/local/media/:name`) |

3. `GET /api/local/status?fresh=1` reports reachability, GPU/queue, and any
   missing nodes or weights. The model shows up in the video model picker only
   when that check passes, so production deployments that can't reach a
   ComfyUI never list it.

## Using MiniMax H3 in the studio

Pick **MiniMax H3 (Local)** in the video model selector. The regular quick bar
keeps working — **Start / End frame**, **duration** (1–15 s → 17k+5 frame grid)
and **aspect** — and a Local bar adds:

| Mode | Graph | Inputs |
|---|---|---|
| Text | `MiniMaxH3ReferenceToVideo`, no refs | prompt |
| Image | `MiniMaxH3ImageToVideo` `first_frame` | Start frame |
| Frames | `MiniMaxH3ImageToVideo` `first_frame`/`last_frame` + `MiniMaxH3AddGuide` chain | Start and/or End frame, up to 6 keyframes at any time |
| Reference | `MiniMaxH3ReferenceToVideo` | ≤9 images, ≤3 videos (optional soundtrack), ≤3 audio — tag them in the prompt as `<Picture n>`, `<Video n>`, `<Audio n>` (tap a tile's tag to insert it) |
| Lip-sync | `MiniMaxH3ReferenceToVideo` + `MiniMaxH3AddGuide` | audio track (**Sync to track** anchors it as the soundtrack; **Voice reference** feeds it as `<Audio 1>`), optional portrait (Start frame) at frame 0, ≤9 character images |
| Camera | `MiniMaxH3ReferenceToVideo` `ref_video` | a video whose camera move is followed (`The camera movement follows <Video 1>.` is appended), ≤9 images |

### Quality settings

The Local bar has three presets, **Draft / Balanced / Full**, and a
**Quality** button that opens the full settings panel
(`src/components/local/MiniMaxH3QualityPanel.tsx`). A preset fills in every
quality setting. Editing any of them turns the button into **Custom**, and
**Reset to <preset>** restores the preset's values. Each field has a
plain-language label, a one-line helper, and the ComfyUI input name in muted
mono text for power users.

| Label | ComfyUI input | Range / options | Draft | Balanced | Full |
|---|---|---|---|---|---|
| Detail passes | `steps` · `BasicScheduler` | 1–40 | 8 | 8 | 10 |
| Speed boost (turbo) strength | `strength_model` · `LoraLoaderModelOnly` (fl2v turbo 8-step) | 0–1.5 | 0.75 | 0.75 | 0.75 |
| Rendering method | `sampler_name` · `KSamplerSelect` | picks: Standard `res_multistep`, Steady `euler`, Textured `er_sde`, Crisp `dpmpp_2m`, Fast-settling `uni_pc`; plus an "All rendering methods" list | `res_multistep` | `res_multistep` | `res_multistep` |
| Noise pattern | `scheduler` · `BasicScheduler` | picks: Even `simple`, Smooth `beta`, Layout-first `linear_quadratic`, Classic `normal`; plus all 9 | `simple` | `simple` | `simple` |
| Motion vs. detail balance | `shift_video` · `MiniMaxH3SigmaShift` | 1–30 | 12 | 12 | 12 |
| Sound balance | `shift_audio` · `MiniMaxH3SigmaShift` | 1–30 | 6 | 6 | 6 |
| Video size | `width`/`height` · `MiniMaxH3*ToVideo` | Small ≈512², Medium ≈960×544, Large 1344×768 (all follow the aspect buttons), or Exact W×H (multiples of 32, 256–1920) | Small | Medium | Large |
| Reference image detail | `ref_image_size` · `MiniMaxH3ReferenceToVideo` | Fast `match` / Max identity `max` | match | match | max |
| Low-memory decoding | `VAEDecodeTiled` (512 px, 64 frames) instead of `VAEDecode` | on / off | off | off | on |
| Video file quality | `crf` · `VHS_VideoCombine` h264 (yuv420p) | Smaller 24, Standard 19, High 16, Near-lossless 12 | 19 | 19 | 16 |

Presets never change the creator's own choices:

| Label | ComfyUI input | Options |
|---|---|---|
| Variation # | `noise_seed` · `RandomNoise` | New each time (random) or Locked to a number; dice rolls and locks a new one; **Reuse last** locks the previous render's seed (the studio records each job's seed) |
| Length | `length` (17k+5 frames @ 24 fps) | Match the duration buttons, or Exact frames (5–362, snapped up to the grid) |
| Soundtrack | `VAEDecodeAudio` → AAC in the mp4 | on / off (also on the Local bar) |

**Guardrails.** A speed/memory read-out sits at the top of the panel, with a
matching amber dot on the Quality button when a warning applies. It uses a
rough RTX 5090 cost model (`estimateMiniMaxH3Cost` in `spec.ts`: DiT tokens =
(W/32)·(H/32)·latent frames, per-pass cost grows with tokens²), and warns about:

- more than 110k tokens → "may run out of GPU memory"
- more than 60k tokens → "heavy on GPU memory"
- a size above the trained 1344×768 area
- long, large decodes without low-memory decoding
- 14+ passes with turbo ≥ 0.5 → lower the turbo strength; the turbo LoRA is tuned for about 8 passes
- turbo below 0.25 with fewer than 16 passes → the model needs about 20 passes without turbo
- Max reference detail, which can be several times slower

**Server side.** `normalizeMiniMaxH3Request` clamps every numeric field (seed
−1…2^53−1, turbo 0–1.5, shifts 1–30, crf 0–51) and coerces `tiledDecode` to a
boolean. `validateMiniMaxH3Request` rejects any sampler or scheduler that isn't
in `MINIMAX_H3_SAMPLERS` / `MINIMAX_H3_SCHEDULERS` with a 400. Those lists are
taken from this ComfyUI's `/object_info`, minus `*_cfg_pp` (needs CFG) and
`dpm_adaptive` (ignores the pass count). The graph builder also falls back to
`res_multistep` / `simple` if it's ever handed an unknown name.

Settings persist per browser in `localStorage["flypic_minimax_h3_settings"]`:
mode, last preset, the full settings, the seed lock, the seed, the last seed,
the exact length, and the audio toggle.

**Not exposed.**

- **CFG / "how closely to follow the prompt".** `BasicGuider` has no CFG. H3's
  official ComfyUI blueprint uses `BasicGuider` on both its turbo and its
  20-step path, and so does the community unified sampler. A same-seed A/B
  with `CFGGuider` (cfg 3, `ConditioningZeroOut` negative) burned the colours
  and added artifacts while doubling the cost of each step. The model behaves
  as guidance-distilled.
- **Other omissions.** Frame rate is fixed at 24 fps (the model's rate;
  changing it would only retime the clip and desync the audio). Custom-node
  speed/VRAM patches (`MiniMaxChunkFeedForward`, `MiniMaxLowVRAMAttention`,
  `SpectrumApplyMiniMaxH3`, `EasyCache`) aren't guaranteed to be installed and
  weren't validated on this model.

Backbone for every mode: int8 ref2va DiT → turbo LoRA → `MiniMaxH3SigmaShift`
→ `KSamplerSelect` + `BasicScheduler` → `BasicGuider` (CFG off) →
`VAEDecode` / `VAEDecodeTiled` → `VHS_VideoCombine` (h264 mp4, 24 fps).

## Local image models

Three image models run on the local ComfyUI. They appear in
`GET /api/models?type=image` with `provider: "local-comfyui"` and `creditCost: 0`,
go through the same `POST /api/generate/local` job + SSE flow, and write one
private `Generation` row (`type: image`, `creditsUsed: 0`) per image for
signed-in users. Nothing was downloaded for them: every loader, text encoder,
VAE and sampler setting comes from ComfyUI's official workflow templates
(`comfyui_workflow_templates_json`), the local reference graphs in
`~/ComfyUI/user/default/workflows`, and `/object_info`.

| Model (id) | Graph | Modes |
|---|---|---|
| **Krea 2 Turbo (Local)** `local/krea2-turbo` | `UNETLoader krea2_turbo_fp8` → [style `LoraLoaderModelOnly`] · `CLIPLoader qwen3vl_4b_fp8_scaled` type `krea2` · `VAELoader qwen_image_vae` · `CLIPTextEncode` → `BasicGuider` (CFG off, guidance-distilled) · `EmptyLatentImage` · euler / `BasicScheduler` simple, 8 passes | **Text → Image**; **Edit / Reference** with 1–4 images through `Krea2EditRebalance` (custom node *ComfyUI-Conditioning-Rebalance*: refocus 0.8, guidance 0.5, split on — as in `krea2_image_edit_workflow.json`). The references are read as Qwen3-VL vision tokens, so the picture is redrawn rather than edited pixel-for-pixel |
| **FLUX.2 Klein 9B (Local)** `local/flux2-klein-9b` | `UNETLoader flux-2-klein-base-9b-fp8` → [style LoRA] · `CLIPLoader qwen_3_8b_fp8mixed` type `flux2` · `VAELoader full_encoder_small_decoder` · `CLIPTextEncode` ± → `CFGGuider` cfg 5 · `EmptyFlux2LatentImage` · euler / `Flux2Scheduler`, 20 passes (official `image_flux2_klein_image_edit_9b_base`) | **Text → Image**; **Edit / Reference** with 1–4 images: each is `ImageScaleToTotalPixels` (1 MP) → `VAEEncode` → `ReferenceLatent` chained on both the positive and the negative. This is a true edit that keeps the composition |
| **SDXL 1.0 (Local)** `local/sdxl-base` | `CheckpointLoaderSimple sd_xl_base_1.0` → [style LoRA] · `CLIPTextEncode` ± → `CFGGuider` cfg 7 · `EmptyLatentImage` · dpmpp_2m / karras, 25 passes (official `image_sdxl_simple`) | **Text → Image**; **Image → Image** with 1 start image: `ImageScale` to the output size (center crop) → `VAEEncode` → `RepeatLatentBatch`, and `BasicScheduler` denoise = "How much to change" |

Every graph ends in `SamplerCustomAdvanced → VAEDecode → SaveImage`, so the job
manager's step progress works unchanged and a batch comes back as N PNGs on one
`SaveImage` node. Code: `src/lib/local-models/image/` (shared spec, graph kit,
catalog, LoRA check, registry entries) plus `krea2/`, `flux2-klein/`, `sdxl/`
(`spec.ts` + `graph.ts` each).

### Studio controls

`LocalImagePanel` (bar) + `LocalImageQualityPanel` (settings) +
`useLocalImage` (state). The aspect buttons (1:1, 16:9, 9:16, 4:3, 3:4) and the
batch slider (1–4) stay on the studio quick bar. Wiring:
[`docs/LOCAL_IMAGE_INTEGRATION.md`](LOCAL_IMAGE_INTEGRATION.md).

Presets **Draft / Standard / Best** fill in the quality settings; editing any
of them turns the bar's settings button into **Custom**, and **Reset to
&lt;preset&gt;** restores it. Each field has a plain label, a one-line helper,
and the ComfyUI name in muted mono text.

| Label | ComfyUI input | Krea 2 Turbo | FLUX.2 Klein 9B | SDXL |
|---|---|---|---|---|
| Detail passes | `steps` · `BasicScheduler` / `Flux2Scheduler` | 1–30 · Draft 6 / Standard 8 / Best 12 | 1–50 · 14 / 20 / 32 | 1–60 · 16 / 25 / 40 |
| Rendering method | `sampler_name` · `KSamplerSelect` | picks: Standard `euler`, Sharp `res_multistep`, Textured `er_sde`, Crisp `dpmpp_2m`, Fast-settling `uni_pc` | same picks | Standard `dpmpp_2m`, Steady `euler`, Loose `euler_ancestral`, Detailed `dpmpp_2m_sde`, Fast-settling `uni_pc` |
| Noise pattern | `scheduler` · `BasicScheduler` | Even `simple`, Smooth `beta`, Classic `normal`, Layout-first `linear_quadratic` | **Size-aware** (`Flux2Scheduler`), Even, Smooth, Classic | Smooth finish `karras`, Classic `normal`, Even `simple`, Detail-heavy `exponential` |
| How closely to follow the prompt | `cfg` · `CFGGuider` | — (guidance-distilled; the panel says so) | 1–10, default 5 | 1–15, default 7 |
| Image size | `width`/`height` · `EmptyLatentImage` / `EmptyFlux2LatentImage` | Small ≈768² (Draft) / Full ≈1 MP (Standard, Best), following the aspect buttons, or Exact W×H in steps of 16 (256–2048) | same | same |

Every dropdown also has an "All rendering methods / noise patterns" list. The
creator's own choices, which presets never change:

| Label | ComfyUI input | |
|---|---|---|
| Variation # | `noise_seed` · `RandomNoise` | New each time, or Locked; dice, **Reuse last** |
| Style | `lora_name` · `LoraLoaderModelOnly` | plain-language picker; its trigger words are added to the prompt automatically |
| Style strength | `strength_model` | 0–1.5 slider (default = the LoRA's recommended value) |
| Things to avoid | negative `CLIPTextEncode` | Klein and SDXL only |
| How much to change | `denoise` · `BasicScheduler` | SDXL Image → Image, 5–100 %, default 60 % |
| Reference detail | `imageN_tokens` · `Krea2EditRebalance` | Krea 2 edit: Light 256 / Normal 512 / High 1024 / Max 1280 px per reference |

Settings are kept **per model** in `localStorage["flypic_local_image_settings"]`.
A speed read-out (calibrated on this 5090: Krea 2 ≈1.1 s, Klein ≈0.45 s ×2
for CFG, SDXL ≈0.1 s per pass per megapixel, plus ~6 s) warns about sizes well
above ~1 MP, very high CFG, large batches, and many Klein references.

### Style LoRAs (fixed allowlist)

| Model | Name in the picker | File | Trigger (added for you) | Default | On this machine |
|---|---|---|---|---|---|
| Krea 2 | Dark brush · Dot matrix · Kid’s drawing · Neon drip · Rainy window · Retro anime · Soft watercolor · Sunset blur | `krea2_{darkbrush,dotmatrix,kidsdrawing,neondrip,rainywindow,retroanime,softwatercolor,sunsetblur}.safetensors` | from the official template (e.g. Neon drip → "textured abstract style") | 1.0 | ❌ **incomplete downloads** (107–277 MB of 469 MB, all interrupted 2026-06-28). Shown disabled: "unavailable (incomplete download)" |
| Krea 2 | Vintage tarot | `krea2_vintagetarot.safetensors` | "vintage tarot style" | 1.0 | ✅ |
| Klein 9B | Pixel art | `[FLUX.2.Klein]PixelArt_Redmond.safetensors` | "Pixel Art, PixArFK" (its training caption) | 0.85 | ✅ |
| SDXL | Pixel art | `pixel-art-xl-v1.1.safetensors` | "pixel art" | 1.0 | ✅ |

- **Not on any allowlist.**
  - `ume_modern_pixelart.safetensors` is a FLUX.1-dev LoRA (diffusers
    `transformer.*` keys, 19 double / 38 single blocks, 3072 wide, trigger
    `umempart`). None of its keys load into SDXL, Klein 9B (4096 wide) or
    Krea 2.
  - `krea2_turbo_lora_rank_64_bf16.safetensors` is truncated too, and it isn't
    needed: `krea2_turbo_fp8` is already the distilled turbo model (a clean
    8-pass render without it).
- **Installed = the right size.** ComfyUI lists half-downloaded files, so
  `GET /api/local/loras` compares each file's size from
  `/experiment/models/loras` with the size its safetensors header declares.
  The generate route runs the same check as a `preflight`, so a request for
  "Neon drip" gets a clear 400 instead of ComfyUI's "tensor extends past the
  end of the file". Re-downloading the eight files enables them with no code
  change.

### Validation (server side)

- `normalizeLocalImageRequest` clamps: batch 1–4, seed −1…2^53−1, strength
  0–1.5, CFG to the model's range, denoise 0.05–1, prompt ≤ 8000 chars. It
  drops CFG and the negative prompt for Krea 2.
- `validateLocalImageRequest` rejects:
  - unknown modes;
  - sizes that aren't multiples of 16 in 256–2048;
  - out-of-range passes;
  - any sampler or scheduler not in the model's list (`*_cfg_pp`,
    `cfgpp_*` and `dpm_adaptive` are excluded);
  - any style id that isn't allowlisted (a raw filename is rejected too);
  - edit images that aren't `flypic_<uuid>.<ext>` uploads of kind image, or
    more images than the model takes.
- The graph builders only ever write allowlisted filenames into the graph.

Unit checks: `npx tsx src/lib/local-models/__tests__/image-graphs.test.ts`
(add `LIVE=1` to also dry-run every generated node, required input and combo
value against `/object_info`).

## API

| Route | |
|---|---|
| `POST /api/local/upload` | multipart `file`, or JSON `{ url }` (data URL, Flypic Blob URL, `/api/local/media/…`) → `{ asset }` in ComfyUI's input folder as `flypic_<uuid>.<ext>` (videos/audio are ffprobe'd for `hasAudio`/`duration`; silent videos get a silent track, see below) |
| `POST /api/local/upload/chunk` | files > 8 MB: raw body chunks with `x-upload-id`, `x-chunk-offset`, `x-upload-total`, `x-file-name`, `x-file-type` → `{ done, asset? }`. Next's proxy truncates request bodies over 10 MB, so the client switches to this automatically |
| `POST /api/generate/local` | `{ modelId: "local/minimax-h3", request, clientRequestId? }` → `202 { jobId, job }`. A repeated `clientRequestId` returns the original job (the studio sends one per click, so a browser resend can't queue a second render) |
| `GET /api/generate/local/:jobId` | job snapshot (poll) |
| `GET /api/generate/local/:jobId/events` | SSE `event: job` snapshots until terminal |
| `DELETE /api/generate/local/:jobId` | cancel (dequeue or interrupt) |
| `GET /api/local/status` | backend + model availability |
| `GET /api/local/loras` | per local image model: every allowlisted style LoRA with `installed` and a plain `problem` (missing / incomplete download). `?fresh=1` skips the 30 s cache |
| `GET /api/local/gpu-status` | live GPU status for the top-bar pill: load, VRAM (ComfyUI vs other processes), temperature, power, fan, clocks, driver/CUDA, ComfyUI queue/version, and the Flypic job on the GPU (stage, step, server timestamps; the job id is only included for the caller's own job). Hardware reads are cached for about 1 s |
| `GET /api/local/media/:name` | disk-stored outputs, with Range support |

Signed-in users get a `Generation` row (`type: video`, `model: local/minimax-h3`,
`creditsUsed: 0`, private by default). Signed-out callers still get the video.
Image models write one row per image (`type: image`) and return every image of
a batch in `job.result.images` (`job.result.url` is the first).

## GPU status pill + execution timer

- **Top bar.** `LocalGpuPill` (`src/components/local/LocalGpuPill.tsx`) sits next
  to Agent / credits / Live in `StudioClient`.
  - **When it shows:** only when `/api/local/gpu-status` isn't 404
    (`FLYPIC_LOCAL_MODELS`) and ComfyUI has answered at least once in the
    session.
  - **Collapsed:** GPU short name + load · VRAM used/total · °C. While a job
    runs it shows "Rendering m:ss" instead. Below `md` only the load or timer
    is shown.
  - **Colour states:** idle = calm green, rendering = cyan glow + pulse, hot
    (≥ 83 °C or ≤ 5 °C before slowdown) or VRAM ≥ 92 % = amber,
    unreachable / polling failed for 12 s = red.
  - **Popover (click):** a plain-language headline ("Ready", "Rendering
    (step 5/8)", "Busy with another app: low free memory"), the current job's
    timer, step bar and ETA, a load bar, a VRAM bar split into ComfyUI / other
    apps / free, temperature + slowdown margin, power/limit, fan, P-state,
    core/memory clocks, ComfyUI queue + version, driver, CUDA, and the torch
    CUDA build.
- **Data sources** (`src/lib/local-models/gpu.ts`):
  - `nvidia-smi --query-gpu=…` and `--query-compute-apps=gpu_uuid,pid,used_memory`,
    run with execFile, fixed args and a 2 s timeout. Only numbers are returned:
    no process names, command lines or pids.
  - ComfyUI's share of VRAM is the compute-app whose fd table holds ComfyUI's
    listening socket (found via `/proc`; loopback ComfyUI only).
  - ComfyUI `/system_stats` + `/queue`, and the in-memory job manager.
  - All of it is cached ~1 s with in-flight de-duplication.
  - Without nvidia-smi the pill falls back to ComfyUI's VRAM totals, and the
    popover says so.
- **Polling.** One shared client store (`useLocalGpuStatus`) polls every 2 s
  while the tab is visible and something is subscribed. It pauses when the tab
  is hidden, backs off 4 → 30 s on errors, and tracks the server clock offset.
- **Timer.** `LocalProgressOverlay` shows the stage, a live m:ss timer, the
  % or ETA, a step bar, and a Queued › Loading › Generating › Decoding › Saving
  track.
  - Timing uses server timestamps (`createdAt` / `startedAt` /
    `firstStepAt` / `stepAt` on the job snapshot), so a reload mid-job shows
    the true elapsed time.
  - The studio also re-attaches to the caller's running job after a reload (the
    GPU status reports its id), so the card and the result come back.
  - ETA = time per step measured from the end of step 1 (step 1 includes
    warm-up/offload), plus a decode/save tail. It appears from step 2 onwards.
- **Finished jobs.** A "Rendered in 1m 24s · local GPU" badge shows on the
  result. The job snapshot carries `renderMs` (finishedAt − startedAt), and
  the Generation row's existing `duration` column (generation time in ms) is
  set when the output is saved.

## Upscaling (2K / 4K)

Local models render at their native size (H3 about 1344×768, the image models
about 1 MP) and upscale afterwards. Native 4K generation isn't the goal. Each
Quality panel (video and image) has an **Upscale** section, off by default
(`src/components/local/UpscaleSection.tsx`). A finished local result also gets
an **Upscale to 4K** action: on the video player, and on the chip shown after
an image job. That action submits an upscale-only local job.

### Upscale settings

| Label | Node / model | Options |
|---|---|---|
| Upscale the finished video/image | — | off (default) / on |
| Target size | `upscaleTargetSize` | 2K (2560 px long side), 4K (3840 long side), 2×, 3×, 4×. 2K/4K snap a near-standard aspect (within 4%) to the standard frame, so a 16:9-ish render becomes exactly 3840×2160, with a centre crop of ≤ 4%. Sizes are multiples of 16. Caps: images 4096² px, video 3840×2160 |
| Method (image) | **Fast sharpen**: `UpscaleModelLoader` → `ImageUpscaleWithModel` → `ImageScale` (lanczos, centre crop) | **Add real detail**: the same, then `SplitImageToTileList` (1024 px tiles, 128 overlap) → `VAEEncode` → `SamplerCustomAdvanced` with the image's own model, guider and prompt at low denoise → `VAEDecode` → `ImageMergeTileList` (feathered) |
| Upscaler look (image) | `4x-UltraSharp.safetensors` / `RealESRGAN_x4plus.safetensors` | Crisp / Natural |
| How much new detail (image, Add real detail) | re-draw strength; passes = base steps × detail (2–12). Flow models (Krea 2, FLUX.2): `ManualSigmas` ramp from the strength to 0 (e.g. `0.3, 0.15, 0`). SDXL: `BasicScheduler` denoise | 0.10–0.60, default 0.30 |
| Method (video) | **Fast**: `RTXVideoSuperResolution` (ULTRA, ≤ 4×) then `ImageScale` | **Best**: SeedVR2 3B int8 (`SeedVR2Preprocess` → `VAEEncodeTiled` → `SeedVR2TemporalChunk` auto → `SeedVR2Conditioning` → `KSampler` 1 step → `SeedVR2TemporalMerge` → `VAEDecodeTiled` → `SeedVR2PostProcessing` lab) |

- **Tile prompt:** "Add real detail" re-draws tiles with a subject-free prompt
  (`DETAIL_TILE_PROMPT`: "highly detailed, sharp focus, crisp fine texture,
  clean high resolution") through the image's own model and guider type.
  - With the user's prompt, every tile (even empty sky) tried to paint the
    subject.
  - On flow models, `BasicScheduler(denoise 0.3)` actually starts at about
    σ 0.55 because of the model's shift.
  - Together these produced ghost lighthouses in the first test (Krea 2,
    2048×1152 → 4K). The fix is verified with the same seed.
- **Read-out:** the section shows "render size → final size", a rough added
  time, and warnings (strong detail, caps, trimming, long clips).
- **Progress card:** gains an **Upscaling** phase. Stages read "Upscaling ·
  40%", "Adding detail · tile 3/15", "Upscaling (SeedVR2) · chunk 2 · part
  3/7".
- **Results:** carry the final size (the result badge shows e.g. "Rendered in
  1m 24s · 3840×2160"). The Generation row stores the final width/height.

### How video upscaling runs (RAM-bounded)

ComfyUI keeps IMAGE tensors in float32. A 4K frame is about 100 MB, and the
SeedVR2 chain holds about 4.5 copies of every frame, so a 5 s 4K clip in one
prompt would need about 50 GB of RAM. The job manager (`jobs.ts →
runVideoUpscale`) therefore:

1. renders natively (for H3) and puts the file into ComfyUI's input via
   `ingestInput` (silent clips get a silent track, because `VHS_LoadVideo` can
   kill ComfyUI's worker on a track-less file);
2. splits the clip into segments sized from `/proc/meminfo` MemAvailable
   (about half of it):
   - SeedVR2: a 4n+1 core of 5–45 frames, trimmed with `ImageFromBatch`. It
     adds 2 context frames on each side only when SeedVR2's auto chunking
     will hold more than one frame per chunk. That's predicted with the node's
     own formula and ComfyUI's free VRAM. With single-frame chunks, context
     frames cost time and add nothing;
   - RTX: 8–96 frames.
3. queues one ComfyUI prompt per segment (`VHS_LoadVideo` slice → upscaler →
   `VHS_VideoCombine`, silent h264, crf 16, temp), waiting for each;
4. joins the segments losslessly by converting each to raw Annex-B H.264
   (`h264_mp4toannexb`), concatenating the bytes and remuxing at 24 fps. The
   concat demuxer dropped 4 of 243 frames at mp4 boundaries. It then **copies
   the source soundtrack back unchanged** (`-c:a copy`).

SeedVR2's `auto` chunking reserves about 10.7 GiB. With other apps holding
about 13.5 GB of VRAM, it restored 1 frame per chunk at 4K (free 12–17 GiB).
Consecutive frames still came out consistent, including across segment joins
(see STATUS).

### Upscale models (downloaded 2026-09-10; disk 42.02 → 37.75 GB free)

| File | Folder | Size (bytes) | Source | sha256 |
|---|---|---|---|---|
| `4x-UltraSharp.safetensors` | `upscale_models` | 66,864,028 | https://huggingface.co/Kim2091/UltraSharp/resolve/main/4x-UltraSharp.safetensors (author's repo) | `36a340b5509b699d2c06cb445ddc1d3d39199ac734d889ed6d7915f60e05bcbc` |
| `RealESRGAN_x4plus.safetensors` | `upscale_models` | 66,857,836 | https://huggingface.co/Comfy-Org/Real-ESRGAN_repackaged/resolve/main/RealESRGAN_x4plus.safetensors (Comfy-Org repackage of xinntao's x4plus, safetensors instead of a .pth pickle) | `37f9a931c215f040aa6d50f711f2cb115f713c46df1d0d6469a8bd7bfe9a60bb` |
| `seedvr2_3b_int8_convrot.safetensors` | `diffusion_models` | 3,458,259,704 | https://huggingface.co/Comfy-Org/SeedVR2/resolve/main/diffusion_models/seedvr2_3b_int8_convrot.safetensors (the weights of ComfyUI's official "Upscale Video (SeedVR2 3B Int8)" blueprint) | `c3dec8bcc5916843a8a858572970597462e1f2dc598d6dfd818f6cd40f53a157` |
| `seedvr2_ema_vae_fp16.safetensors` | `vae` | 501,324,814 | https://huggingface.co/Comfy-Org/SeedVR2/resolve/main/vae/seedvr2_ema_vae_fp16.safetensors | `20678548f420d98d26f11442d3528f8b8c94e57ee046ef93dbb7633da8612ca1` |

Every sha256 matched Hugging Face's LFS oid (checked by the download script
before the file was moved into place). ComfyUI listed the new files without a
restart.

- **RTX Video Super Resolution:** the `comfyui-rtx-simple` custom node with
  `nvidia-vfx` 0.1.0.1 is already installed and runs on the RTX 5090
  (1360×768 → 2720×1536 in 14 s including model load). No pip installs were
  needed.
- **Frame-by-frame ESRGAN for video:** not offered, because it flickers.

### Server-side validation

- `normalizeImageUpscale` / `normalizeVideoUpscale` coerce and clamp
  (`detail` 0.1–0.6).
- `validate*` reject unknown targets, methods and upscaler ids.
- Loaders only ever get filenames from `UPSCALE_MODELS` / `SEEDVR2_FILES`.
- The upscale-only jobs (`local/upscale-image`, `local/upscale-video`, hidden
  from `/api/models`) accept only a `flypic_…` input asset. Upscaling an
  existing image is Fast sharpen only.
- `/api/local/status` reports `upscale: { image, seedvr2, rtx, imageModels }`,
  and the UI disables methods this ComfyUI can't run.

## Adding another local model

1. `src/lib/local-models/<model>/spec.ts` — client-safe request type,
   defaults, validation.
2. `src/lib/local-models/<model>/graph.ts` — pure `request → API graph`.
3. Register a `LocalModelDefinition` in `src/lib/local-models/registry.ts`
   (required nodes + weights drive availability).
4. Render its controls in `UnifiedStudio` when it's selected.

Routes, job tracking, progress, uploads and storage are model-agnostic.

**Another image model** needs only a `LocalImageModelSpec` (`<model>/spec.ts`:
modes, limits, presets, sampler/scheduler lists, CFG, LoRA allowlist) and a
graph builder that ends in `sampleDecodeSave` (`image/graph-kit.ts`). Add it to
`image/catalog.ts` and `image/definitions.ts`. The generic normalizer/validator,
the LoRA check, `useLocalImage` and `LocalImagePanel` pick it up with no
further changes. An optional `preflight(req)` on a `LocalModelDefinition` runs
async checks before queueing.

## Operational notes

- **Silent reference videos.** `VHS_LoadVideo` can evaluate its lazy audio
  output even when it isn't connected; on a file with no audio stream the
  ffmpeg failure escapes the node and kills ComfyUI's prompt worker thread
  (ComfyUI keeps answering HTTP but never runs another prompt). Uploads
  therefore remux track-less videos into `.mkv` with a silent AAC track
  (video stream copied). `hasAudio` still reports `false`, so the UI never
  offers that clip's "soundtrack".
- **Lost / stalled jobs.** If a job's prompt disappears from ComfyUI's queue
  and history (ComfyUI restarted) the job fails with "ComfyUI lost this job";
  if a running job gets no ComfyUI events for 10 minutes it fails as stalled
  and the prompt is interrupted.
- **Aspect.** In local mode a Start frame sets the aspect ratio to the nearest
  supported one, because `MiniMaxH3ImageToVideo` stretches the first frame
  onto the canvas.
- Job state lives in memory: restarting the Next.js server drops in-flight
  job tracking (ComfyUI still finishes the render into its output folder).
  In `next dev` the job manager is a `globalThis` singleton that survives
  HMR. On re-evaluation `jobs.ts` re-binds it to the fresh class
  (`Object.setPrototypeOf`), so edited methods apply without a restart. Jobs
  already in flight keep their old fields; new fields start out undefined.
  Caveat seen on 2026-09-10 (Next 16.2 / Turbopack): route handlers that were
  already loaded kept running their old module after edits. Turbopack rebuilt
  the chunk, but the process never re-required it. Only a newly compiled route
  entry picked up the edited server modules. If an API edit "doesn't take",
  restart `next dev`.

## Not wired yet

- `MiniMaxH3FunControlNetApply` (control video / masked inpaint) needs a Fun
  ControlNet model patch; this ComfyUI has none installed (`ModelPatchLoader`
  is empty), so it isn't exposed.

## STATUS — upscaling (2026-09-10)

Verified on the RTX 5090 through the studio UI (signed in; one render at a
time). About 13.5 GB of VRAM and most of the RAM were held by other apps, and
ComfyUI's queue was shared with another client.

| Check | Result | Evidence |
|---|---|---|
| Image, Fast sharpen | ✅ Krea 2 2048×1152 → **3840×2160**, "Rendered in 1m 0s · 3840×2160"; the upscale stage took ~12 s | prompt `4aad097f-254b-45c6-8b57-5449964f30a4`, Generation `cmtvokbug0001ibic67sb84xk` |
| Image, Add real detail 0.3 | ✅ 3840×2160, 15 tiles ("Adding detail · tile k/15", ~2.2 s per tile), 1m 3s. The first run had ghost subjects in the sky; after the fix above (same seed) it's clean. Final UI run: 1m 28s (includes reloading Krea 2 after H3) | first `d9026451-8996-47b7-96f1-65970d386213`; fixed UI run `1642377d-4c95-4972-9be6-2e4bd3b06678` |
| 100 % crops vs a plain lanczos resize | Detail: crisp railing, weathering and rock strata, faithful to the source. Sharpen: crisper edges, UltraSharp's typical over-sharpened texture on rock | `~/flypic-local-e2e-evidence/upscale/crops/` |
| Video, H3 Draft 1 s → 4K, **Best (SeedVR2)** | ✅ ffprobe: h264 **3840×2160**, 24 fps, 22/22 frames, **AAC audio present** (copied from the render). "Rendered in 8m 0s · 3840×2160": 105 s render + 5 segments of 75–81 s (these still loaded context frames; now skipped when chunks are single frames). Frame strip: sharp, steady across frames and segment joins | render `4ffc3114-39c3-4017-8382-77ff5eed91dc`, Generation `cmtvpf0cf000aibickd7p8x3c` |
| Video, Upscale to 4K on an existing result (Fast, RTX) | ✅ 672×384 → 3840×2160 in 28 s, 22 frames + audio, a new gallery row | Generation `cmtvqn5w30005qrtdmmbk8pfy` |
| Image, Upscale to 4K on an existing result | ✅ 1024×576 → 3840×2160 in 11 s | job `0d802c23-60d2-4b1f-a002-49f1f6542010` |
| Long clip, RTX (API, upscale-only) | ✅ 10 s / 243 frames → 4K in 7 segments, 2m 47s. The first join dropped 4 frames with ffmpeg's concat demuxer; with the Annex-B join, 243/243 | — |
| VRAM | ComfyUI process peak: SeedVR2 4K segment **13.4 GB** (GPU total 26.7 GB); H3 render 18.8 GB; RTX segments ran with H3 still resident (18.5 GB) | `vram-*.csv` |
| Lost prompt | When another session restarted ComfyUI mid-upscale, the job failed cleanly with "ComfyUI lost the upscale job … Try again" | — |

Checks: `npx tsx src/lib/local-models/__tests__/upscale.test.ts` (6 checks;
`LIVE=1` dry-runs against `/object_info`), and the existing
`image-graphs.test.ts` (22 + 3 live) still passes.

## STATUS (2026-09-10)

Verified end-to-end against live ComfyUI (RTX 5090, `127.0.0.1:8188`) by
driving the real studio UI (`/app?mode=video`, headless Chrome, signed in):
pick **MiniMax H3 (Local)** → set inputs in the Local panel → **Create** →
job queued on ComfyUI `/prompt` → live progress over SSE in the overlay →
mp4 shown in the studio player → private `Generation` row with
`creditsUsed: 0`. All runs used Draft quality. The account's credit balance
was 825 before and after all nine runs.

| Mode | Result | Evidence |
|---|---|---|
| Text → Video | ✅ | 512×512, 22 f + AAC. Generation `cmtv8001v0009eslj1ysv65px` |
| Image → Video | ✅ | frame 0 = the uploaded start frame, subject animates as prompted. A 9:16 setting switched to 16:9 on its own from the 16:9 start frame. `cmtv7ikzg0001eslji58l613a` (+ rerun) |
| Reference → Video (multi-image) | ✅ | 4 image slots added, 1 removed in the UI (3/9); tag chips inserted `<Picture 1> <Picture 2> <Picture 3>`; graph had `ref_images.ref_image_0..2`; output shows the Picture 1 face wearing the Picture 2/3 outfit. `cmtv7mixl0003esljf87w7flj` |
| First / Last frame + keyframe | ✅ | start = end = front shot, `MiniMaxH3AddGuide` keyframe (back shot) at frame 36 → front → back → front turn. `cmtv7sncg0005eslj3w5hakhg` |
| Lip-sync (Sync to track) | ✅ | portrait + speech WAV anchored at frame 0 via `MiniMaxH3AddGuide` (image + audio, `audio_vae`). Whisper transcribes the output soundtrack as the input speech ("Hey there, welcome to Flypic, running right here on my own…"), and mouth shapes vary across frames. `cmtv7vqpb0007eslj1i9iiinh` |
| Camera Motion | ✅ | 20 MB silent 14.6 s reference video (chunked upload, silent-track remux) + 1 character image; graph had `ref_videos.ref_video_0` and "The camera movement follows `<Video 1>`." Output is the character in the prompted scene with a push-in like the reference. How closely it follows the camera move is subjective at 3 s Draft. `cmtv8rdx2000111stw3a9oq1d` |
| Quality settings (custom) | ✅ | Set in the Quality panel: Steady `euler` + Smooth `beta`, 10 passes, Variation # locked to 424242, low-memory decoding, High (crf 16). ComfyUI prompt `f60b6443-2705-42a8-bbce-eda83da27d87` ran `KSamplerSelect euler`, `BasicScheduler beta/10`, `RandomNoise 424242`, `VAEDecodeTiled` and `crf 16` (success, 84 s). Generation `cmtvh34ns000g11st5j16ko9u` |
| Image → Video (re-run on this branch) | ✅ | Draft 1 s; the 9:16 setting switched to 672×384 from the start frame; frame 0 = the start frame. Prompt `a3556b42-c251-41ac-a815-f9ddfcf0d52a`, Generation `cmtvhpt2z000z11st4dltwejb` |
| Signed-out (guest) API | ✅ | no Clerk session: `POST /api/generate/local` → SSE → completed, stored under `local/anon/`, no DB row |

Screenshots, logs, mp4s and frame strips from these runs are in
`~/flypic-local-e2e-evidence/` (harness: `e2e.cjs` / `run.sh`, which sign in
with a Clerk sign-in token).

Build / lint: `next build` passes (it lists all `/api/local/*` and
`/api/generate/local*` routes). `tsc --noEmit` reports 0 errors in the
local-model code; the repo's existing tsc errors (it builds with
`ignoreBuildErrors`) are unchanged. ESLint is clean on every new file.
`UnifiedStudio.tsx` (15 errors / 26 warnings) and `api/video/route.ts`
(1 `any`) are at their pre-branch baseline. `prisma generate` was skipped:
this worktree's `node_modules` is shared with the main checkout, whose
schema differs.

### TODO / not verified

- Not run end-to-end: **Reference** mode with reference *videos* (and their
  soundtracks) or standalone reference *audio*, and **Lip-sync → Voice
  reference**. The same graph paths are exercised by Camera (ref video) and
  Lip-sync anchor (audio + `audio_vae`), but those exact combinations haven't
  been rendered.
- Balanced / Full quality: not run (only Draft).
- The graph supports audio-only keyframes (`MiniMaxH3AddGuide` with
  `audio`), but the UI only exposes image keyframes.
- `MiniMaxH3FunControlNetApply` is not wired (see above).
- Job tracking is in memory (see Operational notes).

## STATUS — local image models (2026-09-10)

Verified against live ComfyUI (RTX 5090) through the real app route
`POST /api/generate/local` on :3100, signed in as the test user (Clerk
Backend-API session, Bearer token). Each run was one at a time, ComfyUI
`/history` = `success`, and the PNG in `~/ComfyUI/output/flypic/` has the
requested size. Every image was checked by eye against its prompt. Each
signed-in run wrote a private `Generation` row with `type: image`,
`creditsUsed: 0` and the right model id. The harness, JSON records, PNGs and
before/after strips are in `~/flypic-local-e2e-evidence/images/`
(`verify-image.mjs`).

| Run | Settings | ComfyUI prompt | Output | Generation |
|---|---|---|---|---|
| Krea 2 · text | Draft 768², 6 passes, euler/simple | `e8ac2da0-f8af-4283-8fab-c45d0b930a9c` | `flypic/local_ec55ccbf_00001_.png` 768×768: red bicycle, yellow Lisbon wall | `cmtvivty9001311sthjs26lb9` |
| Klein 9B · text | Draft 768², 14 passes, CFG 5, Size-aware | `353b3a45-1e7b-48df-960c-8c9713d1f5db` | `local_e966315c_00001_.png` 768×768: glass teapot with blooming tea | `cmtvixhu9001511st6b9csa8b` |
| SDXL · text | Draft 768², 16 passes, CFG 7, dpmpp_2m/karras, negative prompt | `a6286170-34c7-4377-82de-30ece95a74cc` | `local_194a9775_00001_.png` 768×768: snowy cabin at night | `cmtviyjnu001711st463okc0j` |
| SDXL · **Pixel art LoRA at 0.7** (default 1.0) · **batch 2** | as above, seed 777001 | `3f1514b2-4346-49d7-97c8-aff9706b9008` | `local_156b9a00_00001_.png` + `_00002_.png`, both 768×768 pixel-art wizards. Graph: `LoraLoaderModelOnly pixel-art-xl-v1.1 @0.7`, prompt prefixed "pixel art, " | `cmtvizeyh001911stt1n3ya1r`, `cmtvizguo001b11st1hc0s0na` |
| **Krea 2 · edit** with an uploaded image | 768², 8 passes, reference detail Normal | `a0a4d574-a847-43a6-a32d-25af6a46cd55` | `local_f2139336_00001_.png` 768×768: the same fox, now with a red scarf + beanie, same setting (redrawn) | `cmtvj0yma001d11st07whso0h` |
| Klein 9B · edit | 768², 14 passes, CFG 5 | `46f5d7af-1abc-4bad-9e6e-e2d9e23829da` | `local_16e16245_00001_.png`: same photo, scarf added, composition kept | `cmtvj2wq9001f11st2lqbyrv1` |
| SDXL · image → image | 20 passes, How much to change 55 % | `4e5ddc07-f3ca-4edc-8e79-5157817f2420` | `local_f9dcd867_00001_.png`: the fox repainted in oils, composition kept | `cmtvj4awz001h11stw7pbh93l` |
| Krea 2 · Vintage tarot LoRA at 0.75 | 768², 8 passes | `98e09aec-5d51-4996-8ded-5ce696d60fec` | `local_f26da75f_00001_.png`: lighthouse as a tarot card | `cmtvj5omk001j11stu61d847e` |
| SDXL from the **browser** (`useLocalImage` → `runLocalGeneration`, signed out) | 16:9 Draft → 1024×576 | `c58483d3-9e05-46df-a686-f92831411780` | `local_703ccbeb_00001_.png` 1024×576: paper boat in a puddle, stored under `local/anon/` | — (guest) |

- **Listing.** `GET /api/models?type=image` on :3100 lists
  `local/krea2-turbo`, `local/flux2-klein-9b` and `local/sdxl-base` with
  `provider: local-comfyui`, `creditCost: 0`.
- **Rejected with 400 before queueing** (nothing reached ComfyUI):
  - an incomplete-download LoRA ("Neon drip");
  - sampler `dpmpp_2m_cfg_pp`;
  - LoRA id `ume_modern_pixelart.safetensors`;
  - width 770;
  - an edit image named `../../models/…`.
- **UI.** The panel was bundled outside Next (esbuild) against the live API
  and driven in headless Chrome, because Clerk's dev handshake kept failing on
  `ERR_NETWORK_CHANGED`:
  - broken LoRAs show disabled;
  - editing a setting turns Draft into **Custom**, and Reset restores it;
  - CFG shows only for Klein and SDXL;
  - request building works;
  - per-model settings survive a reload.

  Screenshots: `~/flypic-local-e2e-evidence/images/ui/`.
- **Build / lint.** `tsc` reports 0 errors in the new and touched files
  (scoped project). With `UnifiedStudio.tsx` included, only its 5
  pre-existing, unrelated errors remain. ESLint is clean on every new and
  touched file. The graph tests pass 25/25, including the `/object_info`
  dry-run.

### TODO / not verified (image models)

- Standard / Best presets and ~1 MP sizes weren't rendered: only Draft-sized
  renders (768², plus one 1024×576).
- Multi-image references (2–4) for Krea 2 and Klein are covered by the graph
  tests and the live `/object_info` dry-run, but not rendered.
- Eight of the nine Krea 2 style LoRAs can't be used until they're
  re-downloaded (see the allowlist table).
- After a page reload mid-render, the studio only re-attaches to *video* jobs
  (see `LOCAL_IMAGE_INTEGRATION.md`).

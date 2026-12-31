# FlyPic Desktop

FlyPic Desktop is the local-ComfyUI app wrapped in an Electron shell. The user
installs ComfyUI themselves; **FlyPic finds it and does the rest** — downloads the
models, installs the custom nodes, adds FlyPic's workflows and checks that it all
works.

- [User flow](#user-flow)
- [Supported systems](#supported-systems)
- [How it is put together](#how-it-is-put-together)
- [Requirements manifest](#requirements-manifest)
- [Motion Swap (MiniMax H3 Character Replacement)](#motion-swap-minimax-h3-character-replacement)
- [Local provider (run cloud jobs on this PC)](#local-provider-run-cloud-jobs-on-this-pc)
- [Build and release](#build-and-release)
- [What the owner still has to provide](#what-the-owner-still-has-to-provide)
- [Open `// VERIFY:` items](#open--verify-items)
- [Troubleshooting](#troubleshooting)

## User flow

1. **Install ComfyUI** (ComfyUI Desktop from <https://www.comfy.org/download> is the
   easy path) and open it once so it finishes its own setup.
2. **Open FlyPic.** The first launch opens the setup wizard (`/setup`):
   - **Find ComfyUI** — FlyPic looks for a running ComfyUI and for its folder. If it
     finds nothing it shows three plain steps, a *Download ComfyUI Desktop* button
     and *Check again*. "I already have ComfyUI somewhere else" lets the user pick
     the folder.
   - **Choose** — a checklist of what FlyPic can set up, named by what it does
     ("Images — SDXL", "Video with sound — MiniMax H3"), each with its download
     size and status. The selection is pre-ticked for the detected graphics card;
     anything heavier is marked *May be slow here* but can still be ticked.
     *Show details* lists every file.
   - **Set everything up** — one button. Live overall %, speed, time left and a
     per-item list. *Stop* is safe: partial downloads resume next time.
   - **Done** — *Open the Studio*. If something needs attention (a gated model
     needs a Hugging Face token, the disk is full, ComfyUI must be restarted) the
     screen says exactly what to do and offers *Try again*.
3. **Later launches** go straight to the Local Studio (`/desktop`).
4. **Settings → Local models (ComfyUI)** shows "X installed · Y missing" with a
   **Repair** button (the same wizard, compact). Help → *Run setup again…* reopens
   the full wizard.

### Offline behaviour

The desktop app boots and works with only a local ComfyUI — no account, no
internet (after the downloads), no cloud keys.

| Area | Offline desktop app |
|---|---|
| Local Studio (`/desktop`), setup (`/setup`), local generation, GPU pill, upscaling | Work |
| Renders | Saved to `<userData>/generations`, listed under "Recent on this computer" |
| Sign-in, credits, cloud models, history, sharing, the full cloud Studio (`/app`) | Off. Pages redirect to the Local Studio; cloud APIs answer `503 {"code":"cloud_unavailable"}` |

A build made **with** cloud keys (see [Build](#build-and-release)) shows a *Cloud
Studio* link that opens `/app` when the computer is online.

## Supported systems

| OS | Installer | Status |
|---|---|---|
| Linux x64 | AppImage, `.deb`, `.tar.gz` | Built, booted and used for a real SDXL render on the reference machine (Ubuntu, RTX 5090) |
| Windows 10/11 x64 | NSIS `.exe` | Cross-built on Linux with Wine (`--win`; natives swapped to win32-x64, see below); **not yet run on real Windows** |
| macOS 12+ (Apple Silicon / Intel) | `.dmg` | Configured; **not built or run here** (needs a Mac) |

ComfyUI: any install the detector can see — ComfyUI Desktop (port 8000), a manual
or portable install (port 8188), or `COMFYUI_URL`. The MiniMax H3 and SeedVR2
nodes are part of recent ComfyUI itself (0.35.0 on the reference machine); if they
are missing the wizard says "update ComfyUI".

GPU: features are offered by VRAM — < 10 GB *low* (SDXL, image upscaling),
10–20 GB *mid* (+ Krea 2, FLUX.2 Klein, video upscaling), ≥ 20 GB *high* (+ MiniMax
H3). Each feature also has a `minVramGb`.

## How it is put together

```
Electron main (electron/main.ts)
  ├─ picks a free 127.0.0.1 port
  ├─ spawns the Next standalone server (this binary, ELECTRON_RUN_AS_NODE=1)
  ├─ waits for it, opens a BrowserWindow on /desktop
  └─ on quit: SIGTERM the server, SIGKILL after 5 s

Renderer (no Node access)  ──HTTP──▶  Next server (Node)
  window.flypic.{openExternal,          /api/local/setup/*   detect, plan, run, SSE
   openLogs, chooseFolder}              /api/generate/local  existing job manager
                                        src/lib/local-models/*  manifest, detector, installer
```

| Piece | File |
|---|---|
| Requirements manifest | `src/lib/local-models/requirements.ts` |
| ComfyUI detector | `src/lib/local-models/comfy-detect.ts` |
| Installer engine | `src/lib/local-models/installer.ts` |
| Setup job + glue | `src/lib/local-models/setup-service.ts`, `setup-state.ts`, `setup-http.ts` |
| Setup API | `src/app/api/local/setup/{status,run,events,state}/route.ts` |
| Wizard / Settings card | `src/components/local/setup/*` |
| Local Studio | `src/components/desktop/DesktopStudio.tsx`, `src/app/desktop/page.tsx` |
| Desktop mode switch | `src/lib/desktop/mode.ts`, `src/middleware.ts`, `src/app/layout.tsx` |
| Logs | `src/lib/desktop/logger.ts` (server), `electron/main.ts` (shell) |
| Shell + packaging | `electron/*`, `scripts/desktop/*` |

**One execution path.** The installer only runs in the Next server. The renderer
never downloads or touches the disk; the Electron main process never installs
anything.

**Security.** `contextIsolation` on, `nodeIntegration` off, sandboxed renderer,
four preload functions. External links open in the system browser and only for
`http(s)`. The setup routes answer only on a loopback host and refuse foreign
`Origin`s, and they do not exist on the hosted site (`FLYPIC_DESKTOP=1`, a dev
server, or `FLYPIC_LOCAL_SETUP=on` enables them). Downloads come only from the
manifest's pinned URLs and must match the pinned sha256.

**State and logs** live in Electron's `userData` (`~/.config/FlyPic`,
`%APPDATA%\FlyPic`, `~/Library/Application Support/FlyPic`):

| Path | What |
|---|---|
| `setup.json` | ComfyUI path + URL, chosen features, checksum cache, access tokens (mode 0600) |
| `logs/flypic-YYYY-MM-DD.log` | Structured JSON lines from the shell and the server (kept 14 days) |
| `logs/server-YYYY-MM-DD.log` | Raw server output |
| `generations/` | Local renders |
| `flypic.env` | Optional `KEY=value` runtime settings (`COMFYUI_URL`, cloud keys, …) |

*Open logs* is in the wizard footer, the Local Studio top bar, the Help menu and
every shell error dialog.

**Errors the user sees**

| Situation | Where | Message |
|---|---|---|
| ComfyUI not installed / not set up | Wizard step 1 | Steps + download button + Check again |
| ComfyUI closed | Wizard, Local Studio | "ComfyUI isn't running. Open ComfyUI…" + Check again |
| Download keeps failing | Wizard result | "…kept dropping. Check your internet connection and try again — it will resume" |
| Disk full | Wizard checklist (before starting) and result | "There isn't enough free disk space for …" |
| Gated model | Wizard checklist + result | Hugging Face token field |
| New nodes need a restart | Wizard result | "Close ComfyUI and open it again, then press Check again" |
| Server fails to start / crashes | Native dialog | Try again / Restart / Quit / Open logs |

## Requirements manifest

`src/lib/local-models/requirements.ts` is the single list of what FlyPic needs.
It is plain data and is validated by `validateManifest()` (run by the tests).

```ts
{
  id: 'sdxl-checkpoint',            // stable, unique
  kind: 'checkpoint',               // checkpoint | vae | lora | upscaler | clip | controlnet | custom_node | workflow
  label: 'SDXL image model',        // shown to the user
  filename: 'sd_xl_base_1.0.safetensors',
  targetSubdir: 'models/checkpoints', // inside the ComfyUI folder
  source: 'https://huggingface.co/…/resolve/main/sd_xl_base_1.0.safetensors', // null = no known source
  sha256: '31e35c80…',              // verified after download
  sizeBytes: 6_938_078_334,         // exact
  features: ['image-sdxl'],         // which feature(s) need it
  optional: false,                  // optional items never fail a feature
  auth: 'huggingface',              // only for gated files
}
```

`FEATURES` in the same file maps a feature to its friendly name, GPU tier
(`gpuTier`, `minVramGb`) and the local model ids used to verify it.

Allowed `targetSubdir` per kind: `checkpoint` → `models/checkpoints` or
`models/diffusion_models`; `clip` → `models/text_encoders`; `vae` → `models/vae`;
`lora` → `models/loras`; `upscaler` → `models/upscale_models`; `controlnet` →
`models/controlnet` or `models/model_patches`; `custom_node` → `custom_nodes`;
`workflow` → `user/default/workflows[/Folder]`.

### Add a model

1. Add the entry. Take the filename from the constant the graph builder uses (as
   the existing entries do) so the two can't drift.
2. Get the exact size and hash without downloading:
   `curl -sI <url> | grep -i x-linked` (Hugging Face: `X-Linked-Size`, and
   `X-Linked-ETag` is the sha256).
3. If it belongs to a new capability, add a `FeatureDef` with its tier.
4. `pnpm test:desktop` (manifest validity) and
   `npx tsx scripts/desktop/verify-manifest.mts` (HEAD-checks every URL, size and
   hash; set `HF_TOKEN` to include gated repos).

A lighter variant for small GPUs is a second feature with a lower `gpuTier`
pointing at the lighter files.

### Add a custom node

```ts
{
  id: 'node-videohelpersuite', kind: 'custom_node', label: 'Video tools add-on',
  filename: 'ComfyUI-VideoHelperSuite',   // folder name under custom_nodes/
  targetSubdir: 'custom_nodes',
  source: 'https://github.com/Kosinkadink/ComfyUI-VideoHelperSuite',
  ref: 'main',                            // branch or tag — pin a tag for releases
  provides: ['VHS_VideoCombine', 'VHS_LoadVideo'], // node classes that prove it loaded
  sizeBytes: 12_000_000, features: ['video-minimax-h3'],
}
```

Install order: ComfyUI-Manager's git-URL endpoint if allowed → `git clone
--depth 1` → GitHub tarball (machines without git). Then `pip install -r
requirements.txt` with ComfyUI's own Python (falls back to `uv pip` for ComfyUI
Desktop). New nodes need a ComfyUI restart: FlyPic asks ComfyUI-Manager to do it
when available, otherwise tells the user.

### Add a workflow

Workflows are generated from the model's own graph builder, so they always match
what the app runs. Add `workflow('<modelId>', '<Name>', '<feature>')` at the end
of the manifest; the file lands in `user/default/workflows/FlyPic/`.

## Motion Swap (MiniMax H3 Character Replacement)

Local model `local/motion-swap` (cloud key `motion-swap`, type video). It is
SOTAI's "MiniMax H3 Character Replacement" ComfyUI workflow (RunComfy
`sam3-ref2va`) on the **open-weights** MiniMax H3 Ref2VA model. Inputs are a
**driving video** and **1–3 reference images**. SAM3 finds the performer (the
`subject` text, default "person"), and H3 re-renders the clip with the reference
character in their place. Motion, camera timing, scene and the original audio
are kept.

```
LoadVideo → Video Slice → GetVideoComponents ─┬─ frames → SAM3_Detect(subject) → mask → ImageCompositeMasked → ImageScaleToTotalPixels ─┐
                                              └─ audio ──────────────────────────────────────────────────────────────────────────────┐ │
LoadImage ×1–3 ─────────────────────────────────────────────────────────────────────── MiniMaxH3ReferenceToVideo ◀───────────────────┴─┘
UNETLoader (H3 Ref2VA) · CLIPLoader (Qwen3-VL 32B) · VAELoader ×2 · ResolutionSelector · Float→ComfyMathExpression (frames)
  → RandomNoise/BasicGuider/KSamplerSelect/BasicScheduler → SamplerCustomAdvanced → VAEDecodeTiled → CreateVideo (+ original audio) → SaveVideo
```

| Piece | File |
|---|---|
| Request, defaults, validation, size/frame maths, prompt | `src/lib/local-models/motion-swap/spec.ts` |
| ComfyUI API-format template (node ids follow RunComfy's graph) | `src/lib/local-models/workflows/motion-swap.minimax-h3.json` |
| Template → graph (fills in the request) | `src/lib/local-models/motion-swap/graph.ts` |
| VRAM guard (token estimate, plan, safe limits) | `src/lib/local-models/motion-swap/vram.ts` |
| Registry entry | `src/lib/local-models/motion-swap/definition.ts` |
| Setup feature `video-motion-swap` | `src/lib/local-models/requirements.ts` |
| Tests | `src/lib/local-models/__tests__/motion-swap.test.ts`, `motion-swap-vram.test.ts` |

**Setup: detect & reuse.** The four MiniMax H3 files (Ref2VA diffusion model,
video VAE, audio VAE, Qwen3-VL 32B text encoder) are shared with "MiniMax H3
(Local)" and marked `reuseIfPresent`. A copy already in ComfyUI counts as
installed whatever its size or checksum. It is never re-hashed or downloaded
again, and copies under `models/unet` or `models/clip` count too. Only a file
missing everywhere is downloaded. Motion Swap adds one download: **SAM 3.1
Multiplex** (`models/checkpoints/sam3.1_multiplex_fp16.safetensors`, 1.7 GB).

**No custom nodes.** Every node in the graph is core ComfyUI. On a ComfyUI that
is too old, the model's `missing` list shows e.g. `node SAM3_Detect`, and the fix
is to update ComfyUI. SOTAI's prompt node `DapaoH3VideoPromptNode`
(paolaoshi/ComfyUI-dapaoAPI) calls a **paid cloud LLM** (api.dapaoai.com, API
key). It is therefore not installed: FlyPic writes the H3 prompt itself
(`motionSwapPrompt`). `MOTION_SWAP_OPTIONAL_PROMPT_NODE` records it for an opt-in.

`ensureFeatures()` in `setup-service.ts` starts the installer by itself when
ComfyUI is detected and a Motion Swap job arrives before SAM 3.1 is installed.

### GPU memory (long clips)

**Where it runs out.** On the reference RTX 5090 (32 GB, ComfyUI 0.35.0), every
Motion Swap OOM happened inside `SamplerCustomAdvanced`, not in the VAE decode.
H3 samples one packed sequence: text plus Qwen3-VL vision tokens, the reference
image, the **driving clip re-encoded at the output size**, the audio and the
output video. Each DiT block runs its int8 GEMMs over the whole sequence at once.
The int8 matmul returns an int32 `[tokens × out]` buffer and converts it to bf16
(int32 and 2 × bf16 are alive together). The peak is therefore linear in tokens:

| Term | Bytes per token |
|---|---|
| FFN fc1 (5376 → 2×14336) | 229 376 |
| fused qkv (5376 → 3×7168) | 172 032 |
| block activations | ~56 000 |

The three logged OOMs fit this model (9:16 @ 0.9 MP, 1 reference, audio). 8 s
(115.5k tokens) died in the FFN. 13 s died mid-qkv. 15 s (216k tokens) asked for
a single 17.3 GiB qkv buffer. Steps don't change the peak, and the decode never
held all frames on the GPU: the H3 video VAE always decodes in 17-frame / 256 px
chunks streamed to RAM.

**What the graph does now.**

- **Tiled decode.** It always uses core `VAEDecodeTiled` with tile 256, overlap 64,
  temporal 64 and temporal overlap 8. On ComfyUI 0.35.0 the H3 VAE ignores these
  sizes because it already chunks. On builds that don't chunk, this bounds the
  decode to one tile instead of the whole clip. Cost: one extra float copy of the
  decoded video in system RAM (≈ frames × W × H × 12 B, e.g. 2.3 GB for 15 s @ 576p).
- **Encoder offload (needs ComfyUI-KJNodes).** `VRAM_Debug(unload_all_models)`
  (node 530) sits on the conditioning path, so Qwen3-VL 32B, SAM 3.1 and both VAEs
  leave the GPU before H3 samples. It is added whenever the node exists.
- **Low-VRAM sampling (needs ComfyUI-KJNodes).** It adds `MiniMaxChunkFeedForward`
  (chunks 8, seq_threshold 4096) and then `MiniMaxLowVRAMAttention` (head_chunks 4)
  between `UNETLoader` and `BasicGuider` (nodes 531 and 532). Both are exact,
  because int8 activations are quantized per token. The FFN term falls to
  ~40 kB/token and qkv becomes the peak. Only added when the guard asks for it.
- **The hard ceiling** is the fused qkv GEMM over the full sequence. No installed
  node chunks it by tokens. A 14 s @ 720p clip on a 32 GB card would need a custom
  node that runs `attn.qkv_proj` (and `out_proj`, `fc1`, `fc2`) over token chunks.
  That is exact for the same per-token-quantization reason, but it does not exist yet.

**The guard** (`vram.ts`). The preflight reads `vram_total` (GET `/system_stats`)
and which optional nodes exist (GET `/object_info/<node>`), then estimates
`tokens × bytes + 0.5 GiB` against a budget of **total − 4 GiB**. The 4 GiB covers
the CUDA context, allocator fragmentation, weights resident for the current block
and other apps. On the 32 GB card the OOMs hit at 27.4–30.6 GiB allocated.

| Estimate | Result |
|---|---|
| plain ≤ budget | runs as is |
| only the low-VRAM path fits, and KJNodes are present | low-VRAM nodes added automatically; the job carries a `notice` |
| nothing fits (or it needs KJNodes and they are missing) | refused **before queueing** with what fits, e.g. "14s @ 720p needs ~44.4 GB … Try ≤8s at 720p, or 576p for the full 14s." |
| GPU size unknown | never blocks |

A CUDA OOM that still happens is replaced by a per-job hint (`oomHint`) in place
of the allocator dump. The advertised `inputSchema.vram.maxSecondsByResolution`
(desktop `/api/models` and the cloud advert) gives each control the safe max for
this GPU.

**Safe on a 32 GB card** (16:9 or 9:16, one reference, with audio):

| Resolution | Stock graph | With KJNodes low-VRAM path |
|---|---|---|
| 480p (0.4 MP) | 15 s | 15 s |
| 576p (0.5 MP) | 12 s | 15 s |
| 720p (0.9 MP) | 6 s | 8 s |

14 s works at 576p (low-VRAM path) or 480p (as is). 14 s @ 720p (~44 GB) does not
fit on 32 GB with any installed node.

**ComfyUI launch flags** (whoever launches ComfyUI applies these):

```
python main.py --listen 127.0.0.1 --port 8188 --disable-smart-memory --reserve-vram 1
```

- `--disable-smart-memory` moves models to system RAM as soon as their node
  finishes, so Qwen3-VL (15 GB), SAM 3.1 and the VAEs don't linger in VRAM during
  sampling. This is the launch-level twin of the `VRAM_Debug` unload, and it covers
  machines without KJNodes.
- `--reserve-vram 1` keeps 1 GB back for other GPU users (the desktop
  compositor and other CUDA processes; a ~1.1 GB python process shares this GPU).
- Keep dynamic VRAM on (the default). **Don't** add `--lowvram`: ComfyUI's own
  help says it does nothing when dynamic VRAM is on, and these OOMs are activation
  memory, not weights. `--novram` and `--cpu` are far too slow.
- These flags recover weight residency, which accounted for 3.8–19.4 GiB outside
  PyTorch's allocations in the logged OOMs. They do not change the token-linear
  activation peak, so the guard's limits still apply.

## Local provider (run cloud jobs on this PC)

The desktop can register this machine's ComfyUI as a **`local` provider on the
user's cloud FlyPic account**. It is a pull worker: it makes outbound calls only.
The worker registers, sends a heartbeat every 15 s and long-polls for jobs. For
each job it fetches the inputs, renders on local ComfyUI through the normal local
job manager, streams progress, uploads the output and reports the result. When
ComfyUI is down it reports `unavailable`, and it deregisters when the app quits.
The full JSON contract is in **[LOCAL_PROVIDER_PROTOCOL.md](LOCAL_PROVIDER_PROTOCOL.md)**.

- Code: `src/lib/local-provider/` (protocol, cloud client, worker, ComfyUI runtime, service).
- Desktop route: `/api/local/provider`, loopback only. It handles connect, start, stop and disconnect.
- Auth: the user's FlyPic API token (`fp_live_…`, the same token "Connect FlyPic" on `/mcp` issues).
  It is saved in `setup.json` (mode 600) or supplied as `FLYPIC_CLOUD_TOKEN` in `flypic.env`.
  `FLYPIC_CLOUD_URL` overrides the cloud origin.
- Auto-start: `instrumentation.ts` resumes the worker on launch once a token is saved.
  Electron's quit handler posts `{action:"stop"}` so the worker deregisters before the server exits.
- Tests: `src/lib/local-provider/__tests__/worker.test.ts` runs against a mock cloud and a mock
  ComfyUI over HTTP and WebSocket, including one Motion Swap job through the real runtime.

## Build and release

Prerequisites: Node 20+, pnpm (or npm), `git`.

```bash
pnpm install                 # app dependencies
pnpm desktop:install         # Electron + electron-builder (own node_modules under electron/)

pnpm desktop:dev             # Electron window on a desktop-mode `next dev`
pnpm test:desktop            # mocked unit checks (no network, no real files)
pnpm desktop:typecheck       # tsc, failing only on desktop files (+ the Electron shell)
pnpm desktop:verify-manifest # HEAD-check every download URL, size and sha256 (needs network)

pnpm desktop:build           # installer for this OS → dist-desktop/
pnpm desktop:build --dir     # unpacked app only (quick smoke test)
pnpm desktop:build --local-only   # no cloud sign-in baked in (pure offline app)
pnpm desktop:build --win | --mac | --linux   # --win also works on Linux (Wine)
```

`desktop:build` = `prisma generate` → `next build` (standalone,
`FLYPIC_DESKTOP_BUILD=1`) → stage the server (adds `.next/static` + `public`,
**deletes `.env*`**, and fails if any secret value from the project's `.env` files
is found in the staged files) → bundle `electron/main.ts` + `preload.ts` →
`electron-builder`.

Useful env: `FLYPIC_DESKTOP_OUT` (output folder), `FLYPIC_SKIP_PRISMA_GENERATE=1`
(git worktrees that share `node_modules` with another checkout).

**Cloud-enabled vs local-only.** `NEXT_PUBLIC_*` values are baked in at build
time. With `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` present the app includes sign-in and
the *Cloud Studio* link; the server-side keys (`CLERK_SECRET_KEY`, `DATABASE_URL`,
…) must then be supplied at run time (environment or `<userData>/flypic.env`) —
they are never packaged. `--local-only` builds an app with no cloud at all.

**Windows from Linux.** `pnpm desktop:build --win` works on a Linux host with Wine
installed. The staged server's native modules are this machine's, so for `--win` on a
non-Windows host the build swaps them: every `@img/sharp-linux*` package becomes
`@img/sharp-win32-x64` (same version, via `npm pack`), and Prisma's
`libquery_engine-*.so.node` becomes `query_engine-windows.dll.node` (same engine hash,
from binaries.prisma.sh). Any other Linux native left in the tree fails the build.

**macOS needs a Mac.** On a Mac (Node 20+, pnpm, Xcode command-line tools):

```bash
pnpm install && pnpm desktop:install
pnpm desktop:build --mac --local-only        # → dist-desktop/FlyPic-<version>-mac-<arch>.dmg
# signed + notarized: export CSC_LINK, CSC_KEY_PASSWORD, APPLE_ID,
# APPLE_APP_SPECIFIC_PASSWORD, APPLE_TEAM_ID and set mac.notarize: true first.
```

**Build each OS on that OS** for releases (or a CI matrix: `ubuntu-latest`, `windows-latest`,
`macos-latest`). electron-builder cannot produce a signed `.dmg` off macOS.

### Release checklist

1. `pnpm test:desktop` and `npx tsx scripts/desktop/verify-manifest.mts` are green.
2. Bump `version` in `electron/package.json`.
3. Build on each OS with the signing environment set (below).
4. Install each artifact on a clean machine: first launch → wizard; second launch →
   Local Studio; *Help → Open logs* works.
5. Upload the artifacts. Nothing in this repo publishes them.

### Downloads (Pro only, private bucket)

FlyPic Desktop is a Pro feature and the lock is server-side:

- Installers live in the **private** Tigris bucket `flypic-desktop-releases`
  (`DESKTOP_RELEASES_BUCKET`) under `desktop/<channel>/<version>/`. Anonymous GETs
  return 403. The app's existing Tigris credentials read it; nothing new to configure.
- `GET /api/desktop/downloads` (Pro) returns the manifest: labels, sizes, sha256 and
  links to `GET /api/desktop/download/<file>`, never a storage URL.
- `GET /api/desktop/download/<file>` re-checks the plan on every request
  (signed out 401, non-Pro 402 `feature_locked`, unknown file 404, more than 20 an
  hour per user 429), logs `desktop.download` to the audit log, and returns a
  presigned URL valid for 10 minutes (302, or JSON with `?format=json`).
- `/download` fetches that JSON when a button is clicked, so no reusable link ever
  reaches the browser.

Release steps: build → `sha256sum` into `SHA256SUMS.txt` →
`tsx scripts/desktop/upload-release.mts <dir>` (uploads privately, then checks that
anonymous access gets 403 and that the presigned download's sha256 matches) → bump
`DESKTOP_VERSION` + the per-file size/sha256 in `src/lib/desktop-downloads.ts` →
deploy the web app → `tsx scripts/desktop/verify-download-lock.mts`.

The old public beta page (`flypic-media…/desktop/beta/`, client-side access code)
and the public 0.1.0-beta.1 objects were retired with 0.1.0-beta.2; beta.1 is
archived in the private bucket.

### Ubuntu 24.04 (AppImage + .deb)

These are the same fixes Robovoice Desktop uses. `electron/scripts/appimage-finalize.mjs`
runs automatically after `--linux` builds:

- It swaps electron-builder's libfuse2 runtime for the static type-2 runtime (pinned by
  sha256), so no `libfuse2` is needed.
- It installs `electron/build/appimage/AppRun`. That script adds `--no-sandbox` only when
  neither the user-namespace sandbox nor the setuid helper can work.

The `.deb` uses `electron/build/linux/after-install.tpl`. That script makes `chrome-sandbox`
root:root 4755 and, where AppArmor 4 is present, installs a `userns` profile for
`/opt/FlyPic/flypic`.

## What the owner still has to provide

| Item | Where it goes |
|---|---|
| **Windows code-signing certificate** (OV/EV, or Azure Trusted Signing) | `CSC_LINK` + `CSC_KEY_PASSWORD` in the Windows build environment. Unsigned installers show SmartScreen warnings. |
| **Apple Developer ID Application certificate + notarization credentials** | `CSC_LINK`, `CSC_KEY_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`; then set `mac.notarize: true` in `electron/electron-builder.yml`. Un-notarized apps are blocked by Gatekeeper. |
| **Auto-update feed URL** | `publish:` in `electron/electron-builder.yml` (currently `null`), add `electron-updater`, finish `electron/auto-update.ts`. Only a stub exists. |
| **FLUX.2 Klein access** | The model repo is gated on Hugging Face. Either each user accepts the licence and pastes their own token in the wizard (implemented), or FlyPic hosts a redistributable copy and the manifest points at it. Check the licence terms before redistributing. |
| **Krea 2 Turbo model URL** | No public URL is known for the exact file the app loads (see VERIFY below). Until one is supplied the wizard shows Krea 2 as "Not available yet". |
| **Civitai API key** (only if a Civitai-hosted file is added) | Supported by the installer (`civitai` token); nothing in the manifest needs it today. |
| **Cloud keys for a cloud-enabled build** (optional) | Clerk + database + Blob keys as described above. |
| **Final app icon** | `electron/build/icon.png` is rendered from `src/app/icon.svg`; replace with final 1024×1024 art (and `.icns`/`.ico` if desired). |

## Open `// VERIFY:` items

| # | Where | What to confirm |
|---|---|---|
| 1 | `requirements.ts` → `krea2-unet` | **No source URL.** `krea2_turbo_fp8.safetensors` (12,900,096,996 bytes, sha256 `2d352350…30f64e` on the reference machine) is not in `Comfy-Org/Krea-2`, which only has `krea2_turbo_fp8_scaled.safetensors` (13,141,730,784 bytes). Supply the URL, or switch `KREA2_MODEL_FILES.unet` to the `_scaled` file and re-test. |
| 2 | `requirements.ts` → `klein-unet` | Gated repo (`black-forest-labs/FLUX.2-klein-base-9b-fp8`, HTTP 401 without a token). The sha256 is the reference machine's copy and was **not** compared with the remote file. Run `HF_TOKEN=… npx tsx scripts/desktop/verify-manifest.mts`. |
| 3 | `requirements.ts` → `sdxl-lora-pixel-art` | The tested local file (`pixel-art-xl-v1.1.safetensors`, sha256 `bbf3d8de…5de274`) differs from the Hugging Face file the manifest downloads (`nerijs/pixel-art-xl`, same size, sha256 `4234637c…53eef7`). Confirm it renders the same or point at the tested file. |
| 4 | `requirements.ts` → `node-videohelpersuite` | Installs the tip of `main` (reference machine: commit `4d907bee`). Pin a tag/commit for releases. |
| 5 | `requirements.ts` → `node-rtx-simple` | Tip of `main` (reference: `6ab989dc`); NVIDIA RTX only, optional. |
| 6 | `electron/electron-builder.yml` → `publish` | The real auto-update feed URL. |
| 7 | `motion-swap/spec.ts` → `MOTION_SWAP_FILES.unet` | `minimax_h3_ref2va_pruned_int8_convrot.safetensors` (the Ref2VA build on the reference machine). Confirm SOTAI's UNETLoader (#463) loads the same Ref2VA precision. |
| 8 | `motion-swap/spec.ts` → defaults | 20 steps / `res_multistep` / `simple`, no turbo LoRA, no `MiniMaxH3SigmaShift` (none in RunComfy's model group). Resolution presets 0.4 / 0.5 / 0.9 MP (0.9 = SOTAI's H3 all-in-one value). Not yet timed or VRAM-checked with SAM3 + H3 in one prompt. |
| 9 | `workflows/motion-swap.minimax-h3.json` → ids 504, 520–522, 517 | FlyPic-chosen ids for the SAM3 loader, the reference LoadImages and the prompt (RunComfy doesn't publish them). RunComfy's second `GetVideoComponents` (#505) and `easy showAnything` (#515) are omitted. |
| 10 | `workflows/motion-swap.minimax-h3.json` → `ImageCompositeMasked` (#454) | Direction: here the SAM3 silhouette is painted over the performer (scene kept). If SOTAI cuts the performer out onto a plain canvas instead, swap `destination`/`source`. Also: `ImageScaleToTotalPixels` (#456) megapixels/method. |
| 11 | `workflows/motion-swap.minimax-h3.json` → video nodes | `Video Slice` node_id has a space (checked in comfy_extras/nodes_video.py). `GetVideoComponents` does not resample to 24 fps, but H3 expects 24 fps reference frames, so a 30/60 fps clip needs checking. The `SaveVideo` API keys are `format: "mp4"`, `format.codec: "h264"` (DynamicCombo flattening). |
| 12 | `workflows/motion-swap.minimax-h3.json` → `SAM3_Detect` | Per-frame detection over the clip batch (not `SAM3_VideoTrack`). Confirm the mask is stable frame to frame and matches SOTAI. |
| 13 | `local-provider/service.ts` → `DEFAULT_CLOUD_URL` | `https://flypic.ai` is assumed to be the production origin that will serve `/api/providers/local/*`. |
| 14 | Source video | SOTAI's "MiniMax H3 Character Replacement" (`Ff-_9m32Qq0`) + RunComfy `sam3-ref2va`. The graph was rebuilt from RunComfy's published node list and ComfyUI's own node schemas and blueprints; SOTAI's exact JSON has not been diffed against it. |

Everything else in the manifest (all five MiniMax H3 files, Krea 2 text encoder /
VAE / nine style LoRAs, FLUX.2 Klein text encoder / VAE / pixel-art LoRA, SDXL
base, both ESRGAN upscalers, both SeedVR2 files) was checked on 2026-10-02: the
URL answers, and size + sha256 match Hugging Face's `X-Linked-Size` /
`X-Linked-ETag`.

Motion Swap's only new download, SAM 3.1 Multiplex (1,745,546,848 bytes, sha256
`9ba99c92…68eb03`), was read from the Hugging Face tree API on 2026-10-04
(metadata only). The four H3 files are the entries checked on 2026-10-02 above.

## Troubleshooting

- **The wizard can't find ComfyUI but it is installed** — open ComfyUI and press
  *Check again*, or use "I already have ComfyUI somewhere else". Advanced:
  `FLYPIC_COMFYUI_PATH=/path/to/ComfyUI` or `COMFYUI_URL=http://127.0.0.1:8188`
  in `flypic.env`.
- **A model stays "missing" after setup** — the file is on disk but ComfyUI was
  closed, or it needs a restart. Open/restart ComfyUI, then Settings → Repair.
- **"Cloud features off"** — the build has no cloud keys. That is the offline app
  working as designed.
- **The AppImage won't start: "FUSE" error** — Ubuntu 22.04+ ships without
  `libfuse2`. Either `sudo apt install libfuse2`, or run it with
  `--appimage-extract-and-run`.
- **The AppImage exits with a sandbox error** — some distros (Ubuntu 24.04+) block
  unprivileged user namespaces for AppImages. Run with `--no-sandbox`, or install
  an AppArmor profile for it. (A `.deb` target avoids both AppImage issues; add
  `deb` under `linux.target` in `electron/electron-builder.yml` if wanted.)
- **Dev server shows a blank wizard on `127.0.0.1`** — Next's dev server only
  serves its dev assets to `localhost`; `desktop:dev` already uses `localhost`.
  The packaged app is not affected.

# FlyPic Desktop (local ComfyUI) — production + assisted setup

**Repo:** this one (`flypic-local-comfyui`, app `nanocanvas`, Next.js + local ComfyUI).
**Branch:** `feat/desktop-production` off `feat/local-comfyui-minimax-h3`. Commit per
phase. Do NOT publish/sign installers or deploy (the owner handles release/signing).
No secrets in commits.

## Goal / principle
Make this a **production-ready double-click desktop app for non-technical users**.
The user installs ComfyUI themselves (e.g. ComfyUI Desktop); **FlyPic detects it and
does everything else** — downloads the required models, installs the required custom
nodes, imports FlyPic's workflows, and verifies it all works — driven entirely by the
FlyPic UI with friendly, non-technical copy and live progress. Reuse the existing
`src/lib/local-models/*`, the local API routes, and the GPU-status hooks; extend, do
not rebuild them.

## Phase A — Requirements manifest + ComfyUI detection + installer engine (Node-side)
- **Requirements manifest** (`src/lib/local-models/requirements.ts`, extend the existing
  registry): a declarative list of everything FlyPic needs — for each item: `kind`
  (`checkpoint|vae|lora|upscaler|clip|controlnet|custom_node|workflow`), `filename`,
  `targetSubdir` (e.g. `models/checkpoints`, `models/loras`, `custom_nodes`,
  `user/default/workflows`), `source` URL (HuggingFace / Civitai / GitHub), optional
  `sha256`, `sizeBytes`, the FlyPic `feature` it powers, and `gpuTier` hints (so a
  low-VRAM machine gets the lighter variant). Seed it from the models/workflows the
  app already references (grep `src/lib/local-models`, the local routes, and any
  workflow JSON in the repo). Mark unknown URLs/hashes with `// VERIFY:`.
- **Detector** (`src/lib/local-models/comfy-detect.ts`): find ComfyUI by (1) probing a
  running server at `http://127.0.0.1:8188` (`/system_stats`, `/object_info`), and
  (2) scanning common install dirs per-OS incl. **ComfyUI Desktop** locations
  (win: `%APPDATA%`/ProgramFiles, mac: `~/Library/Application Support`/`/Applications`,
  linux: `~/.config`/`~/ComfyUI`). Return `{ found, path, version, running, apiBase }`.
  Robust: never throw to the caller, return a typed result.
- **Installer engine** (`src/lib/local-models/installer.ts`, Node-only): given manifest
  + detected ComfyUI path, (1) download missing models with **resume + progress +
  sha256 verify** into the correct subdir, (2) install missing custom nodes (git clone,
  or via ComfyUI-Manager API if present) and their pip requirements, (3) copy FlyPic
  workflows into the workflows dir, (4) trigger a ComfyUI refresh and re-read
  `/object_info` to confirm nodes loaded. **Idempotent** (skip present + checksum-ok),
  retried, cancellable, emits granular progress events. Never download in unit tests.

## Phase B — Assisted first-run setup wizard (the "FlyPic does the rest" UX)
- A friendly first-run flow (new component + `src/app/api/local/setup/*` routes that run
  the engine server-side and stream progress the same way existing local routes do):
  1. **Detect** → if ComfyUI not found: clear, non-technical instructions + a button
     linking to the ComfyUI Desktop download, and a **Re-check** button.
  2. Once found: a **checklist** of what FlyPic will set up (models / nodes / workflows,
     with total download size and per-item status: present / will download), adapted to
     the detected GPU tier (reuse `useLocalGpuStatus` / `LocalGpuPill`).
  3. One **"Set everything up"** button → live progress (per-item %, overall %, speed,
     current step) → success screen → launches the Studio.
  - Re-runnable from Settings; shows "X installed / Y missing" and a Repair action.
  - Persist setup state + the ComfyUI path (so later launches skip the wizard).

## Phase C — Electron desktop shell + packaging
- Add Electron (`electron/main.ts`, `electron/preload.ts`): on launch, start the Next.js
  **standalone** production server on a free localhost port, wait until ready, open a
  BrowserWindow to it; graceful shutdown of the Next process on quit. The installer
  engine runs in the Next API (Node) context (already server-side) — keep one execution
  path, don't duplicate it in the renderer. Expose only what's needed via a minimal
  `preload` (no `nodeIntegration` in the renderer).
- **Packaging** with `electron-builder`: targets win `nsis`, mac `dmg`, linux
  `AppImage`; productName "FlyPic", app icon, `userData` for config/logs, auto-update
  **config stub only** (no live feed wired). Scripts: `desktop:dev`, `desktop:build`.
  Ensure the packaged app bundles the Next standalone build + a node runtime and boots
  offline-first (local ComfyUI only; the desktop app must not require cloud API keys to
  run — gate any cloud-only feature cleanly when offline).
- First launch opens the setup wizard; subsequent launches go straight to Studio.
- Production hardening: structured logging to `userData/logs`, user-facing error dialogs
  (ComfyUI down, download failed, disk full), a "Open logs" affordance.

## Verify before finishing
- `npx tsc --noEmit` clean (scope to changed files if the base branch isn't clean).
- `pnpm build` (next build) green.
- `pnpm desktop:build` produces at least a **Linux AppImage** locally (or a clear
  dry-run note if a step needs signing/network it can't do here).
- Unit tests with a **mocked** ComfyUI (HTTP + fs mocked — never fetch real models):
  detector result shapes, installer idempotency/skip-on-checksum, manifest validity.
- `docs/DESKTOP.md`: the user flow, supported OS, the requirements manifest format and
  how to add a model/node/workflow, and the build/release steps.

## Final report must list
Branch, commits per phase, files touched, what's verified (tsc/build/AppImage/tests),
every `// VERIFY:` (esp. model/node source URLs + sha256), and exactly what the OWNER
must still provide: code-signing certs (win/mac), the auto-update feed URL, and any
model host that needs an auth token (e.g. gated HuggingFace repos / Civitai API key).

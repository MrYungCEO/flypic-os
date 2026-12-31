# Wiring the local image models into `UnifiedStudio.tsx`

The local image models (Krea 2 Turbo, FLUX.2 Klein 9B, SDXL — see
[LOCAL_MODELS.md → Local image models](LOCAL_MODELS.md#local-image-models))
ship as self-contained pieces. `UnifiedStudio.tsx` only needs to mount the
panel and route **Create** to the local job. Everything below uses public
exports:

| Piece | Export |
|---|---|
| State hook | `useLocalImage(modelId)` from `src/components/local/useLocalImage.ts` → `LocalImageControls` |
| Dock panel | `LocalImagePanel` from `src/components/local/LocalImagePanel.tsx` (it opens `LocalImageQualityPanel` itself) |
| Job runner | `runLocalGeneration`, `followLocalJob`, `cancelLocalJob` from `src/lib/local-models/client-runner.ts` (unchanged API; `job.result.images` lists every image of a batch) |
| Model check | `isLocalProvider(model.provider)` (`src/lib/local-models/shared.ts`) or `isLocalImageModelId(modelId)` (`src/lib/local-models/image/catalog.ts`) |

> **Status (2026-09-10, re-read just now):** the GPU-pill agent has already
> wired steps 1–5 below into `UnifiedStudio.tsx` (`isLocalImage`, `li`,
> `handleLocalImageGeneration`, `<LocalImagePanel …>`, Create-button gating).
> It type-checks against these APIs; the only `tsc` errors in the file are the
> 5 pre-existing, unrelated ones. What's left is the **"Remaining gaps"**
> section and the checklist at the end.

## 1. Imports

```tsx
import { LocalImagePanel } from './local/LocalImagePanel';
import { useLocalImage } from './local/useLocalImage';
import { cancelLocalJob, followLocalJob, runLocalGeneration, type LocalJobView } from '@/lib/local-models/client-runner';
import { isLocalProvider } from '@/lib/local-models/shared';
```

## 2. State (next to `const h3 = useMiniMaxH3()`)

```tsx
// Local (ComfyUI) image models — Krea 2 / FLUX.2 Klein / SDXL, on the Create + Edit tabs
const isLocalImage = (mode === 'image' || mode === 'edit') && isLocalProvider(selectedModel?.provider);
const li = useLocalImage(isLocalImage ? selectedModel?.modelId : null);
const isLocalJob = isLocalVideo || isLocalImage;

// The Edit tab edits the studio's source image, so the local panel runs in edit mode there.
const { active: liActive, mode: liMode, setMode: setLiMode } = li;
useEffect(() => {
    if (mode === 'edit' && liActive && liMode !== 'edit') setLiMode('edit');
}, [mode, liActive, liMode, setLiMode]);
```

- Call `useLocalImage` unconditionally. With a non-local model id it's inert
  (`li.active === false`), and it keeps per-model settings in
  `localStorage["flypic_local_image_settings"]`.
- `/api/models?type=image` already returns the three models with
  `provider: "local-comfyui"` and `creditCost: 0`, so the existing model loader
  and selector list them. The existing "prefer the local model" logic in
  `loadModels` now also applies in image mode; see gap 5.

## 3. Render the panel in the dock (right after the `MiniMaxH3Panel` block)

```tsx
{isLocalImage && (
    <LocalImagePanel
        li={li}
        theme={theme}
        aspectRatio={aspectRatio}
        batchSize={mode === 'edit' ? 1 : batchSize}   // see gap 4
        disabled={isGenerating}
        onAspectRatioChange={setAspectRatio}          // enables "Match image shape" in edit mode
    />
)}
```

The panel takes aspect and batch from the studio's own quick-bar controls
(1:1 / 16:9 / 9:16 / 4:3 / 3:4, batch 1–4). It never changes them, except
through `onAspectRatioChange` when the user clicks **Match image shape**.

## 4. Route Create to the local job

Put a shared runner next to `handleLocalVideoGeneration`:

```tsx
/** Krea 2 / FLUX.2 Klein / SDXL on the local GPU — same gallery flow as the cloud image path. */
const handleLocalImageGeneration = async (
    finalPrompt: string,
    type: 'generate' | 'edit',
    studioImages: (string | null | undefined)[],
) => {
    const modelId = selectedModel?.modelId;
    if (!modelId) return;
    setLocalJob(null);
    // Validates + uploads any studio image URLs; throws LocalGenerationError with a plain message.
    const request = await li.buildRequest({
        prompt: finalPrompt,
        aspectRatio,
        batchSize: type === 'edit' ? 1 : batchSize,
        studioImages,   // used only when the panel is in edit mode (appended after the panel's own images)
    });
    const job = await runLocalGeneration({
        modelId,
        request,
        onUpdate: (j) => {
            if (localJobIdRef.current !== j.id) refreshLocalGpuStatus();
            localJobIdRef.current = j.id;
            setLocalJob(j);
            li.rememberSeed(j.seed);          // powers "Reuse last"
        },
    });
    const urls = job.result?.images?.map(i => i.url) ?? (job.result ? [job.result.url] : []);
    const now = Date.now();
    const results: GeneratedImage[] = urls.map((url, index) => ({ id: `local-${now}-${index}`, url, prompt: finalPrompt, timestamp: now, type }));
    if (results.length) {
        setSelectedIndex(0);
        setNewImageIds(results.map(r => r.id));
        results.forEach(img => onImageGenerated(img));
        setRefreshGridTrigger(prev => prev + 1);
        setTimeout(() => setNewImageIds([]), 3000);
    }
};
```

Call it from both handlers, **before** the cloud call:

- `handleImageGeneration`, after `finalPrompt` (camera angle, characters,
  enhancement) and `allReferenceImages` are built:
  `if (isLocalImage) { await handleLocalImageGeneration(finalPrompt, 'generate', allReferenceImages); return; }`
- `handleEditGeneration`, after `editPrompt`:
  `if (isLocalImage) { await handleLocalImageGeneration(editPrompt, 'edit', [imageToEdit, ...referenceImages]); return; }`
  (`buildRequest` de-duplicates the URLs.)

The existing `handleGenerate` `catch` already shows `err.local` messages
verbatim, and its `finally` clears `localJob` / `localJobIdRef`. Nothing else
is needed there.

## 5. Progress, Create button, cost label

- **Progress overlay.** Show `LocalProgressOverlay` for image jobs too:
  `{isGenerating && isLocalJob && (<LocalProgressOverlay job={localJob} onCancel={localJob ? handleCancelLocal : undefined} />)}`
  and `{isGenerating && !isLocalJob && (…cloud overlay…)}`. Image jobs report
  the same stages (Loading → Reading the prompt → Generating · step n/N →
  Decoding image → Saving) and the same timing fields.
- **Create button.** Add `|| (isLocalImage && li.uploading)` to `disabled`, so
  it waits for edit images to finish uploading.
- **Cost label.** Treat `isLocalJob` like local video: show "Free · local GPU"
  instead of `baseCost * batchSize`. The server never charges credits for
  `/api/generate/local`.

## Remaining gaps (not wired yet — suggested fixes)

1. **Edit tab needs a studio source image, even when the panel has images.**
   `handleEditGeneration` returns early with "Please select a source image to
   edit" before the local branch runs. Let the panel's tray count:

   ```tsx
   if (!sourceImage && referenceImages.length === 0 && !(isLocalImage && li.images.length > 0)) {
       setError('Please select a source image to edit');
       return;
   }
   const imageToEdit = sourceImage || referenceImages[0];   // may be undefined for a panel-only edit — buildRequest ignores empty entries
   ```

2. **Create tab + reference images while the panel is in Text mode.** In
   `t2i` mode `buildRequest` ignores `studioImages` (text → image takes no
   images), so studio reference images are silently unused. Either switch the
   panel to edit mode when references are present:

   ```tsx
   useEffect(() => {
       if (mode === 'image' && liActive && referenceImages.length > 0 && liMode === 't2i') setLiMode('edit');
   }, [mode, liActive, referenceImages.length, liMode, setLiMode]);
   ```

   or show a hint near the reference strip ("Local Text mode ignores
   references — switch the Local bar to Edit").

3. **Reload mid-render re-attaches video jobs only.** The resume effect is
   gated on `isLocalVideo`, and `showLocalResult` writes `setVideoUrl`. For
   image jobs:
   - gate the effect on `isLocalJob`;
   - branch the result on the model type:
     `isLocalImageModelId(job.modelId) ? <the gallery code from step 4, using job.result.images> : showLocalResult(job)`;
   - pass `li.rememberSeed` instead of `h3.rememberSeed`.

4. **Batch read-out in the Edit tab.** The edit path sends `batchSize: 1`, but
   the panel is passed the quick-bar `batchSize`, so its "×N" read-out and
   speed estimate can overstate. Pass `batchSize={mode === 'edit' ? 1 : batchSize}`
   (as in step 3), or drop the edit batch cap: every local image model
   supports batch 1–4 in edit mode.

5. **Default model in image mode.** `loadModels` prefers a local model when the
   saved model is a stock default. With the image models listed, image mode
   now auto-selects **Krea 2 Turbo (Local)** on machines with ComfyUI. That
   mirrors the video behaviour, but it's a product decision. To keep cloud
   models as the image default, limit the preference to video:
   `const localModel = type === 'video' ? data.models?.find(m => isLocalProvider(m.provider)) : undefined;`

## Verification checklist (after wiring)

1. `/app?mode=image` → the model picker lists **Krea 2 Turbo (Local)**,
   **FLUX.2 Klein 9B (Local)** and **SDXL 1.0 (Local)** in the local section,
   priced "Free".
2. Pick Krea 2 → the Local bar shows **Text / Edit · Draft Standard Best ·
   Quality · Style**.
   - The Style list has **Vintage tarot** enabled and the other eight Krea 2
     styles disabled ("unavailable (incomplete download)").
   - Editing any quality field turns the button into **Custom**.
3. **Create** (Draft, 1:1, batch 2) → the progress card shows steps → 2 images
   appear in the gallery → 2 private `Generation` rows (`type: image`,
   `creditsUsed: 0`) → the credit balance is unchanged.
4. **Edit tab** with a source image and Klein → a true edit, same composition.
5. SDXL → **Img2Img** with "How much to change" 40 % vs 80 % → visibly
   different amounts of change.
6. Stop ComfyUI → the local models drop out of the picker (on the next
   `/api/models` fetch; status is cached for 20 s).

Headless reference harness (bundles the panel outside Next, so it works even
when Clerk's dev handshake flaps): `~/flypic-local-e2e-evidence/images/ui/harness/`
(`build.mjs`, `server.cjs` on :3199 proxying `/api` to :3100) plus
`../panel-harness.cjs`.

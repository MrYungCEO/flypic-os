/**
 * SDXL 1.0 base (Local) — client-safe spec.
 *
 * Source of truth: ComfyUI's official template `image_sdxl_simple`
 * (CheckpointLoaderSimple sd_xl_base_1.0 → CLIPTextEncode ± → KSampler
 * 25 passes, cfg 7, dpmpp_2m / karras, EmptyLatentImage 1024²). Our graph runs
 * the same sampling through SamplerCustomAdvanced (CFGGuider + BasicScheduler)
 * so img2img is just BasicScheduler's denoise on a VAE-encoded start image.
 *
 * LoRAs: only pixel-art-xl-v1.1 fits SDXL (lora_unet_* keys, trained on
 * sd_xl_base_1.0). `ume_modern_pixelart.safetensors` on disk is a FLUX.1-dev
 * LoRA (diffusers transformer.* keys, 19 double / 38 single blocks, 3072 wide,
 * trigger "umempart") — it has no keys SDXL, Klein 9B or Krea 2 can load, so it
 * is deliberately not on any allowlist.
 */

import {
    LOCAL_IMAGE_BASIC_SCHEDULERS,
    LOCAL_IMAGE_SAMPLERS,
    type LocalImageModelSpec,
} from '../image/spec';

export const SDXL_MODEL_ID = 'local/sdxl-base';

export const SDXL_MODEL_FILES = {
    checkpoint: 'sd_xl_base_1.0.safetensors',
} as const;

const BACKBONE = { sampler: 'dpmpp_2m', scheduler: 'karras', cfg: 7, width: 1024, height: 1024 };

export const SDXL_SPEC: LocalImageModelSpec = {
    modelId: SDXL_MODEL_ID,
    name: 'SDXL 1.0 (Local)',
    short: 'SDXL',
    family: 'sdxl',
    description: 'Stable Diffusion XL base on your GPU — classic CFG + negative prompt, image-to-image, pixel-art style.',
    modes: [
        { id: 't2i', label: 'Text → Image', short: 'Text', description: 'Prompt only.' },
        { id: 'edit', label: 'Image → Image', short: 'Img2Img', description: 'Start from your image and redraw it towards the prompt; “How much to change” sets how far it may move.' },
    ],
    edit: { kind: 'img2img', maxImages: 1 },
    limits: { minDim: 256, maxDim: 2048, dimStep: 16, minSteps: 1, maxSteps: 60, maxBatch: 4, nativePixels: 1024 * 1024 },
    cfg: { min: 1, max: 15, step: 0.5, default: 7 },
    negativePrompt: true,
    samplers: LOCAL_IMAGE_SAMPLERS,
    samplerPicks: [
        { id: 'dpmpp_2m', label: 'Standard', hint: 'Recommended — what the official workflow uses' },
        { id: 'euler', label: 'Steady', hint: 'Simple and predictable, slightly softer' },
        { id: 'euler_ancestral', label: 'Loose', hint: 'Adds fresh noise each pass — more variety, less repeatable' },
        { id: 'dpmpp_2m_sde', label: 'Detailed', hint: 'Richer fine detail; best with 25+ passes' },
        { id: 'uni_pc', label: 'Fast-settling', hint: 'Settles quickly at low pass counts' },
    ],
    schedulers: LOCAL_IMAGE_BASIC_SCHEDULERS,
    schedulerPicks: [
        { id: 'karras', label: 'Smooth finish', hint: 'Recommended — spends more passes on fine detail' },
        { id: 'normal', label: 'Classic', hint: 'Classic spacing' },
        { id: 'simple', label: 'Even', hint: 'Evenly spaced passes' },
        { id: 'exponential', label: 'Detail-heavy', hint: 'Even more weight on the final detail passes' },
    ],
    loras: [
        {
            id: 'sdxl-pixel-art',
            label: 'Pixel art',
            hint: 'Pixel-art sprites and scenes (pixel-art-xl v1.1)',
            file: 'pixel-art-xl-v1.1.safetensors',
            bytes: 170_543_052,
            // The model card says no trigger is needed; "pixel art" steers it reliably.
            trigger: 'pixel art',
            triggerPlacement: 'prefix',
            defaultStrength: 1,
        },
    ],
    presets: {
        // 4 passes by default (Studio opens on Draft; API requests without steps fall back to Standard).
        draft: { ...BACKBONE, size: 'draft', pixels: 768 * 768, steps: 4 },
        standard: { ...BACKBONE, size: 'standard', pixels: 1024 * 1024, steps: 4 },
        best: { ...BACKBONE, size: 'best', pixels: 1024 * 1024, steps: 40 },
    },
    defaultDenoise: 0.6,
    secondsPerStepMp: 0.1,
};

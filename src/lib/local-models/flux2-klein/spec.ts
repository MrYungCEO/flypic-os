/**
 * FLUX.2 Klein 9B (Local) — client-safe spec.
 *
 * Source of truth: ComfyUI's official template `image_flux2_klein_image_edit_9b_base`
 * (which names exactly the files on this machine): UNETLoader
 * flux-2-klein-base-9b-fp8 + CLIPLoader type "flux2" on qwen_3_8b_fp8mixed
 * (ComfyUI routes Qwen3-8B + flux2 to klein_te) + VAELoader
 * full_encoder_small_decoder (a Flux.2 VAE), CFGGuider cfg 5 with an empty
 * negative, Flux2Scheduler 20 passes, euler; edit = each reference scaled to
 * 1 MP → VAEEncode → ReferenceLatent chained on both positive and negative.
 * The text-to-image template (`image_flux2_klein_text_to_image`) is the same
 * graph without the ReferenceLatent chain.
 *
 * This is the *base* (non-distilled) Klein: it needs CFG and ~20 passes.
 */

import {
    LOCAL_IMAGE_BASIC_SCHEDULERS,
    LOCAL_IMAGE_SAMPLERS,
    type LocalImageModelSpec,
} from '../image/spec';

export const FLUX2_KLEIN_MODEL_ID = 'local/flux2-klein-9b';

export const FLUX2_KLEIN_MODEL_FILES = {
    unet: 'flux-2-klein-base-9b-fp8.safetensors',
    clip: 'qwen_3_8b_fp8mixed.safetensors',
    vae: 'full_encoder_small_decoder.safetensors',
} as const;

/** Pseudo-scheduler: Flux2Scheduler (resolution-aware sigma shift) instead of BasicScheduler. */
export const FLUX2_SIZE_AWARE_SCHEDULER = 'flux2';

const BACKBONE = { sampler: 'euler', scheduler: FLUX2_SIZE_AWARE_SCHEDULER, cfg: 5, width: 1024, height: 1024 };

export const FLUX2_KLEIN_SPEC: LocalImageModelSpec = {
    modelId: FLUX2_KLEIN_MODEL_ID,
    name: 'FLUX.2 Klein 9B (Local)',
    short: 'FLUX.2 Klein',
    family: 'flux2-klein',
    description: 'FLUX.2 Klein 9B base on your GPU — strong prompt following, real CFG, and multi-reference editing (up to 4 images).',
    modes: [
        { id: 't2i', label: 'Text → Image', short: 'Text', description: 'Prompt only.' },
        { id: 'edit', label: 'Edit / Reference', short: 'Edit', description: 'Describe the change to your image, or combine up to 4 reference images.' },
    ],
    edit: { kind: 'reference', maxImages: 4 },
    limits: { minDim: 256, maxDim: 2048, dimStep: 16, minSteps: 1, maxSteps: 50, maxBatch: 4, nativePixels: 1024 * 1024 },
    cfg: { min: 1, max: 10, step: 0.5, default: 5 },
    negativePrompt: true,
    samplers: LOCAL_IMAGE_SAMPLERS,
    samplerPicks: [
        { id: 'euler', label: 'Standard', hint: 'Recommended — what the official workflow uses' },
        { id: 'res_multistep', label: 'Sharp', hint: 'A touch crisper at the same pass count' },
        { id: 'dpmpp_2m', label: 'Crisp', hint: 'Sharper edges; best with 20+ passes' },
        { id: 'er_sde', label: 'Textured', hint: 'Adds fresh noise each pass — richer texture, more variation' },
        { id: 'uni_pc', label: 'Fast-settling', hint: 'Settles quickly at low pass counts' },
    ],
    schedulers: [FLUX2_SIZE_AWARE_SCHEDULER, ...LOCAL_IMAGE_BASIC_SCHEDULERS],
    schedulerPicks: [
        { id: FLUX2_SIZE_AWARE_SCHEDULER, label: 'Size-aware', hint: 'Recommended — FLUX.2’s own schedule, tuned to the image size (Flux2Scheduler)' },
        { id: 'simple', label: 'Even', hint: 'Evenly spaced passes' },
        { id: 'beta', label: 'Smooth', hint: 'More passes at the start and end — smoother finish' },
        { id: 'normal', label: 'Classic', hint: 'Classic spacing' },
    ],
    loras: [
        {
            id: 'klein-pixel-art',
            label: 'Pixel art',
            hint: 'Retro game sprites, crisp blocky pixels (PixelArt Redmond)',
            file: '[FLUX.2.Klein]PixelArt_Redmond.safetensors',
            bytes: 165_704_480,
            // Training caption (ss_tag_frequency: "Pixel Art, PixArFK").
            trigger: 'Pixel Art, PixArFK',
            triggerPlacement: 'prefix',
            defaultStrength: 0.85,
        },
    ],
    presets: {
        draft: { ...BACKBONE, size: 'draft', pixels: 768 * 768, steps: 14 },
        standard: { ...BACKBONE, size: 'standard', pixels: 1024 * 1024, steps: 20 },
        best: { ...BACKBONE, size: 'best', pixels: 1024 * 1024, steps: 32 },
    },
    secondsPerStepMp: 0.45,
};

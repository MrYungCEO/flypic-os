/**
 * Krea 2 Turbo (Local) — client-safe spec.
 *
 * Source of truth: ComfyUI's official template `image_krea2_turbo_t2i`
 * (UNETLoader + CLIPLoader type "krea2" on Qwen3-VL-4B + qwen_image_vae,
 * 8 passes, euler / simple, CFG 1 with a zeroed negative = guidance-distilled)
 * and the local reference graph `krea2_image_edit_workflow.json`
 * (Krea2EditRebalance → BasicGuider, euler / simple, 8 passes).
 *
 * `krea2_turbo_fp8` is already the distilled turbo model: a same-seed 8-pass
 * render without any LoRA is clean, so the separate turbo LoRA isn't used
 * (the copy on disk is also an incomplete download).
 */

import {
    LOCAL_IMAGE_BASIC_SCHEDULERS,
    LOCAL_IMAGE_SAMPLERS,
    type LocalImageLora,
    type LocalImageModelSpec,
} from '../image/spec';

export const KREA2_MODEL_ID = 'local/krea2-turbo';

export const KREA2_MODEL_FILES = {
    unet: 'krea2_turbo_fp8.safetensors',
    clip: 'qwen3vl_4b_fp8_scaled.safetensors',
    vae: 'qwen_image_vae.safetensors',
} as const;

/** Every Krea 2 style LoRA file is the same rank-32 layout: 469,291,992 bytes. */
const KREA2_LORA_BYTES = 469_291_992;

/** Trigger words + strengths from the official template's "LoRA Trigger Words and Settings" note. */
const style = (id: string, label: string, hint: string, trigger: string): LocalImageLora => ({
    id: `krea2-${id}`,
    label,
    hint,
    file: `krea2_${id.replace(/-/g, '')}.safetensors`,
    bytes: KREA2_LORA_BYTES,
    trigger,
    triggerPlacement: 'suffix',
    defaultStrength: 1,
});

export const KREA2_LORAS: LocalImageLora[] = [
    style('dark-brush', 'Dark brush', 'Monochrome ink-wash painting', 'monochrome ink wash style'),
    style('dot-matrix', 'Dot matrix', 'Monochrome stippled dots', 'monochrome stippling style'),
    style('kids-drawing', 'Kid’s drawing', 'Naive, expressive crayon sketch', 'naive expressive sketch style'),
    style('neon-drip', 'Neon drip', 'Textured abstract, dripping colour', 'textured abstract style'),
    style('rainy-window', 'Rainy window', 'Seen through a wet window', 'rainy window style'),
    style('retro-anime', 'Retro anime', 'Purple-toned 80s/90s anime', 'purple retro anime style'),
    style('soft-watercolor', 'Soft watercolor', 'Art-deco watercolour', 'art deco watercolor style'),
    style('sunset-blur', 'Sunset blur', 'Ethereal motion blur', 'ethereal motion blur style'),
    style('vintage-tarot', 'Vintage tarot', 'Old tarot-card illustration', 'vintage tarot style'),
];

const BACKBONE = { sampler: 'euler', scheduler: 'simple', cfg: 1, width: 1024, height: 1024 };

export const KREA2_SPEC: LocalImageModelSpec = {
    modelId: KREA2_MODEL_ID,
    name: 'Krea 2 Turbo (Local)',
    short: 'Krea 2 Turbo',
    family: 'krea2',
    description: 'Fast photoreal and stylised images on your GPU — 8 passes, 9 style LoRAs, edit from up to 4 reference images.',
    modes: [
        { id: 't2i', label: 'Text → Image', short: 'Text', description: 'Prompt only.' },
        { id: 'edit', label: 'Edit / Reference', short: 'Edit', description: 'Describe the change; the model reads up to 4 images as references (it redraws the picture rather than editing pixels in place).' },
    ],
    edit: { kind: 'reference', maxImages: 4 },
    limits: { minDim: 256, maxDim: 2048, dimStep: 16, minSteps: 1, maxSteps: 30, maxBatch: 4, nativePixels: 1024 * 1024 },
    negativePrompt: false,
    samplers: LOCAL_IMAGE_SAMPLERS,
    samplerPicks: [
        { id: 'euler', label: 'Standard', hint: 'Recommended — what the turbo model was tuned with' },
        { id: 'res_multistep', label: 'Sharp', hint: 'A touch crisper at the same pass count' },
        { id: 'er_sde', label: 'Textured', hint: 'Adds fresh noise each pass — richer texture, more variation' },
        { id: 'dpmpp_2m', label: 'Crisp', hint: 'Sharper edges; best with 10+ passes' },
        { id: 'uni_pc', label: 'Fast-settling', hint: 'Settles quickly at low pass counts' },
    ],
    schedulers: LOCAL_IMAGE_BASIC_SCHEDULERS,
    schedulerPicks: [
        { id: 'simple', label: 'Even', hint: 'Recommended — evenly spaced passes' },
        { id: 'beta', label: 'Smooth', hint: 'More passes at the start and end — smoother finish' },
        { id: 'normal', label: 'Classic', hint: 'Classic spacing' },
        { id: 'linear_quadratic', label: 'Layout-first', hint: 'Spends early passes on composition' },
    ],
    loras: KREA2_LORAS,
    presets: {
        draft: { ...BACKBONE, size: 'draft', pixels: 768 * 768, steps: 6 },
        standard: { ...BACKBONE, size: 'standard', pixels: 1024 * 1024, steps: 8 },
        best: { ...BACKBONE, size: 'best', pixels: 1024 * 1024, steps: 12 },
    },
    refDetails: [
        { id: 'low', label: 'Light', hint: '256 px per reference — fastest, loosest match' },
        { id: 'normal', label: 'Normal', hint: '512 px per reference — recommended' },
        { id: 'high', label: 'High', hint: '1024 px per reference — closer match, slower prompt read' },
        { id: 'max', label: 'Max', hint: '1280 px per reference' },
    ],
    defaultRefDetail: 'normal',
    secondsPerStepMp: 1.1,
};

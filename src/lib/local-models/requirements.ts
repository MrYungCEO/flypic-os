/**
 * Requirements manifest — everything FlyPic needs inside the user's ComfyUI
 * (client-safe: pure data + pure helpers, no Node imports).
 *
 * The desktop setup wizard reads this list, compares it with what is on disk
 * and downloads / installs the rest (see installer.ts). Filenames come from the
 * same constants the graph builders use, so the manifest can't drift from what
 * the app actually loads.
 *
 * Provenance of the numbers below:
 *   - `sizeBytes` + `sha256` were read from Hugging Face (`X-Linked-Size` /
 *     `X-Linked-ETag`, i.e. the LFS oid) on 2026-10-02 and — where the file is on
 *     the reference machine — matched a local `sha256sum` of a copy that renders.
 *   - Anything that could not be confirmed that way carries a `// VERIFY:` note.
 *
 * To add a model / node / workflow see docs/DESKTOP.md → "Requirements manifest".
 */

import { FLUX2_KLEIN_MODEL_FILES, FLUX2_KLEIN_MODEL_ID } from './flux2-klein/spec';
import { KREA2_MODEL_FILES, KREA2_MODEL_ID } from './krea2/spec';
import { MINIMAX_H3_MODEL_FILES } from './minimax-h3/graph';
import { MINIMAX_H3_MODEL_ID } from './minimax-h3/spec';
import { MOTION_SWAP_FILES, MOTION_SWAP_MODEL_ID } from './motion-swap/spec';
import { SDXL_MODEL_FILES, SDXL_MODEL_ID } from './sdxl/spec';
import { SEEDVR2_FILES, UPSCALE_IMAGE_MODEL_ID, UPSCALE_MODELS, UPSCALE_VIDEO_MODEL_ID } from './upscale/spec';

export type RequirementKind =
    | 'checkpoint' | 'vae' | 'lora' | 'upscaler' | 'clip' | 'controlnet' | 'custom_node' | 'workflow';

/** Coarse GPU class, from total VRAM. */
export type GpuTier = 'low' | 'mid' | 'high';
export const GPU_TIERS: readonly GpuTier[] = ['low', 'mid', 'high'];

export type FeatureId =
    | 'image-sdxl' | 'image-krea2' | 'image-klein' | 'video-minimax-h3' | 'video-motion-swap' | 'upscale-image' | 'upscale-video';

export interface FeatureDef {
    id: FeatureId;
    /** Friendly, non-technical name shown in the wizard. */
    label: string;
    description: string;
    /** Lowest GPU tier this is offered to by default. */
    gpuTier: GpuTier;
    /** VRAM it needs to run comfortably (GiB) — used when the real figure is known. */
    minVramGb: number;
    /** Local model ids (registry.ts) this feature unlocks; used to verify the install. */
    modelIds: string[];
    /** Hugging Face / Civitai account needed for at least one file. */
    needsAccount?: 'huggingface' | 'civitai';
}

interface RequirementBase {
    /** Stable id (also the persisted key). */
    id: string;
    kind: RequirementKind;
    /** Friendly name for the checklist. */
    label: string;
    /** File name (models / workflows) or folder name (custom nodes). */
    filename: string;
    /** Folder inside the ComfyUI directory, forward slashes. */
    targetSubdir: string;
    /** Features that need this item. An item is installed when any of them is selected. */
    features: FeatureId[];
    /** Approximate for custom nodes; exact for models. 0 = unknown / negligible. */
    sizeBytes: number;
    /** Nice-to-have: a failure is reported but doesn't fail the feature. */
    optional?: boolean;
}

export interface ModelRequirement extends RequirementBase {
    kind: Exclude<RequirementKind, 'custom_node' | 'workflow'>;
    /** Direct download URL, or null when no public source is known yet. */
    source: string | null;
    sha256?: string;
    /** The host only serves this file to a signed-in account that accepted its licence. */
    auth?: 'huggingface' | 'civitai';
    /**
     * Detect & reuse: a copy the user already has counts as installed whatever its
     * size or checksum — it is never re-hashed, replaced or downloaded again. Only a
     * file that is missing everywhere is downloaded. Used for big weights users
     * commonly install by hand (the MiniMax H3 bundle), possibly in another precision
     * build under the same name.
     */
    reuseIfPresent?: boolean;
    /** Other folders (same rules as targetSubdir) where an existing copy also counts. */
    alsoIn?: string[];
}

export interface CustomNodeRequirement extends RequirementBase {
    kind: 'custom_node';
    /** Git repository (https). */
    source: string;
    /** Branch or tag to install. */
    ref: string;
    /** Node classes the pack registers — how we tell it actually loaded. */
    provides: string[];
}

export interface WorkflowRequirement extends RequirementBase {
    kind: 'workflow';
    /** `flypic:workflow/<modelId>` — generated from the model's own graph builder. */
    source: string;
}

export type Requirement = ModelRequirement | CustomNodeRequirement | WorkflowRequirement;

export const FEATURES: readonly FeatureDef[] = [
    {
        id: 'image-sdxl',
        label: 'Images — SDXL',
        description: 'The classic all-rounder. Runs on most graphics cards.',
        gpuTier: 'low',
        minVramGb: 8,
        modelIds: [SDXL_MODEL_ID],
    },
    {
        id: 'upscale-image',
        label: 'Make images bigger and sharper',
        description: 'Enlarge any picture up to 4K.',
        gpuTier: 'low',
        minVramGb: 6,
        modelIds: [UPSCALE_IMAGE_MODEL_ID],
    },
    {
        id: 'image-krea2',
        label: 'Images — Krea 2 Turbo',
        description: 'Fast, high-quality images with nine built-in art styles.',
        gpuTier: 'mid',
        minVramGb: 12,
        modelIds: [KREA2_MODEL_ID],
    },
    {
        id: 'image-klein',
        label: 'Images — FLUX.2 Klein',
        description: 'Great at editing and combining your own pictures.',
        gpuTier: 'mid',
        minVramGb: 12,
        modelIds: [FLUX2_KLEIN_MODEL_ID],
        needsAccount: 'huggingface',
    },
    {
        id: 'upscale-video',
        label: 'Make videos sharper (up to 4K)',
        description: 'Restores real detail in finished videos.',
        gpuTier: 'mid',
        minVramGb: 16,
        modelIds: [UPSCALE_VIDEO_MODEL_ID],
    },
    {
        id: 'video-minimax-h3',
        label: 'Video with sound — MiniMax H3',
        description: 'Text, image and reference to video, with audio. Needs a powerful graphics card.',
        gpuTier: 'high',
        minVramGb: 20,
        modelIds: [MINIMAX_H3_MODEL_ID],
    },
    {
        id: 'video-motion-swap',
        label: 'Motion Swap — put your character into any video',
        description: 'Replace the person in a clip with your own character; the motion, camera and scene stay. Uses MiniMax H3, so it needs a powerful graphics card.',
        gpuTier: 'high',
        // Same weights as MiniMax H3 (+ SAM 3.1, 1.7 GB), so the same VRAM bar.
        // VERIFY: SAM3 + H3 in one prompt — confirm ComfyUI unloads SAM3 before sampling on a 24 GB card.
        minVramGb: 20,
        modelIds: [MOTION_SWAP_MODEL_ID],
    },
];

const HF = 'https://huggingface.co';
const H3 = `${HF}/Comfy-Org/MiniMax-H3/resolve/main`;
const KREA = `${HF}/Comfy-Org/Krea-2/resolve/main`;

/** The nine Krea 2 style LoRAs (Comfy-Org/Krea-2 → loras/), all 469,291,992 bytes. */
const KREA2_STYLE_LORAS: [file: string, label: string, sha256: string][] = [
    ['krea2_darkbrush.safetensors', 'Dark brush', 'f47c4316dd93af66e0518c93b582f459571d4925b519133770c73a52cd5db7c6'],
    ['krea2_dotmatrix.safetensors', 'Dot matrix', '805aa30d863347222485b9d3ce81642dbc70a73cebc95ab57219d98b878fceec'],
    ['krea2_kidsdrawing.safetensors', 'Kid’s drawing', '8c1d45d204aeb4e34a7d9e16a7d473917592ba0048b03f4e03e037e3578ca500'],
    ['krea2_neondrip.safetensors', 'Neon drip', 'a779c14435949eabae9ce0bface4320cad6672ef3547e8489107e3498d65e871'],
    ['krea2_rainywindow.safetensors', 'Rainy window', '7063a6f15ec6112ad3c06d79097b2a30a3ea7d9072821cb36021010d55989fe5'],
    ['krea2_retroanime.safetensors', 'Retro anime', 'ca42107783d9e517c5d62cb9a9db9ab2ba4887d90e9dad97a9d1a7fe6ff14c56'],
    ['krea2_softwatercolor.safetensors', 'Soft watercolor', '3805e8655f19fbcac116542685e3f78f3a642e8fbfb857b5352bb32a4b3d445a'],
    ['krea2_sunsetblur.safetensors', 'Sunset blur', '194abdd531ca190d32799f26ab5bab634aa5ba3f07b7a60ffb282657db8bf3a0'],
    ['krea2_vintagetarot.safetensors', 'Vintage tarot', '8cca96c56658fb3ac5269f9ef2245bd07cbf1b7a189f517c8763470bb1385f9f'],
];

const workflow = (modelId: string, name: string, feature: FeatureId): WorkflowRequirement => ({
    id: `workflow:${modelId}`,
    kind: 'workflow',
    label: `Workflow — ${name}`,
    filename: `FlyPic - ${name}.json`,
    targetSubdir: 'user/default/workflows/FlyPic',
    source: `flypic:workflow/${modelId}`,
    sizeBytes: 0,
    features: [feature],
    optional: true,
});

export const REQUIREMENTS: readonly Requirement[] = [
    // ── SDXL ────────────────────────────────────────────────────────────────
    {
        id: 'sdxl-checkpoint',
        kind: 'checkpoint',
        label: 'SDXL image model',
        filename: SDXL_MODEL_FILES.checkpoint,
        targetSubdir: 'models/checkpoints',
        source: `${HF}/stabilityai/stable-diffusion-xl-base-1.0/resolve/main/sd_xl_base_1.0.safetensors`,
        sha256: '31e35c80fc4829d14f90153f4c74cd59c90b779f6afe05a74cd6120b893f7e5b',
        sizeBytes: 6_938_078_334,
        features: ['image-sdxl'],
    },
    {
        id: 'sdxl-lora-pixel-art',
        kind: 'lora',
        label: 'Pixel art style (SDXL)',
        filename: 'pixel-art-xl-v1.1.safetensors',
        targetSubdir: 'models/loras',
        // VERIFY: the copy FlyPic was tested with (sha256 bbf3d8de…5de274) came from elsewhere
        // (likely Civitai, "v1.1"). This Hugging Face file has the same size but a different
        // hash — confirm it renders the same, or point `source` at the tested file.
        source: `${HF}/nerijs/pixel-art-xl/resolve/main/pixel-art-xl.safetensors`,
        sha256: '4234637cb80c998f41e348e6a6cb6bc20d8d038b2b0f256b6129b3b5e353eef7',
        sizeBytes: 170_543_052,
        features: ['image-sdxl'],
        optional: true,
    },

    // ── Krea 2 Turbo ────────────────────────────────────────────────────────
    {
        id: 'krea2-unet',
        kind: 'checkpoint',
        label: 'Krea 2 Turbo image model',
        filename: KREA2_MODEL_FILES.unet,
        targetSubdir: 'models/diffusion_models',
        // VERIFY: no public URL found for `krea2_turbo_fp8.safetensors`. Comfy-Org/Krea-2 only
        // publishes `krea2_turbo_fp8_scaled.safetensors` (13,141,730,784 bytes, a different
        // file). Either supply the URL of this exact file, or switch KREA2_MODEL_FILES.unet to
        // the `_scaled` build and re-test. Size + sha256 below are the reference machine's copy.
        source: null,
        sha256: '2d3523507c59df965e5d4ec9a1b9b4591297a50c058915c36fb29d124d30f64e',
        sizeBytes: 12_900_096_996,
        features: ['image-krea2'],
    },
    {
        id: 'krea2-clip',
        kind: 'clip',
        label: 'Krea 2 text reader',
        filename: KREA2_MODEL_FILES.clip,
        targetSubdir: 'models/text_encoders',
        source: `${KREA}/text_encoders/qwen3vl_4b_fp8_scaled.safetensors`,
        sha256: '54bd5144df0bbc25dd6ccadfcb826b521445a1b06ae5a42570bdd2974ca87094',
        sizeBytes: 5_242_467_968,
        features: ['image-krea2'],
    },
    {
        id: 'krea2-vae',
        kind: 'vae',
        label: 'Krea 2 image decoder',
        filename: KREA2_MODEL_FILES.vae,
        targetSubdir: 'models/vae',
        source: `${KREA}/vae/qwen_image_vae.safetensors`,
        sha256: 'a70580f0213e67967ee9c95f05bb400e8fb08307e017a924bf3441223e023d1f',
        sizeBytes: 253_806_246,
        features: ['image-krea2'],
    },
    ...KREA2_STYLE_LORAS.map(([filename, label, sha256]): ModelRequirement => ({
        id: `krea2-lora-${filename.replace(/^krea2_|\.safetensors$/g, '')}`,
        kind: 'lora',
        label: `${label} style (Krea 2)`,
        filename,
        targetSubdir: 'models/loras',
        source: `${KREA}/loras/${filename}`,
        sha256,
        sizeBytes: 469_291_992,
        features: ['image-krea2'],
        optional: true,
    })),

    // ── FLUX.2 Klein 9B ─────────────────────────────────────────────────────
    {
        id: 'klein-unet',
        kind: 'checkpoint',
        label: 'FLUX.2 Klein image model',
        filename: FLUX2_KLEIN_MODEL_FILES.unet,
        targetSubdir: 'models/diffusion_models',
        // Gated repo (HTTP 401 without a token): the user must accept the licence on
        // huggingface.co and give FlyPic an access token.
        // VERIFY: sha256 is the reference machine's copy — it could not be compared with the
        // gated remote file without a token.
        source: `${HF}/black-forest-labs/FLUX.2-klein-base-9b-fp8/resolve/main/flux-2-klein-base-9b-fp8.safetensors`,
        sha256: 'a9f5028c24a7a96f4f45beb883aad287d9bccc246227a6803edc898ddda42cf4',
        sizeBytes: 9_567_278_472,
        auth: 'huggingface',
        features: ['image-klein'],
    },
    {
        id: 'klein-clip',
        kind: 'clip',
        label: 'FLUX.2 Klein text reader',
        filename: FLUX2_KLEIN_MODEL_FILES.clip,
        targetSubdir: 'models/text_encoders',
        source: `${HF}/Comfy-Org/Flux-2-Klein-9B/resolve/main/split_files/text_encoders/qwen_3_8b_fp8mixed.safetensors`,
        sha256: 'abad16806e0cbabc54e0325d6565847443fe396d5f0be38bb3cd3fe75a1201d6',
        sizeBytes: 8_664_848_742,
        features: ['image-klein'],
    },
    {
        id: 'klein-vae',
        kind: 'vae',
        label: 'FLUX.2 Klein image decoder',
        filename: FLUX2_KLEIN_MODEL_FILES.vae,
        targetSubdir: 'models/vae',
        source: `${HF}/black-forest-labs/FLUX.2-small-decoder/resolve/main/full_encoder_small_decoder.safetensors`,
        sha256: 'ea4273f02d1fafbf8e1d1c2cf6018ed8748652eb0bf34f2dd91171f16f15ab62',
        sizeBytes: 249_519_092,
        features: ['image-klein'],
    },
    {
        id: 'klein-lora-pixel-art',
        kind: 'lora',
        label: 'Pixel art style (FLUX.2 Klein)',
        filename: '[FLUX.2.Klein]PixelArt_Redmond.safetensors',
        targetSubdir: 'models/loras',
        source: `${HF}/artificialguybr/PIXELART-REDMOND-FLUXKLEIN9B/resolve/main/%5BFLUX.2.Klein%5DPixelArt_Redmond.safetensors`,
        sha256: 'f7e4fdead5391dea3df8bb03a75b8607c13902bf0b3655bd738a63cf7d7803cb',
        sizeBytes: 165_704_480,
        features: ['image-klein'],
        optional: true,
    },

    // ── MiniMax H3 (video + audio) ──────────────────────────────────────────
    // Shared by "MiniMax H3 (Local)" and Motion Swap. Detect & reuse: these are usually
    // already installed (by hand or by ComfyUI's own blueprints), so an existing copy is
    // used as is and never re-downloaded; only a missing file is fetched.
    {
        id: 'h3-unet',
        kind: 'checkpoint',
        label: 'MiniMax H3 video model',
        filename: MINIMAX_H3_MODEL_FILES.unet,
        targetSubdir: 'models/diffusion_models',
        source: `${H3}/diffusion_models/minimax_h3_ref2va_pruned_int8_convrot.safetensors`,
        sha256: '9255f52b6677845ad238f20dfaafa94727053694127ab7f255c048f0f9365779',
        sizeBytes: 20_970_379_616,
        features: ['video-minimax-h3', 'video-motion-swap'],
        reuseIfPresent: true,
        alsoIn: ['models/unet'],
    },
    {
        id: 'h3-lora-turbo',
        kind: 'lora',
        label: 'MiniMax H3 speed booster',
        filename: MINIMAX_H3_MODEL_FILES.lora,
        targetSubdir: 'models/loras',
        source: `${HF}/lightx2v/Minimax-h3-Turbo/resolve/main/minimax_h3_fl2v_turbo_8step_v1.0_comfyui_bf16.safetensors`,
        sha256: '2339acdf19bfe123f46b971ea35d367a84adb85de43627e1eceafa5a5b2b111e',
        sizeBytes: 1_956_193_000,
        features: ['video-minimax-h3'],
    },
    {
        id: 'h3-clip',
        kind: 'clip',
        label: 'MiniMax H3 text reader',
        filename: MINIMAX_H3_MODEL_FILES.clip,
        targetSubdir: 'models/text_encoders',
        source: `${H3}/text_encoders/qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors`,
        sha256: '35a88d51044231fe332301d7a62aa81e3f2cba62febeb446e2c1e3e0ef76f2c6',
        sizeBytes: 15_687_142_551,
        features: ['video-minimax-h3', 'video-motion-swap'],
        reuseIfPresent: true,
        alsoIn: ['models/clip'],
    },
    {
        id: 'h3-vae-video',
        kind: 'vae',
        label: 'MiniMax H3 video decoder',
        filename: MINIMAX_H3_MODEL_FILES.videoVae,
        targetSubdir: 'models/vae',
        source: `${H3}/vae/minimax_h3_video_vae_fp16.safetensors`,
        sha256: '7c1f131492e7eddacaac9069a61b81bdd39de5cc96561e677c5eab1cdce5e522',
        sizeBytes: 5_207_808_496,
        features: ['video-minimax-h3', 'video-motion-swap'],
        reuseIfPresent: true,
    },
    {
        id: 'h3-vae-audio',
        kind: 'vae',
        label: 'MiniMax H3 sound decoder',
        filename: MINIMAX_H3_MODEL_FILES.audioVae,
        targetSubdir: 'models/vae',
        source: `${H3}/vae/minimax_h3_audio_vae_fp32.safetensors`,
        sha256: '8e505d95dd1561d47abd43d4238fd40d9bb1ae9e147ed0a4cba778d76ae4db48',
        sizeBytes: 605_254_808,
        features: ['video-minimax-h3', 'video-motion-swap'],
        reuseIfPresent: true,
    },

    // ── Motion Swap (MiniMax H3 Character Replacement) ──────────────────────
    // The H3 weights above are reused; SAM 3.1 is the only file Motion Swap adds.
    // Size + sha256 (LFS oid) from the Hugging Face tree API, 2026-10-04; the filename and
    // the checkpoints/ folder match ComfyUI's own "Video Segmentation (SAM3)" blueprint.
    {
        id: 'sam3-multiplex',
        kind: 'checkpoint',
        label: 'Character finder (SAM 3.1 Multiplex)',
        filename: MOTION_SWAP_FILES.sam3,
        targetSubdir: 'models/checkpoints',
        source: `${HF}/Comfy-Org/sam3.1/resolve/main/checkpoints/sam3.1_multiplex_fp16.safetensors`,
        sha256: '9ba99c92703c2e8b4f47de2d34a539bb8e18923049e238b780d70dbe6368eb03',
        sizeBytes: 1_745_546_848,
        features: ['video-motion-swap'],
    },

    // ── Upscaling ───────────────────────────────────────────────────────────
    ...UPSCALE_MODELS.map((m): ModelRequirement => ({
        id: `upscaler-${m.id}`,
        kind: 'upscaler',
        label: `Upscaler — ${m.label}`,
        filename: m.file,
        targetSubdir: 'models/upscale_models',
        source: m.source,
        sha256: m.sha256,
        sizeBytes: m.bytes,
        features: ['upscale-image'],
    })),
    {
        id: 'seedvr2-unet',
        kind: 'checkpoint',
        label: 'Video sharpening model (SeedVR2)',
        filename: SEEDVR2_FILES.unet.file,
        targetSubdir: `models/${SEEDVR2_FILES.unet.folder}`,
        source: SEEDVR2_FILES.unet.source,
        sha256: SEEDVR2_FILES.unet.sha256,
        sizeBytes: SEEDVR2_FILES.unet.bytes,
        features: ['upscale-video'],
    },
    {
        id: 'seedvr2-vae',
        kind: 'vae',
        label: 'Video sharpening decoder (SeedVR2)',
        filename: SEEDVR2_FILES.vae.file,
        targetSubdir: `models/${SEEDVR2_FILES.vae.folder}`,
        source: SEEDVR2_FILES.vae.source,
        sha256: SEEDVR2_FILES.vae.sha256,
        sizeBytes: SEEDVR2_FILES.vae.bytes,
        features: ['upscale-video'],
    },

    // ── Custom nodes ────────────────────────────────────────────────────────
    {
        id: 'node-videohelpersuite',
        kind: 'custom_node',
        label: 'Video tools add-on',
        filename: 'ComfyUI-VideoHelperSuite',
        targetSubdir: 'custom_nodes',
        source: 'https://github.com/Kosinkadink/ComfyUI-VideoHelperSuite',
        // VERIFY: installs the tip of `main`; the reference machine runs commit 4d907bee. Pin a
        // tag/commit here if a later upstream change breaks VHS_LoadVideo / VHS_VideoCombine.
        ref: 'main',
        provides: ['VHS_VideoCombine', 'VHS_LoadVideo'],
        sizeBytes: 12_000_000,
        features: ['video-minimax-h3', 'upscale-video'],
    },
    {
        id: 'node-rtx-simple',
        kind: 'custom_node',
        label: 'NVIDIA RTX video upscaler add-on',
        filename: 'comfyui-rtx-simple',
        targetSubdir: 'custom_nodes',
        source: 'https://github.com/BetaDoggo/comfyui-rtx-simple',
        // VERIFY: tip of `main` (reference machine: 6ab989dc). NVIDIA RTX cards only — its
        // `nvidia-vfx` pip dependency fails elsewhere, which is why this item is optional.
        ref: 'main',
        provides: ['RTXVideoSuperResolution'],
        sizeBytes: 100_000,
        features: ['upscale-video'],
        optional: true,
    },

    // ── Workflows (generated from the graph builders, so they always match the app) ──
    workflow(SDXL_MODEL_ID, 'SDXL text to image', 'image-sdxl'),
    workflow(KREA2_MODEL_ID, 'Krea 2 Turbo text to image', 'image-krea2'),
    workflow(FLUX2_KLEIN_MODEL_ID, 'FLUX.2 Klein text to image', 'image-klein'),
    workflow(MINIMAX_H3_MODEL_ID, 'MiniMax H3 text to video', 'video-minimax-h3'),
    workflow(MOTION_SWAP_MODEL_ID, 'Motion Swap (MiniMax H3 character replacement)', 'video-motion-swap'),
];

/**
 * Motion Swap needs no custom node pack: every node in its workflow (LoadVideo,
 * Video Slice, GetVideoComponents, SAM3_Detect, MiniMaxH3ReferenceToVideo,
 * ResolutionSelector, ComfyMathExpression, CreateVideo, SaveVideo, …) is core
 * ComfyUI. A ComfyUI too old to have them shows up as "node SAM3_Detect" etc. in
 * the model's `missing` list — the fix is updating ComfyUI, not an add-on.
 *
 * SOTAI's workflow writes its prompt with DapaoH3VideoPromptNode. That node sends
 * the references to a PAID cloud LLM (api.dapaoai.com, needs an API key), so it is
 * deliberately NOT in REQUIREMENTS and never auto-installed; FlyPic builds the H3
 * prompt itself (motion-swap/spec.ts → motionSwapPrompt). Listed here so the
 * wizard/docs can offer it as an opt-in.
 */
export const MOTION_SWAP_OPTIONAL_PROMPT_NODE = {
    label: 'H3 prompt writer (dapaoAI — paid cloud LLM, needs an API key)',
    filename: 'ComfyUI-dapaoAPI',
    source: 'https://github.com/paolaoshi/ComfyUI-dapaoAPI',
    ref: 'main',
    provides: ['DapaoH3VideoPromptNode'],
} as const;

// ── Helpers ─────────────────────────────────────────────────────────────────

export function tierForVram(vramBytes: number | null | undefined): GpuTier | null {
    if (!vramBytes || vramBytes <= 0) return null;
    const gb = vramBytes / 1024 ** 3;
    if (gb >= 20) return 'high';
    if (gb >= 10) return 'mid';
    return 'low';
}

export function tierRank(tier: GpuTier): number {
    return GPU_TIERS.indexOf(tier);
}

export function getFeature(id: string): FeatureDef | undefined {
    return FEATURES.find(f => f.id === id);
}

export function isFeatureId(id: unknown): id is FeatureId {
    return typeof id === 'string' && FEATURES.some(f => f.id === id);
}

/**
 * Features to tick by default for a machine. With the real VRAM figure the
 * per-feature `minVramGb` decides; with only a tier, `gpuTier` does. An unknown
 * GPU gets the lightest set — the user can still tick more.
 */
export function recommendedFeatures(gpu: { tier: GpuTier | null; vramBytes?: number | null }): FeatureId[] {
    const tier = gpu.tier ?? 'low';
    const gb = gpu.vramBytes ? gpu.vramBytes / 1024 ** 3 : null;
    return FEATURES
        // 0.5 GiB of slack: a "12 GB" card reports ~11.6–12.0 GiB.
        .filter(f => (gb !== null ? gb + 0.5 >= f.minVramGb : tierRank(tier) >= tierRank(f.gpuTier)))
        .map(f => f.id);
}

/** Manifest items needed by any of the selected features (manifest order kept). */
export function requirementsFor(features: readonly FeatureId[], manifest: readonly Requirement[] = REQUIREMENTS): Requirement[] {
    const wanted = new Set(features);
    return manifest.filter(r => r.features.some(f => wanted.has(f)));
}

export function isModelRequirement(r: Requirement): r is ModelRequirement {
    return r.kind !== 'custom_node' && r.kind !== 'workflow';
}

/** Path of an item relative to the ComfyUI directory (forward slashes). */
export function requirementRelPath(r: Requirement): string {
    return `${r.targetSubdir}/${r.filename}`;
}

const SUBDIR_RULES: Record<RequirementKind, RegExp> = {
    checkpoint: /^models\/(checkpoints|diffusion_models|unet)$/,
    vae: /^models\/vae$/,
    lora: /^models\/loras$/,
    upscaler: /^models\/upscale_models$/,
    clip: /^models\/(text_encoders|clip)$/,
    controlnet: /^models\/(controlnet|model_patches)$/,
    custom_node: /^custom_nodes$/,
    workflow: /^user\/default\/workflows(\/[\w .-]+)?$/,
};
const ALLOWED_HOSTS = ['huggingface.co', 'civitai.com', 'github.com'];

/** Structural checks on a manifest; returns human-readable problems (empty = valid). */
export function validateManifest(manifest: readonly Requirement[] = REQUIREMENTS, features: readonly FeatureDef[] = FEATURES): string[] {
    const problems: string[] = [];
    const ids = new Set<string>();
    const paths = new Set<string>();
    const featureIds = new Set(features.map(f => f.id));
    for (const r of manifest) {
        const at = `${r.id || '(no id)'}:`;
        if (!r.id) problems.push('an item has no id');
        if (ids.has(r.id)) problems.push(`${at} duplicate id`);
        ids.add(r.id);
        if (!r.label) problems.push(`${at} missing label`);
        if (!r.filename || /[\\/]/.test(r.filename) || r.filename.includes('..')) problems.push(`${at} filename must be a plain name`);
        if (!SUBDIR_RULES[r.kind]) problems.push(`${at} unknown kind "${r.kind}"`);
        else if (!SUBDIR_RULES[r.kind].test(r.targetSubdir)) problems.push(`${at} targetSubdir "${r.targetSubdir}" is not valid for kind "${r.kind}"`);
        const rel = requirementRelPath(r).toLowerCase();
        if (paths.has(rel)) problems.push(`${at} two items write to ${rel}`);
        paths.add(rel);
        if (!r.features.length) problems.push(`${at} powers no feature`);
        for (const f of r.features) if (!featureIds.has(f)) problems.push(`${at} unknown feature "${f}"`);
        if (!Number.isFinite(r.sizeBytes) || r.sizeBytes < 0) problems.push(`${at} sizeBytes must be ≥ 0`);

        if (r.kind === 'workflow') {
            if (!/^flypic:workflow\/.+/.test(r.source)) problems.push(`${at} workflow source must be flypic:workflow/<modelId>`);
            if (!r.filename.endsWith('.json')) problems.push(`${at} workflow filename must end in .json`);
            continue;
        }
        if (r.source !== null) {
            let url: URL | null = null;
            try { url = new URL(r.source); } catch { /* reported below */ }
            if (!url || url.protocol !== 'https:') problems.push(`${at} source must be an https URL`);
            else if (!ALLOWED_HOSTS.some(h => url!.hostname === h || url!.hostname.endsWith(`.${h}`))) problems.push(`${at} source host ${url.hostname} is not allowed`);
        }
        if (r.kind === 'custom_node') {
            if (!r.source) problems.push(`${at} custom node needs a git URL`);
            if (!r.ref) problems.push(`${at} custom node needs a ref`);
            if (!r.provides.length) problems.push(`${at} custom node must list the node classes it provides`);
            continue;
        }
        if (r.sizeBytes <= 0) problems.push(`${at} model needs its exact sizeBytes`);
        if (r.sha256 !== undefined && !/^[0-9a-f]{64}$/.test(r.sha256)) problems.push(`${at} sha256 must be 64 lowercase hex chars`);
        for (const dir of r.alsoIn ?? []) {
            if (!SUBDIR_RULES[r.kind]?.test(dir)) problems.push(`${at} alsoIn "${dir}" is not valid for kind "${r.kind}"`);
        }
    }
    for (const f of features) {
        if (!manifest.some(r => r.features.includes(f.id))) problems.push(`feature ${f.id} has no requirements`);
    }
    return problems;
}

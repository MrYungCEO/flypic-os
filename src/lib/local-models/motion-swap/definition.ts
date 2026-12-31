/** Registry entry for Motion Swap (MiniMax H3 Character Replacement) — server-only via registry.ts. */

import type { LocalModelDefinition } from '../registry';
import { comfy } from '../comfyui/client';
import { MOTION_SWAP_OPTIONAL_NODES, MOTION_SWAP_VRAM_RESERVE_GiB } from './vram';
import { buildMotionSwapGraph, describeMotionSwapNode, MOTION_SWAP_REQUIRED_NODES } from './graph';
import {
    MOTION_SWAP_ASPECTS,
    MOTION_SWAP_DEFAULTS,
    MOTION_SWAP_FILES,
    MOTION_SWAP_KEY,
    MOTION_SWAP_LIMITS,
    MOTION_SWAP_MODEL_ID,
    MOTION_SWAP_RESOLUTIONS,
    MOTION_SWAP_SAMPLERS,
    MOTION_SWAP_SCHEDULERS,
    motionSwapAspect,
    motionSwapDuration,
    motionSwapFrames,
    motionSwapMemoryPlan,
    motionSwapSafeLimits,
    motionSwapSize,
    normalizeMotionSwapRequest,
    validateMotionSwapRequest,
    type MotionSwapRequest,
} from './spec';

/**
 * GPU size + low-VRAM nodes of the local ComfyUI, for the VRAM guard. Failures
 * leave them unknown: the guard then never blocks (ComfyUI may just be slow).
 */
async function probeVram(): Promise<{ gpuVramBytes?: number; lowVramNodes: string[] }> {
    const [stats, infos] = await Promise.all([
        comfy.systemStats(3_000).catch(() => null),
        Promise.all(MOTION_SWAP_OPTIONAL_NODES.map(n => comfy.objectInfo(n, 5_000).then((i): string | null => (i[n] ? n : null)).catch((): string | null => null))),
    ]);
    const total = stats?.devices?.[0]?.vram_total;
    return { gpuVramBytes: typeof total === 'number' && total > 0 ? total : undefined, lowVramNodes: infos.filter((n): n is string => !!n) };
}

export const motionSwap: LocalModelDefinition<MotionSwapRequest> = {
    modelId: MOTION_SWAP_MODEL_ID,
    name: 'Motion Swap',
    description: 'Replace the person in a video with your own character — same motion, camera and scene. MiniMax H3 character replacement on your GPU.',
    type: 'video',
    family: 'minimax-h3-character-replacement',
    requiredNodes: MOTION_SWAP_REQUIRED_NODES,
    optionalNodes: MOTION_SWAP_OPTIONAL_NODES,
    requiredFiles: [
        { node: 'UNETLoader', input: 'unet_name', file: MOTION_SWAP_FILES.unet },
        { node: 'CLIPLoader', input: 'clip_name', file: MOTION_SWAP_FILES.textEncoder },
        { node: 'VAELoader', input: 'vae_name', file: MOTION_SWAP_FILES.videoVae },
        { node: 'VAELoader', input: 'vae_name', file: MOTION_SWAP_FILES.audioVae },
        { node: 'CheckpointLoaderSimple', input: 'ckpt_name', file: MOTION_SWAP_FILES.sam3 },
    ],
    normalize: normalizeMotionSwapRequest,
    validate: validateMotionSwapRequest,
    /**
     * VRAM guard: size the job against this GPU before queueing. Too heavy → a clear
     * error now instead of a CUDA OOM minutes into sampling; heavy but fixable → the
     * builder adds the low-VRAM nodes (it reads gpuVramBytes / lowVramNodes from here).
     */
    async preflight(req) {
        Object.assign(req, await probeVram());
        const plan = motionSwapMemoryPlan(req);
        return plan.mode === 'too-heavy' && plan.message ? [plan.message] : [];
    },
    build: buildMotionSwapGraph,
    summarize: (req) => {
        const { width, height } = motionSwapSize(req);
        return {
            prompt: req.prompt,
            mode: 'replace',
            width,
            height,
            frames: motionSwapFrames(motionSwapDuration(req)),
            aspectRatio: motionSwapAspect(req),
        };
    },
    describeNode: describeMotionSwapNode,
    inputSchema: {
        local: true,
        key: MOTION_SWAP_KEY,
        family: 'minimax-h3-character-replacement',
        modes: ['replace'],
        inputs: {
            video: { type: 'video', required: true, description: 'Driving video — its motion, camera and scene are kept' },
            referenceImages: {
                type: 'image[]', required: true, min: MOTION_SWAP_LIMITS.minReferences, max: MOTION_SWAP_LIMITS.maxReferences,
                description: '1–3 sharp, well-lit images of the character to swap in (face + outfit)',
            },
            prompt: { type: 'string', required: false },
        },
        subject: { type: 'string', default: MOTION_SWAP_DEFAULTS.subject, description: 'What to replace in the clip (SAM3 text prompt)' },
        resolution: { type: 'enum', values: Object.keys(MOTION_SWAP_RESOLUTIONS), default: MOTION_SWAP_DEFAULTS.resolution },
        aspect_ratio: { type: 'enum', values: MOTION_SWAP_ASPECTS, default: MOTION_SWAP_DEFAULTS.aspectRatio },
        durationSeconds: { type: 'number', min: MOTION_SWAP_LIMITS.minDuration, max: MOTION_SWAP_LIMITS.maxDuration, default: MOTION_SWAP_DEFAULTS.durationSeconds },
        steps: { type: 'integer', min: MOTION_SWAP_LIMITS.minSteps, max: MOTION_SWAP_LIMITS.maxSteps, default: MOTION_SWAP_DEFAULTS.steps },
        sampler: { type: 'enum', values: [...MOTION_SWAP_SAMPLERS], default: MOTION_SWAP_DEFAULTS.sampler },
        scheduler: { type: 'enum', values: [...MOTION_SWAP_SCHEDULERS], default: MOTION_SWAP_DEFAULTS.scheduler },
        seed: { type: 'integer', default: -1 },
        keepAudio: { type: 'boolean', default: MOTION_SWAP_DEFAULTS.keepAudio },
    },
    /**
     * Adds this GPU's safe max seconds per resolution (16:9, one reference, with audio)
     * so the desktop and cloud controls can cap the duration slider before submit.
     */
    inputSchemaFor({ vramTotal, optionalNodes }) {
        if (!vramTotal) return motionSwap.inputSchema;
        const lowVram = MOTION_SWAP_OPTIONAL_NODES.filter(n => n !== 'VRAM_Debug').every(n => optionalNodes.includes(n));
        const limits = motionSwapSafeLimits(vramTotal);
        const maxSecondsByResolution = Object.fromEntries(Object.entries(limits).map(([r, l]) => [r, lowVram ? l.lowVram : l.plain]));
        return {
            ...motionSwap.inputSchema,
            vram: {
                gpuVramGB: Math.ceil(vramTotal / 1024 ** 3),
                reserveGiB: MOTION_SWAP_VRAM_RESERVE_GiB,
                lowVramNodes: lowVram,
                /** 0 = this resolution doesn't fit at all on this GPU. */
                maxSecondsByResolution,
            },
        };
    },
};

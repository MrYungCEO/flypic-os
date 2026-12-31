/**
 * Registry entries for the local image models (server-only).
 *
 * One LocalModelDefinition per spec; the generic spec normalizer/validator does
 * the clamping, each model's graph builder does the rest.
 */

import { buildFlux2KleinGraph, describeFlux2KleinNode, FLUX2_KLEIN_REQUIRED_NODES } from '../flux2-klein/graph';
import { FLUX2_KLEIN_MODEL_FILES, FLUX2_KLEIN_SPEC } from '../flux2-klein/spec';
import { buildKrea2Graph, describeKrea2Node, KREA2_REQUIRED_NODES } from '../krea2/graph';
import { KREA2_MODEL_FILES, KREA2_SPEC } from '../krea2/spec';
import type { LocalModelDefinition } from '../registry';
import { buildSdxlGraph, describeSdxlNode, SDXL_REQUIRED_NODES } from '../sdxl/graph';
import { SDXL_MODEL_FILES, SDXL_SPEC } from '../sdxl/spec';
import type { BuiltGraph } from './graph-kit';
import { preflightLocalImageRequest } from './loras';
import { upscaleTargetSize } from '../upscale/spec';
import {
    imageAspectLabel,
    LOCAL_IMAGE_ASPECTS,
    normalizeLocalImageRequest,
    validateLocalImageRequest,
    type LocalImageModelSpec,
    type LocalImageRequest,
} from './spec';

function define(
    spec: LocalImageModelSpec,
    parts: {
        requiredNodes: readonly string[];
        requiredFiles: { node: string; input: string; file: string }[];
        build: (req: LocalImageRequest, ctx: { filenamePrefix: string }) => BuiltGraph;
        describeNode: (classType: string | undefined) => string;
    },
): LocalModelDefinition<LocalImageRequest> {
    return {
        modelId: spec.modelId,
        name: spec.name,
        description: spec.description,
        type: 'image',
        family: spec.family,
        requiredNodes: parts.requiredNodes,
        requiredFiles: parts.requiredFiles,
        normalize: raw => normalizeLocalImageRequest(spec, raw),
        validate: req => validateLocalImageRequest(spec, req),
        preflight: req => preflightLocalImageRequest(spec, req),
        build: parts.build,
        summarize: req => ({
            prompt: req.prompt,
            mode: req.mode,
            width: req.width,
            height: req.height,
            frames: 1,
            aspectRatio: imageAspectLabel(req.width, req.height),
            ...(req.upscale ? {
                upscale: (() => {
                    const size = upscaleTargetSize(req.width, req.height, req.upscale!.target, 'image');
                    return { width: size.width, height: size.height, method: req.upscale!.method };
                })(),
            } : {}),
        }),
        describeNode: parts.describeNode,
        inputSchema: {
            local: true,
            family: spec.family,
            modes: spec.modes.map(m => m.id),
            aspect_ratio: { type: 'enum', values: LOCAL_IMAGE_ASPECTS, default: '1:1' },
            batch: { min: 1, max: spec.limits.maxBatch },
            cfg: spec.cfg ?? null,
            negativePrompt: spec.negativePrompt,
            edit: spec.edit,
            loras: spec.loras.map(l => ({ id: l.id, label: l.label })),
            supports: { edit: true, referenceImages: spec.edit.kind === 'reference' ? spec.edit.maxImages : 0, img2img: spec.edit.kind === 'img2img' },
        },
    };
}

export const LOCAL_IMAGE_MODEL_DEFINITIONS: LocalModelDefinition<LocalImageRequest>[] = [
    define(KREA2_SPEC, {
        requiredNodes: KREA2_REQUIRED_NODES,
        requiredFiles: [
            { node: 'UNETLoader', input: 'unet_name', file: KREA2_MODEL_FILES.unet },
            { node: 'CLIPLoader', input: 'clip_name', file: KREA2_MODEL_FILES.clip },
            { node: 'VAELoader', input: 'vae_name', file: KREA2_MODEL_FILES.vae },
        ],
        build: buildKrea2Graph,
        describeNode: describeKrea2Node,
    }),
    define(FLUX2_KLEIN_SPEC, {
        requiredNodes: FLUX2_KLEIN_REQUIRED_NODES,
        requiredFiles: [
            { node: 'UNETLoader', input: 'unet_name', file: FLUX2_KLEIN_MODEL_FILES.unet },
            { node: 'CLIPLoader', input: 'clip_name', file: FLUX2_KLEIN_MODEL_FILES.clip },
            { node: 'VAELoader', input: 'vae_name', file: FLUX2_KLEIN_MODEL_FILES.vae },
        ],
        build: buildFlux2KleinGraph,
        describeNode: describeFlux2KleinNode,
    }),
    define(SDXL_SPEC, {
        requiredNodes: SDXL_REQUIRED_NODES,
        requiredFiles: [
            { node: 'CheckpointLoaderSimple', input: 'ckpt_name', file: SDXL_MODEL_FILES.checkpoint },
        ],
        build: buildSdxlGraph,
        describeNode: describeSdxlNode,
    }),
];

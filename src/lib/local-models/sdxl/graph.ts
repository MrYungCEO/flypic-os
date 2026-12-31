/**
 * SDXL 1.0 base → ComfyUI API graph (pure function of a validated request).
 *
 *   CheckpointLoaderSimple → [LoraLoaderModelOnly style] → CFGGuider(cfg)
 *                          → CLIPTextEncode (+) / (−)
 *   text:    EmptyLatentImage(w, h, batch)
 *   img2img: LoadImage → ImageScale(w, h, center crop) → VAEEncode → RepeatLatentBatch
 *   → SamplerCustomAdvanced (BasicScheduler, denoise = "how much to change")
 *   → VAEDecode → SaveImage
 */

import { effectiveImagePrompt, LOCAL_IMAGE_LIMITS, type LocalImageRequest } from '../image/spec';
import {
    createGraph,
    describeImageNode,
    loraFile,
    resolveSeed,
    sampleDecodeSave,
    samplingNames,
    type BuiltGraph,
    type ComfyLink,
} from '../image/graph-kit';
import { SDXL_MODEL_FILES, SDXL_SPEC } from './spec';
import { DETAIL_TILE_PROMPT } from '../upscale/spec';

export const SDXL_REQUIRED_NODES = [
    'CheckpointLoaderSimple', 'LoraLoaderModelOnly', 'CLIPTextEncode', 'LoadImage', 'ImageScale', 'VAEEncode',
    'RepeatLatentBatch', 'EmptyLatentImage', 'CFGGuider', 'BasicScheduler', 'KSamplerSelect', 'RandomNoise',
    'SamplerCustomAdvanced', 'VAEDecode', 'SaveImage',
] as const;

export function buildSdxlGraph(req: LocalImageRequest, opts: { filenamePrefix: string }): BuiltGraph {
    const spec = SDXL_SPEC;
    const { graph, add, stages } = createGraph();
    const seed = resolveSeed(req);
    const { sampler, scheduler } = samplingNames(spec, req);
    const cfg = Math.min(spec.cfg!.max, Math.max(spec.cfg!.min, req.cfg ?? spec.cfg!.default));

    const ckpt = add('CheckpointLoaderSimple', { ckpt_name: SDXL_MODEL_FILES.checkpoint });
    let model: ComfyLink = [ckpt, 0];
    const lora = loraFile(spec, req);
    if (lora) {
        // pixel-art-xl only carries UNet weights (no lora_te keys), so model-only is exact.
        model = [add('LoraLoaderModelOnly', { model, lora_name: lora.file, strength_model: lora.strength }), 0];
    }
    const clip: ComfyLink = [ckpt, 1];
    const vae: ComfyLink = [ckpt, 2];
    const positive = add('CLIPTextEncode', { clip, text: effectiveImagePrompt(spec, req) });
    const negative = add('CLIPTextEncode', { clip, text: (req.negativePrompt ?? '').trim() });

    let latent: ComfyLink;
    let denoise = 1.0;
    const start = req.mode === 'edit' ? req.images?.[0] : undefined;
    if (start) {
        const loaded = add('LoadImage', { image: start.name }, start.originalName);
        const scaled = add('ImageScale', { image: [loaded, 0], upscale_method: 'lanczos', width: req.width, height: req.height, crop: 'center' });
        latent = [add('VAEEncode', { pixels: [scaled, 0], vae }), 0];
        if (req.batchSize > 1) latent = [add('RepeatLatentBatch', { samples: latent, amount: req.batchSize }), 0];
        const L = LOCAL_IMAGE_LIMITS;
        denoise = Math.min(L.maxDenoise, Math.max(L.minDenoise, req.denoise ?? spec.defaultDenoise ?? 0.6));
    } else {
        latent = [add('EmptyLatentImage', { width: req.width, height: req.height, batch_size: req.batchSize }), 0];
    }

    const guider = add('CFGGuider', { model, positive: [positive, 0], negative: [negative, 0], cfg });
    const sigmas = add('BasicScheduler', { model, scheduler, steps: req.steps, denoise });
    const outputNodeId = sampleDecodeSave(add, {
        guider, sigmas, latent, vae, sampler, seed, filenamePrefix: opts.filenamePrefix,
        upscale: req.upscale
            ? { upscale: req.upscale, stages, width: req.width, height: req.height, model, scheduler, baseSteps: req.steps, flow: false,
                detailGuider: () => add('CFGGuider', {
                    model, positive: [add('CLIPTextEncode', { clip, text: DETAIL_TILE_PROMPT }), 0], negative: [negative, 0], cfg,
                }) }
            : undefined,
    });
    return { graph, outputNodeId, seed, frames: 1, stages };
}

export const describeSdxlNode = (classType: string | undefined) => describeImageNode(SDXL_SPEC, classType);

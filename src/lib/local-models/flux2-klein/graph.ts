/**
 * FLUX.2 Klein 9B → ComfyUI API graph (pure function of a validated request).
 *
 *   UNETLoader → [LoraLoaderModelOnly style] ───────────────┐
 *   CLIPLoader(flux2) → CLIPTextEncode (+) / CLIPTextEncode (−)
 *     edit: LoadImage → ImageScaleToTotalPixels(1 MP) → VAEEncode
 *           → ReferenceLatent on (+) and (−), chained per image
 *   CFGGuider(cfg) ─────────────────────────────────────────┘
 *   EmptyFlux2LatentImage(w, h, batch) → SamplerCustomAdvanced
 *     (Flux2Scheduler or BasicScheduler) → VAEDecode → SaveImage
 */

import { effectiveImagePrompt, type LocalImageRequest } from '../image/spec';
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
import { FLUX2_KLEIN_MODEL_FILES, FLUX2_KLEIN_SPEC, FLUX2_SIZE_AWARE_SCHEDULER } from './spec';
import { DETAIL_TILE_PROMPT } from '../upscale/spec';

export const FLUX2_KLEIN_REQUIRED_NODES = [
    'UNETLoader', 'LoraLoaderModelOnly', 'CLIPLoader', 'VAELoader', 'CLIPTextEncode',
    'LoadImage', 'ImageScaleToTotalPixels', 'VAEEncode', 'ReferenceLatent',
    'EmptyFlux2LatentImage', 'CFGGuider', 'Flux2Scheduler', 'BasicScheduler', 'KSamplerSelect', 'RandomNoise',
    'SamplerCustomAdvanced', 'VAEDecode', 'SaveImage',
] as const;

export function buildFlux2KleinGraph(req: LocalImageRequest, opts: { filenamePrefix: string }): BuiltGraph {
    const spec = FLUX2_KLEIN_SPEC;
    const { graph, add, stages } = createGraph();
    const seed = resolveSeed(req);
    const { sampler, scheduler } = samplingNames(spec, req);
    const cfg = Math.min(spec.cfg!.max, Math.max(spec.cfg!.min, req.cfg ?? spec.cfg!.default));

    const unet = add('UNETLoader', { unet_name: FLUX2_KLEIN_MODEL_FILES.unet, weight_dtype: 'default' });
    let model: ComfyLink = [unet, 0];
    const lora = loraFile(spec, req);
    if (lora) {
        model = [add('LoraLoaderModelOnly', { model, lora_name: lora.file, strength_model: lora.strength }), 0];
    }
    const clip = add('CLIPLoader', { clip_name: FLUX2_KLEIN_MODEL_FILES.clip, type: 'flux2', device: 'default' });
    const vae = add('VAELoader', { vae_name: FLUX2_KLEIN_MODEL_FILES.vae });

    let positive: ComfyLink = [add('CLIPTextEncode', { clip: [clip, 0], text: effectiveImagePrompt(spec, req) }), 0];
    let negative: ComfyLink = [add('CLIPTextEncode', { clip: [clip, 0], text: (req.negativePrompt ?? '').trim() }), 0];

    const images = req.mode === 'edit' ? (req.images ?? []).slice(0, spec.edit.maxImages) : [];
    for (const a of images) {
        const loaded = add('LoadImage', { image: a.name }, a.originalName);
        const scaled = add('ImageScaleToTotalPixels', { image: [loaded, 0], upscale_method: 'lanczos', megapixels: 1.0, resolution_steps: 1 });
        const encoded: ComfyLink = [add('VAEEncode', { pixels: [scaled, 0], vae: [vae, 0] }), 0];
        positive = [add('ReferenceLatent', { conditioning: positive, latent: encoded }), 0];
        negative = [add('ReferenceLatent', { conditioning: negative, latent: encoded }), 0];
    }

    const guider = add('CFGGuider', { model, positive, negative, cfg });
    const sigmas = scheduler === FLUX2_SIZE_AWARE_SCHEDULER
        ? add('Flux2Scheduler', { steps: req.steps, width: req.width, height: req.height })
        : add('BasicScheduler', { model, scheduler, steps: req.steps, denoise: 1.0 });
    const latent = add('EmptyFlux2LatentImage', { width: req.width, height: req.height, batch_size: req.batchSize });
    const outputNodeId = sampleDecodeSave(add, {
        guider, sigmas, latent: [latent, 0], vae: [vae, 0], sampler, seed, filenamePrefix: opts.filenamePrefix,
        upscale: req.upscale
            ? { upscale: req.upscale, stages, width: req.width, height: req.height, model, scheduler, baseSteps: req.steps, flow: true,
                detailGuider: () => add('CFGGuider', {
                    model,
                    positive: [add('CLIPTextEncode', { clip: [clip, 0], text: DETAIL_TILE_PROMPT }), 0],
                    negative: [add('CLIPTextEncode', { clip: [clip, 0], text: '' }), 0],
                    cfg,
                }) }
            : undefined,
    });
    return { graph, outputNodeId, seed, frames: 1, stages };
}

export const describeFlux2KleinNode = (classType: string | undefined) => describeImageNode(FLUX2_KLEIN_SPEC, classType);

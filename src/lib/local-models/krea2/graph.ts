/**
 * Krea 2 Turbo → ComfyUI API graph (pure function of a validated request).
 *
 *   UNETLoader → [LoraLoaderModelOnly style] ─┐
 *   CLIPLoader(krea2) → CLIPTextEncode        ├→ BasicGuider (CFG off: distilled)
 *     edit: LoadImage×n → Krea2EditRebalance ─┘
 *   EmptyLatentImage(w, h, batch) → SamplerCustomAdvanced(euler / BasicScheduler)
 *   → VAEDecode(qwen_image_vae) → SaveImage
 *
 * Edit uses the ComfyUI-Conditioning-Rebalance node exactly as the reference
 * workflow does (refocus 0.8, guidance 0.5, split on): the references are read
 * by Qwen3-VL as vision tokens, so the output is redrawn, not pixel-locked.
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
import { KREA2_MODEL_FILES, KREA2_SPEC } from './spec';
import { DETAIL_TILE_PROMPT } from '../upscale/spec';

export const KREA2_REQUIRED_NODES = [
    'UNETLoader', 'LoraLoaderModelOnly', 'CLIPLoader', 'VAELoader', 'CLIPTextEncode', 'Krea2EditRebalance',
    'LoadImage', 'EmptyLatentImage', 'BasicGuider', 'BasicScheduler', 'KSamplerSelect', 'RandomNoise',
    'SamplerCustomAdvanced', 'VAEDecode', 'SaveImage',
] as const;

export function buildKrea2Graph(req: LocalImageRequest, opts: { filenamePrefix: string }): BuiltGraph {
    const spec = KREA2_SPEC;
    const { graph, add, stages } = createGraph();
    const seed = resolveSeed(req);
    const { sampler, scheduler } = samplingNames(spec, req);
    const prompt = effectiveImagePrompt(spec, req);

    const unet = add('UNETLoader', { unet_name: KREA2_MODEL_FILES.unet, weight_dtype: 'default' });
    let model: ComfyLink = [unet, 0];
    const lora = loraFile(spec, req);
    if (lora) {
        model = [add('LoraLoaderModelOnly', { model, lora_name: lora.file, strength_model: lora.strength }), 0];
    }
    const clip = add('CLIPLoader', { clip_name: KREA2_MODEL_FILES.clip, type: 'krea2', device: 'default' });
    const vae = add('VAELoader', { vae_name: KREA2_MODEL_FILES.vae });

    let conditioning: string;
    const images = req.mode === 'edit' ? (req.images ?? []).slice(0, spec.edit.maxImages) : [];
    if (images.length) {
        const tier = spec.refDetails?.some(r => r.id === req.refDetail) ? req.refDetail : spec.defaultRefDetail;
        const inputs: Record<string, unknown> = {
            clip: [clip, 0],
            text: prompt,
            refocus_strength: 0.8,
            guidance_strength: 0.5,
            enable_split: true,
        };
        images.forEach((a, i) => {
            inputs[`image${i + 1}`] = [add('LoadImage', { image: a.name }, a.originalName), 0];
            inputs[`image${i + 1}_tokens`] = tier;
        });
        conditioning = add('Krea2EditRebalance', inputs);
    } else {
        conditioning = add('CLIPTextEncode', { clip: [clip, 0], text: prompt });
    }

    const guider = add('BasicGuider', { model, conditioning: [conditioning, 0] });
    const sigmas = add('BasicScheduler', { model, scheduler, steps: req.steps, denoise: 1.0 });
    const latent = add('EmptyLatentImage', { width: req.width, height: req.height, batch_size: req.batchSize });
    const outputNodeId = sampleDecodeSave(add, {
        guider, sigmas, latent: [latent, 0], vae: [vae, 0], sampler, seed, filenamePrefix: opts.filenamePrefix,
        upscale: req.upscale
            ? { upscale: req.upscale, stages, width: req.width, height: req.height, model, scheduler, baseSteps: req.steps, flow: true,
                detailGuider: () => add('BasicGuider', { model, conditioning: [add('CLIPTextEncode', { clip: [clip, 0], text: DETAIL_TILE_PROMPT }), 0] }) }
            : undefined,
    });
    return { graph, outputNodeId, seed, frames: 1, stages };
}

export const describeKrea2Node = (classType: string | undefined) => describeImageNode(KREA2_SPEC, classType);

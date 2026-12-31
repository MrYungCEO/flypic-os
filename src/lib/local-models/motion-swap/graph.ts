/**
 * Motion Swap (MiniMax H3 Character Replacement) graph builder.
 *
 * Starts from the shipped API-format template
 * (../workflows/motion-swap.minimax-h3.json) and fills in the request:
 *   driving clip → LoadVideo, duration → Video Slice + PrimitiveFloat (→ frames),
 *   subject → SAM3 text, 1–3 references → LoadImage → ref_image_i,
 *   resolution/aspect → ResolutionSelector (+ the motion-frame scale), prompt,
 *   steps/sampler/scheduler, seed → RandomNoise, and whether the clip's audio is
 *   used (dropped for silent clips — a None soundtrack would break the H3 node).
 * The VRAM guard (./vram.ts, fed by the preflight's GPU size + node list) may add
 * the optional ComfyUI-KJNodes low-VRAM nodes; the decode is always tiled.
 * Pure function: no I/O, so it is unit-tested without ComfyUI.
 */

import template from '../workflows/motion-swap.minimax-h3.json';
import { randomSeed, type BuiltGraph, type ComfyGraph } from '../minimax-h3/graph';
import {
    MOTION_SWAP_ASPECT_OPTIONS,
    MOTION_SWAP_FILES,
    MOTION_SWAP_LIMITS,
    MOTION_SWAP_RESOLUTIONS,
    motionSwapAspect,
    motionSwapDuration,
    motionSwapFrames,
    motionSwapMemoryPlan,
    motionSwapOomMessage,
    motionSwapPrompt,
    motionSwapUsesAudio,
    type MotionSwapRequest,
} from './spec';
import { MOTION_SWAP_DECODE_TILING, MOTION_SWAP_LOWVRAM_NODES, MOTION_SWAP_LOWVRAM_PARAMS } from './vram';

/** Template node ids (RunComfy's ids where published, so the graphs can be compared side by side). */
export const MS_NODE = {
    drivingVideo: '459',
    slice: '483', // VERIFY: class_type "Video Slice" (node_id has a space)
    components: '460',
    sam3Loader: '504', // VERIFY: FlyPic-chosen id
    subject: '502',
    detect: '503',
    maskImage: '491',
    composite: '454', // VERIFY: composite direction
    motionScale: '456',
    reference: '520', // VERIFY: FlyPic-chosen ids 520–522 for references 1–3
    unet: '463',
    textEncoder: '465',
    videoVae: '470',
    audioVae: '474',
    resolution: '501',
    duration: '480',
    frames: '481',
    prompt: '517', // replaces DapaoH3VideoPromptNode (paid cloud LLM)
    ref2v: '464',
    noise: '467',
    guider: '466',
    sampler: '468',
    scheduler: '473',
    generate: '469',
    decode: '472', // VAEDecodeTiled
    createVideo: '476',
    output: '482',
    // Optional ComfyUI-KJNodes low-VRAM nodes, added by the builder (not in the template).
    unloadModels: '530',
    chunkFeedForward: '531',
    lowVramAttention: '532',
} as const;

/** Template node ids (everything in MS_NODE except the builder-added low-VRAM nodes). */
export const MS_TEMPLATE_NODE_IDS = Object.entries(MS_NODE)
    .filter(([k]) => !['unloadModels', 'chunkFeedForward', 'lowVramAttention'].includes(k))
    .map(([, id]) => id);

/** Every node class the graph uses — all core ComfyUI; checked against /object_info. */
export const MOTION_SWAP_REQUIRED_NODES = [
    'LoadVideo', 'Video Slice', 'GetVideoComponents',
    'CheckpointLoaderSimple', 'CLIPTextEncode', 'SAM3_Detect', 'MaskToImage', 'ImageCompositeMasked', 'ImageScaleToTotalPixels',
    'LoadImage', 'UNETLoader', 'CLIPLoader', 'VAELoader',
    'ResolutionSelector', 'PrimitiveFloat', 'ComfyMathExpression', 'PrimitiveStringMultiline',
    'MiniMaxH3ReferenceToVideo',
    'RandomNoise', 'BasicGuider', 'KSamplerSelect', 'BasicScheduler', 'SamplerCustomAdvanced',
    'VAEDecodeTiled', 'CreateVideo', 'SaveVideo',
] as const;

type TemplateNode = ComfyGraph[string] & { _meta?: { title: string; verify?: string } };

/** The template graph, deep-copied (callers mutate it). `_meta.verify` notes are kept. */
export function motionSwapTemplate(): ComfyGraph {
    return JSON.parse(JSON.stringify((template as unknown as { prompt: ComfyGraph }).prompt)) as ComfyGraph;
}

export function buildMotionSwapGraph(req: MotionSwapRequest, opts: { filenamePrefix: string }): BuiltGraph {
    const g = motionSwapTemplate();
    const set = (id: string, inputs: Record<string, unknown>) => Object.assign(g[id].inputs, inputs);

    const seconds = motionSwapDuration(req);
    const frames = motionSwapFrames(seconds);
    const seed = req.seed >= 0 ? req.seed : randomSeed();
    const megapixels = MOTION_SWAP_RESOLUTIONS[req.resolution];
    const useAudio = motionSwapUsesAudio(req);

    // ── Driving clip + mask ──────────────────────────────────────────────────
    set(MS_NODE.drivingVideo, { file: req.video!.name });
    if (req.video!.originalName) g[MS_NODE.drivingVideo]._meta = { title: req.video!.originalName };
    set(MS_NODE.slice, { start_time: 0, duration: seconds });
    set(MS_NODE.subject, { text: req.subject.slice(0, MOTION_SWAP_LIMITS.maxSubjectChars) });
    set(MS_NODE.motionScale, { megapixels });

    // ── Models (names from the spec so the manifest/registry can't drift) ────
    set(MS_NODE.sam3Loader, { ckpt_name: MOTION_SWAP_FILES.sam3 });
    set(MS_NODE.unet, { unet_name: MOTION_SWAP_FILES.unet });
    set(MS_NODE.textEncoder, { clip_name: MOTION_SWAP_FILES.textEncoder });
    set(MS_NODE.videoVae, { vae_name: MOTION_SWAP_FILES.videoVae });
    set(MS_NODE.audioVae, { vae_name: MOTION_SWAP_FILES.audioVae });

    // ── Conditioning ─────────────────────────────────────────────────────────
    set(MS_NODE.resolution, { aspect_ratio: MOTION_SWAP_ASPECT_OPTIONS[motionSwapAspect(req)], megapixels });
    set(MS_NODE.duration, { value: seconds });
    set(MS_NODE.prompt, { value: motionSwapPrompt(req) });

    const refs = req.referenceImages.slice(0, MOTION_SWAP_LIMITS.maxReferences);
    const refTemplate = g[MS_NODE.reference];
    delete g[MS_NODE.reference];
    const ref2v = g[MS_NODE.ref2v].inputs;
    refs.forEach((r, i) => {
        const id = String(Number(MS_NODE.reference) + i);
        g[id] = { class_type: refTemplate.class_type, inputs: { image: r.name }, _meta: { title: r.originalName || `Reference ${i + 1}` } };
        ref2v[`ref_images.ref_image_${i}`] = [id, 0];
    });
    if (!useAudio) {
        delete ref2v['ref_video_audios.ref_video_audio_0'];
        delete g[MS_NODE.createVideo].inputs.audio;
    }

    // ── Sampling + output ────────────────────────────────────────────────────
    set(MS_NODE.noise, { noise_seed: seed });
    set(MS_NODE.sampler, { sampler_name: req.sampler });
    set(MS_NODE.scheduler, { scheduler: req.scheduler, steps: req.steps });
    set(MS_NODE.decode, { ...MOTION_SWAP_DECODE_TILING });
    set(MS_NODE.createVideo, { fps: MOTION_SWAP_LIMITS.fps });
    set(MS_NODE.output, { filename_prefix: opts.filenamePrefix });

    // ── VRAM guard ───────────────────────────────────────────────────────────
    const plan = motionSwapMemoryPlan(req);
    if (plan.unloadBeforeSampling) {
        // Qwen3-VL 32B, SAM 3.1 and the VAEs leave the GPU once conditioning is built,
        // before H3 samples. Routed through the conditioning so it runs right before sampling.
        g[MS_NODE.unloadModels] = {
            class_type: MOTION_SWAP_LOWVRAM_NODES.unloadModels,
            inputs: { empty_cache: true, gc_collect: true, unload_all_models: true, any_input: [MS_NODE.ref2v, 0] },
            _meta: { title: 'Unload encoders before sampling' },
        };
        set(MS_NODE.guider, { conditioning: [MS_NODE.unloadModels, 0] });
    }
    if (plan.lowVramSampling) {
        const P = MOTION_SWAP_LOWVRAM_PARAMS;
        g[MS_NODE.chunkFeedForward] = {
            class_type: MOTION_SWAP_LOWVRAM_NODES.chunkFeedForward,
            inputs: { model: [MS_NODE.unet, 0], chunks: P.ffnChunks, seq_threshold: P.ffnSeqThreshold },
            _meta: { title: 'Chunk feed-forward (low VRAM)' },
        };
        g[MS_NODE.lowVramAttention] = {
            class_type: MOTION_SWAP_LOWVRAM_NODES.lowVramAttention,
            inputs: { model: [MS_NODE.chunkFeedForward, 0], head_chunks: P.headChunks },
            _meta: { title: 'Low-VRAM attention' },
        };
        set(MS_NODE.guider, { model: [MS_NODE.lowVramAttention, 0] });
    }

    // VERIFY notes are documentation only — never sent to ComfyUI.
    for (const node of Object.values(g) as TemplateNode[]) {
        if (node._meta) node._meta = { title: node._meta.title };
    }

    return {
        graph: g,
        outputNodeId: MS_NODE.output,
        seed,
        frames,
        notice: plan.mode === 'low-vram' ? plan.message : undefined,
        oomHint: motionSwapOomMessage(req),
    };
}

/** Human label for a node class, used for live progress text. */
export function describeMotionSwapNode(classType: string | undefined): string {
    switch (classType) {
        case 'LoadVideo':
        case 'Video Slice':
        case 'GetVideoComponents':
        case 'LoadImage':
            return 'Reading inputs';
        case 'CheckpointLoaderSimple':
        case 'CLIPTextEncode':
        case 'SAM3_Detect':
        case 'MaskToImage':
        case 'ImageCompositeMasked':
        case 'ImageScaleToTotalPixels':
            return 'Finding the performer';
        case 'UNETLoader':
            return 'Loading MiniMax H3';
        case 'CLIPLoader':
            return 'Loading text encoder';
        case 'VAELoader':
            return 'Loading VAE';
        case 'ResolutionSelector':
        case 'PrimitiveFloat':
        case 'ComfyMathExpression':
        case 'PrimitiveStringMultiline':
        case 'MiniMaxH3ReferenceToVideo':
            return 'Encoding prompt & references';
        case 'RandomNoise':
        case 'BasicGuider':
        case 'KSamplerSelect':
        case 'BasicScheduler':
            return 'Preparing sampler';
        case 'SamplerCustomAdvanced':
            return 'Generating';
        case 'VRAM_Debug':
            return 'Freeing GPU memory';
        case 'MiniMaxChunkFeedForward':
        case 'MiniMaxLowVRAMAttention':
            return 'Preparing low-VRAM sampling';
        case 'VAEDecode':
        case 'VAEDecodeTiled':
            return 'Decoding frames';
        case 'CreateVideo':
        case 'SaveVideo':
            return 'Encoding mp4';
        default:
            return 'Working';
    }
}

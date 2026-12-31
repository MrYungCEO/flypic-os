/**
 * Motion Swap VRAM guard — estimate a render's peak GPU memory before it is
 * queued, decide whether it fits, and pick the low-VRAM path when it only fits
 * with help. Client-safe: pure math, no Node imports.
 *
 * Where the memory goes (measured on the reference RTX 5090 / ComfyUI 0.35.0):
 * H3 Ref2VA samples ONE packed sequence of
 *   [text + Qwen3-VL vision tokens | reference image | reference video (the driving
 *    clip, re-encoded) | reference audio | output audio | output video]
 * and every DiT block runs its int8 GEMMs over the whole sequence at once. The int8
 * matmul returns an int32 [S × out] buffer, then converts it to bf16 in parts and
 * concatenates them (int32 + 2 × bf16 alive together). The peak is therefore linear
 * in the token count S:
 *   - FFN fc1 (5376 → 2 × 14336): 28 672 × (4 + 2 + 2) = 229 376 B/token
 *   - fused qkv (5376 → 3 × 7168): 21 504 × (4 + 2 + 2) = 172 032 B/token
 *   - plus ~56 kB/token of block activations (residual, normed input, …)
 * The driving clip doubles S (it is encoded at the output's size and length), so
 * 5 s → 14 s is ~3× the tokens. Calibrated against three real OOMs
 * (9:16 @ 0.9 MP, 1 reference, with audio): 8 s ⇒ S≈115.5k died in the FFN
 * (24.47 GiB allocated + 6.17 GiB requested); 13 s died mid-qkv at 27.43 GiB;
 * 15 s ⇒ S≈216k asked for a 17.31 GiB qkv buffer. The token formula below
 * reproduces those S values within 1 %.
 *
 * The VAE decode is NOT the bottleneck on this ComfyUI: the H3 video VAE always
 * decodes in 17-frame / 256 px chunks streamed to RAM (comfy/sd.py `handles_tiling`).
 * Steps don't change the peak either.
 *
 * What the low-VRAM path changes (all exact: per-token int8 quantization means
 * chunking over tokens/heads gives identical outputs):
 *   - MiniMaxChunkFeedForward (ComfyUI-KJNodes): FFN over token chunks → the FFN
 *     term drops from 229 kB to ~40 kB/token, so the qkv GEMM becomes the peak.
 *   - MiniMaxLowVRAMAttention (ComfyUI-KJNodes): head-chunked attention, frees the
 *     qkv buffer and normed input as soon as they're consumed.
 *   - VRAM_Debug(unload_all_models) (ComfyUI-KJNodes): Qwen3-VL 32B, SAM 3.1 and the
 *     VAEs are unloaded before sampling starts.
 * The fused qkv GEMM still runs over the full sequence — no installed node chunks
 * it — so that term (172 kB/token) sets the hard ceiling.
 */

import { alignFrameCount } from '../minimax-h3/spec';

/** ComfyUI-KJNodes classes the low-VRAM path inserts (optional; checked against /object_info). */
export const MOTION_SWAP_LOWVRAM_NODES = {
    chunkFeedForward: 'MiniMaxChunkFeedForward',
    lowVramAttention: 'MiniMaxLowVRAMAttention',
    unloadModels: 'VRAM_Debug',
} as const;
export const MOTION_SWAP_OPTIONAL_NODES = Object.values(MOTION_SWAP_LOWVRAM_NODES);

/** Low-VRAM node settings. */
export const MOTION_SWAP_LOWVRAM_PARAMS = {
    /** FFN token chunks: 229 kB/token ÷ 8 ≈ 29 kB, well under the qkv term. */
    ffnChunks: 8,
    /** Only chunk sequences longer than this (node default). */
    ffnSeqThreshold: 4096,
    /** Attention head groups (node default; heads are independent). */
    headChunks: 4,
} as const;

/**
 * VAEDecodeTiled settings (core ComfyUI). Spatial tile = the H3 VAE's own 256 px
 * tile; temporal 64 frames with 8 overlap (node defaults, step 4). On ComfyUI
 * builds whose H3 VAE tiles internally these are ignored; on builds that don't,
 * they bound the decode to one tile instead of all frames at once.
 */
export const MOTION_SWAP_DECODE_TILING = { tile_size: 256, overlap: 64, temporal_size: 64, temporal_overlap: 8 } as const;

const GiB = 1024 ** 3;
/** Bytes per packed token. */
const BYTES = {
    activations: 56_000,
    ffn: 28_672 * 8,
    qkv: 21_504 * 8,
    ffnChunked: 10_752 + (28_672 * 8) / MOTION_SWAP_LOWVRAM_PARAMS.ffnChunks,
} as const;
const FIXED_GiB = 0.5;
/**
 * VRAM kept back from the card's total: CUDA context, the cudaMallocAsync pool's
 * fragmentation, weights the dynamic loader keeps resident for the current block,
 * and other apps. Calibrated: on the 32 GB card (31.3 GiB device limit) the OOMs
 * happened with 27.4–30.6 GiB of tensors allocated → usable ≈ 27.3 GiB.
 */
export const MOTION_SWAP_VRAM_RESERVE_GiB = 4;

export interface MotionSwapTokenInput {
    seconds: number;
    width: number;
    height: number;
    references: number;
    audio: boolean;
}

export interface MotionSwapTokens {
    video: number;
    refVideo: number;
    audio: number;
    refImages: number;
    text: number;
    total: number;
}

/** Packed sequence length H3 will sample (mirrors comfy_extras/nodes_minimax_h3 + PackedLayout). */
export function motionSwapTokens(i: MotionSwapTokenInput): MotionSwapTokens {
    const frames = alignFrameCount(Math.max(5, Math.round(i.seconds * 24)));
    const latentT = frames <= 5 ? 2 : ((frames - 5) / 17) * 5 + 2;
    const perFrame = (i.width / 32) * (i.height / 32); // 16× VAE + 2×2 patches
    const video = latentT * perFrame;
    // The driving clip is scaled to the same megapixels and cropped to the output length.
    const refVideo = video;
    // 40 audio latents/s, 2 rows each — the output track and (with audio) the clip's own.
    const audioRows = Math.round((frames / 24) * 40) * 2;
    const audio = audioRows + (i.audio ? Math.round(i.seconds * 40) * 2 : 0);
    const refImages = i.references * perFrame; // ref_image_size "match" → output area at most
    // Qwen3-VL context: prompt + each reference image + the clip at 2 fps.
    const qwenFrames = Math.ceil(frames / 12);
    const text = 300 + i.references * perFrame + qwenFrames * (perFrame / 2 + 40);
    const total = Math.round(video + refVideo + audio + refImages + text);
    return { video, refVideo, audio, refImages, text: Math.round(text), total };
}

/** Estimated peak sampling VRAM in GiB — plain graph vs the low-VRAM path. */
export function motionSwapPeakGiB(tokens: number): { plain: number; lowVram: number } {
    const plain = FIXED_GiB + (tokens * (BYTES.activations + Math.max(BYTES.ffn, BYTES.qkv))) / GiB;
    const lowVram = FIXED_GiB + (tokens * (BYTES.activations + Math.max(BYTES.ffnChunked, BYTES.qkv))) / GiB;
    return { plain: round1(plain), lowVram: round1(lowVram) };
}

/** Usable sampling budget (GiB) for a card with `vramTotalBytes`. */
export function motionSwapBudgetGiB(vramTotalBytes: number): number {
    return round1(vramTotalBytes / GiB - MOTION_SWAP_VRAM_RESERVE_GiB);
}

export type MotionSwapMemoryMode = 'ok' | 'low-vram' | 'too-heavy' | 'unknown';

export interface MotionSwapMemoryPlan {
    mode: MotionSwapMemoryMode;
    /** Insert the KJNodes low-VRAM sampling patches (FFN chunking + low-VRAM attention). */
    lowVramSampling: boolean;
    /** Insert VRAM_Debug(unload_all_models) before sampling. */
    unloadBeforeSampling: boolean;
    tokens: number;
    estimateGiB: { plain: number; lowVram: number };
    budgetGiB?: number;
    /** Longest whole-second clip that fits at this size (plain / low-VRAM path); 0 = none. */
    safeMaxSeconds?: { plain: number; lowVram: number };
    /** User-facing explanation (info for low-vram, the error for too-heavy). */
    message?: string;
}

export interface MotionSwapMemoryInput extends MotionSwapTokenInput {
    /** Label for messages, e.g. "720p". */
    resolutionLabel: string;
    /** GPU total VRAM in bytes (ComfyUI /system_stats); unknown → no blocking. */
    vramTotalBytes?: number;
    /** Optional low-VRAM node classes present in this ComfyUI. */
    availableNodes?: readonly string[];
    minSeconds?: number;
    maxSeconds?: number;
}

/** Longest whole-second duration (minSeconds..maxSeconds) whose estimate fits `budgetGiB`; 0 if none. */
export function motionSwapMaxSeconds(
    i: Omit<MotionSwapTokenInput, 'seconds'> & { minSeconds?: number; maxSeconds?: number },
    budgetGiB: number,
    path: 'plain' | 'lowVram',
): number {
    const lo = i.minSeconds ?? 2;
    for (let s = i.maxSeconds ?? 15; s >= lo; s--) {
        if (motionSwapPeakGiB(motionSwapTokens({ ...i, seconds: s }).total)[path] <= budgetGiB) return s;
    }
    return 0;
}

/**
 * Decide how to run (or refuse) a render:
 *   plain estimate fits            → 'ok'        (plain graph)
 *   only the low-VRAM path fits    → 'low-vram'  (auto-enable it; needs ComfyUI-KJNodes)
 *   neither fits / nodes missing   → 'too-heavy' (refuse before queueing, say what fits)
 *   GPU size unknown               → 'unknown'   (low-VRAM path if available and the job is big)
 */
export function planMotionSwapMemory(i: MotionSwapMemoryInput): MotionSwapMemoryPlan {
    const tokens = motionSwapTokens(i).total;
    const estimateGiB = motionSwapPeakGiB(tokens);
    const nodes = new Set(i.availableNodes ?? []);
    const hasLowVram = nodes.has(MOTION_SWAP_LOWVRAM_NODES.chunkFeedForward) && nodes.has(MOTION_SWAP_LOWVRAM_NODES.lowVramAttention);
    const unloadBeforeSampling = nodes.has(MOTION_SWAP_LOWVRAM_NODES.unloadModels);
    const base = { tokens, estimateGiB, unloadBeforeSampling };

    if (!i.vramTotalBytes || i.vramTotalBytes <= 0) {
        // Can't size the card: never block, but take the (exact) low-VRAM path for jobs that
        // would need more than a 24 GB card's budget on the plain graph.
        return { ...base, mode: 'unknown', lowVramSampling: hasLowVram && estimateGiB.plain > 20 };
    }

    const budgetGiB = motionSwapBudgetGiB(i.vramTotalBytes);
    const sizeInput = { width: i.width, height: i.height, references: i.references, audio: i.audio, minSeconds: i.minSeconds, maxSeconds: i.maxSeconds };
    const safeMaxSeconds = {
        plain: motionSwapMaxSeconds(sizeInput, budgetGiB, 'plain'),
        lowVram: motionSwapMaxSeconds(sizeInput, budgetGiB, 'lowVram'),
    };
    const gpu = `${Math.ceil(i.vramTotalBytes / GiB)} GB`; // marketed size: 31.3 GiB device → "32 GB"
    const what = `${fmtSeconds(i.seconds)} @ ${i.resolutionLabel}`;
    const planned = { ...base, budgetGiB, safeMaxSeconds };

    if (estimateGiB.plain <= budgetGiB) return { ...planned, mode: 'ok', lowVramSampling: false };
    if (estimateGiB.lowVram <= budgetGiB && hasLowVram) {
        return {
            ...planned,
            mode: 'low-vram',
            lowVramSampling: true,
            message: `${what} is heavy for a ${gpu} GPU (~${estimateGiB.plain} GB plain) — enabling low-VRAM sampling (chunked feed-forward, low-VRAM attention, models unloaded before sampling).`,
        };
    }
    const max = hasLowVram ? safeMaxSeconds.lowVram : safeMaxSeconds.plain;
    const fits = max >= (i.minSeconds ?? 2) ? `≤${max}s at ${i.resolutionLabel}` : `a lower resolution`;
    const needsNodes = !hasLowVram && estimateGiB.lowVram <= budgetGiB
        ? ` Installing ComfyUI-KJNodes would let ${what} fit (low-VRAM sampling).`
        : '';
    return {
        ...planned,
        mode: 'too-heavy',
        lowVramSampling: hasLowVram,
        message: `${what} needs ~${hasLowVram ? estimateGiB.lowVram : estimateGiB.plain} GB of GPU memory, more than this ${gpu} GPU can give (~${budgetGiB} GB). Try ${fits}, or a lower resolution for the full length.${needsNodes}`,
    };
}

function round1(n: number): number {
    return Math.round(n * 10) / 10;
}

function fmtSeconds(s: number): string {
    return `${Number.isInteger(s) ? s : s.toFixed(1)}s`;
}

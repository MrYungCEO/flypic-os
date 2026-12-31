/**
 * Motion Swap VRAM guard — the frames × resolution → tokens → peak-VRAM estimate,
 * the guard's decisions (ok / low-VRAM / too-heavy / unknown), the graph it builds
 * (tiled decode + optional low-VRAM nodes) and the friendly OOM text. Pure: mocked
 * fetch for the preflight, no ComfyUI, no GPU.
 *
 *   npx tsx src/lib/local-models/__tests__/motion-swap-vram.test.ts
 *   COMFY_LIVE=1 … also checks the built nodes against a running ComfyUI's /object_info (read-only GET).
 */

import assert from 'node:assert/strict';
import type { ComfyGraph } from '../minimax-h3/graph';
import { buildMotionSwapGraph, MS_NODE } from '../motion-swap/graph';
import { motionSwap } from '../motion-swap/definition';
import {
    motionSwapMemoryPlan,
    motionSwapOomMessage,
    motionSwapSafeLimits,
    motionSwapSize,
    normalizeMotionSwapRequest,
    type MotionSwapRequest,
} from '../motion-swap/spec';
import {
    MOTION_SWAP_DECODE_TILING,
    MOTION_SWAP_LOWVRAM_NODES,
    MOTION_SWAP_LOWVRAM_PARAMS,
    MOTION_SWAP_OPTIONAL_NODES,
    motionSwapBudgetGiB,
    motionSwapPeakGiB,
    motionSwapTokens,
    planMotionSwapMemory,
} from '../motion-swap/vram';
import { friendlyError } from '../jobs';

const checks: [string, () => void | Promise<void>][] = [];
const check = (name: string, fn: () => void | Promise<void>) => checks.push([name, fn]);

/** The reference RTX 5090 as ComfyUI's /system_stats reports it. */
const RTX5090 = 33_633_402_880;
const ALL_NODES = [...MOTION_SWAP_OPTIONAL_NODES];
const VIDEO = { name: 'flypic_abcdef123456.mp4', kind: 'video', duration: 15, width: 720, height: 1280, hasAudio: true };
const IMG = { name: 'flypic_ref1abcdef12.png', kind: 'image' };
const req = (seconds: number, resolution: string, extra: Partial<MotionSwapRequest> = {}): MotionSwapRequest => ({
    ...normalizeMotionSwapRequest({ video: VIDEO, referenceImages: [IMG], durationSeconds: seconds, resolution, seed: 7 }),
    ...extra,
});
const onGpu = (seconds: number, resolution: string, nodes: string[] = ALL_NODES) => req(seconds, resolution, { gpuVramBytes: RTX5090, lowVramNodes: nodes });
const isLink = (v: unknown): v is [string, number] => Array.isArray(v) && v.length === 2 && typeof v[0] === 'string';
function assertWellFormed(g: ComfyGraph) {
    for (const [id, node] of Object.entries(g)) {
        for (const [input, v] of Object.entries(node.inputs)) if (isLink(v)) assert.ok(g[v[0]], `${id}.${input} → missing node ${v[0]}`);
    }
}

// ── Estimate (calibrated on the three real OOMs, 9:16 @ 0.9 MP, 1 ref, audio) ──

check('tokens: reproduces the measured H3 sequence lengths (8 s → 115 529, 15 s → 216 084) within 1 %', () => {
    const size = motionSwapSize({ resolution: '720p', aspectRatio: '9:16' });
    assert.deepEqual(size, { width: 736, height: 1280 });
    for (const [seconds, measured] of [[8, 115_529], [15, 216_084]]) {
        const t = motionSwapTokens({ seconds, ...size, references: 1, audio: true });
        assert.ok(Math.abs(t.total / measured - 1) < 0.01, `${seconds}s: ${t.total} vs ${measured}`);
        // The driving clip is re-encoded at the output size: it doubles the video tokens.
        assert.equal(t.refVideo, t.video);
    }
});

check('estimate: scales with frames × resolution; the plain graph is FFN-bound, low-VRAM is qkv-bound', () => {
    const tok = (s: number, r: '480p' | '720p') => motionSwapTokens({ seconds: s, ...motionSwapSize({ resolution: r, aspectRatio: '16:9' }), references: 1, audio: true }).total;
    assert.ok(tok(14, '720p') > 2.5 * tok(5, '720p'), '14 s ≈ 2.8× the tokens of 5 s');
    assert.ok(tok(8, '720p') > 2 * tok(8, '480p'), '720p ≈ 2.3× the tokens of 480p');
    const p = motionSwapPeakGiB(100_000);
    assert.ok(p.plain > p.lowVram);
    // 100k tokens × (56 000 + 229 376) B + 0.5 GiB ≈ 27.1 GiB; × (56 000 + 172 032) ≈ 21.7 GiB
    assert.ok(Math.abs(p.plain - 27.1) < 0.15 && Math.abs(p.lowVram - 21.7) < 0.15, JSON.stringify(p));
});

check('estimate vs reality on the 32 GB card: 8 s plain OOMs, 8 s low-VRAM fits, 13/15 s never fit', () => {
    const budget = motionSwapBudgetGiB(RTX5090);
    assert.equal(budget, 27.3);
    const peak = (s: number) => motionSwapPeakGiB(motionSwapTokens({ seconds: s, width: 736, height: 1280, references: 1, audio: true }).total);
    assert.ok(peak(8).plain > budget, '8 s @ 0.9 MP died in the FFN (24.47 + 6.17 GiB)');
    assert.ok(peak(8).lowVram <= budget, '…but got through the qkv GEMM (~26 GiB), which is the low-VRAM peak');
    assert.ok(peak(13).lowVram > budget && peak(15).lowVram > budget, '13 s / 15 s died in the qkv GEMM itself');
});

// ── Guard decisions ─────────────────────────────────────────────────────────

check('guard: 5 s @ 720p fits as-is (no low-VRAM sampling); still unloads encoders when VRAM_Debug exists', () => {
    const p = motionSwapMemoryPlan(onGpu(5, '720p'));
    assert.equal(p.mode, 'ok');
    assert.equal(p.lowVramSampling, false);
    assert.equal(p.unloadBeforeSampling, true);
    assert.equal(p.message, undefined);
});

check('guard: 8 s @ 720p → auto low-VRAM sampling with an explanation', () => {
    const p = motionSwapMemoryPlan(onGpu(8, '720p'));
    assert.equal(p.mode, 'low-vram');
    assert.equal(p.lowVramSampling, true);
    assert.match(p.message!, /^8s @ 720p is heavy for a 32 GB GPU .*enabling low-VRAM sampling/);
});

check('guard: 14 s @ 720p is refused before queueing, naming what fits (≤8 s @ 720p, 576p for 14 s)', () => {
    const p = motionSwapMemoryPlan(onGpu(14, '720p'));
    assert.equal(p.mode, 'too-heavy');
    assert.deepEqual(p.safeMaxSeconds, { plain: 6, lowVram: 8 });
    assert.match(p.message!, /14s @ 720p needs ~4\d\.\d GB .* 32 GB GPU can give \(~27\.3 GB\)\. Try ≤8s at 720p, or 576p for the full 14s\./);
});

check('guard: without ComfyUI-KJNodes, 8 s @ 720p is refused and the message says installing it would fit', () => {
    const p = motionSwapMemoryPlan(onGpu(8, '720p', []));
    assert.equal(p.mode, 'too-heavy');
    assert.equal(p.lowVramSampling, false);
    assert.equal(p.unloadBeforeSampling, false);
    assert.match(p.message!, /Try ≤6s at 720p.*Installing ComfyUI-KJNodes would let 8s @ 720p fit/);
});

check('guard: long clips complete at lower resolutions (14 s: 576p low-VRAM, 480p as-is)', () => {
    assert.equal(motionSwapMemoryPlan(onGpu(14, '576p')).mode, 'low-vram');
    assert.equal(motionSwapMemoryPlan(onGpu(14, '480p')).mode, 'ok');
    assert.equal(motionSwapMemoryPlan(onGpu(15, '480p')).mode, 'ok');
});

check('guard: duration is capped by the clip (a 6 s clip asked for 14 s is planned as 6 s)', () => {
    const p = motionSwapMemoryPlan({ ...onGpu(14, '720p'), video: { ...VIDEO, duration: 6 } as MotionSwapRequest['video'] });
    assert.equal(p.mode, 'ok');
});

check('guard: GPU size unknown → never blocks; low-VRAM path only for big jobs when available', () => {
    const big = planMotionSwapMemory({ seconds: 14, width: 1280, height: 736, references: 1, audio: true, resolutionLabel: '720p', availableNodes: ALL_NODES });
    assert.equal(big.mode, 'unknown');
    assert.equal(big.lowVramSampling, true);
    const small = planMotionSwapMemory({ seconds: 3, width: 864, height: 480, references: 1, audio: true, resolutionLabel: '480p', availableNodes: ALL_NODES });
    assert.equal(small.lowVramSampling, false);
    assert.equal(motionSwapMemoryPlan(req(14, '720p')).mode, 'unknown');
});

check('safe limits: 32 GB → 480p 15 s, 576p 12/15 s, 720p 6/8 s (plain/low-VRAM); smaller cards get less', () => {
    assert.deepEqual(motionSwapSafeLimits(RTX5090), {
        '480p': { plain: 15, lowVram: 15 },
        '576p': { plain: 12, lowVram: 15 },
        '720p': { plain: 6, lowVram: 8 },
    });
    const small = motionSwapSafeLimits(24 * 1024 ** 3);
    for (const r of ['480p', '576p', '720p'] as const) assert.ok(small[r].lowVram <= motionSwapSafeLimits(RTX5090)[r].lowVram);
    assert.deepEqual(motionSwapSafeLimits(8 * 1024 ** 3)['720p'], { plain: 0, lowVram: 0 });
});

// ── Graph ───────────────────────────────────────────────────────────────────

check('graph: decode is VAEDecodeTiled with the chunk settings (within the node\'s /object_info bounds)', () => {
    const { graph } = buildMotionSwapGraph(req(5, '720p'), { filenamePrefix: 'flypic/t' });
    const d = graph[MS_NODE.decode];
    assert.equal(d.class_type, 'VAEDecodeTiled');
    assert.deepEqual(d.inputs, { samples: [MS_NODE.generate, 0], vae: [MS_NODE.videoVae, 0], ...MOTION_SWAP_DECODE_TILING });
    // VAEDecodeTiled (ComfyUI nodes.py): tile 64..4096 step 32, overlap 0..4096 step 32,
    // temporal_size 8..4096 step 4, temporal_overlap 4..4096 step 4.
    const T = MOTION_SWAP_DECODE_TILING;
    assert.ok(T.tile_size >= 64 && T.tile_size % 32 === 0 && T.overlap % 32 === 0 && T.tile_size >= T.overlap * 4);
    assert.ok(T.temporal_size >= 8 && T.temporal_size % 4 === 0 && T.temporal_overlap >= 4 && T.temporal_overlap % 4 === 0 && T.temporal_size >= T.temporal_overlap * 2);
    assert.ok(!Object.values(graph).some(n => n.class_type === 'VAEDecode'), 'no plain VAEDecode left');
});

check('graph: low-VRAM plan wires UNET → ChunkFeedForward → LowVRAMAttention → guider, conditioning via VRAM_Debug', () => {
    const { graph: g, notice } = buildMotionSwapGraph(onGpu(8, '720p'), { filenamePrefix: 'flypic/t' });
    assertWellFormed(g);
    const P = MOTION_SWAP_LOWVRAM_PARAMS;
    assert.deepEqual(g[MS_NODE.chunkFeedForward], { class_type: MOTION_SWAP_LOWVRAM_NODES.chunkFeedForward, inputs: { model: [MS_NODE.unet, 0], chunks: P.ffnChunks, seq_threshold: P.ffnSeqThreshold }, _meta: { title: 'Chunk feed-forward (low VRAM)' } });
    assert.deepEqual(g[MS_NODE.lowVramAttention].inputs, { model: [MS_NODE.chunkFeedForward, 0], head_chunks: P.headChunks });
    assert.deepEqual(g[MS_NODE.unloadModels].inputs, { empty_cache: true, gc_collect: true, unload_all_models: true, any_input: [MS_NODE.ref2v, 0] });
    assert.deepEqual(g[MS_NODE.guider].inputs, { model: [MS_NODE.lowVramAttention, 0], conditioning: [MS_NODE.unloadModels, 0] });
    // The sampler still gets H3's own AV latent; sigmas still come from the base model.
    assert.deepEqual(g[MS_NODE.generate].inputs.latent_image, [MS_NODE.ref2v, 1]);
    assert.deepEqual(g[MS_NODE.scheduler].inputs.model, [MS_NODE.unet, 0]);
    assert.match(notice!, /enabling low-VRAM sampling/);
    for (const n of Object.values(g)) assert.ok(!n._meta || !('verify' in n._meta), 'verify notes stripped');
});

check('graph: in-budget job with KJNodes → only the encoder unload; no KJNodes → stock core graph', () => {
    const ok = buildMotionSwapGraph(onGpu(5, '720p'), { filenamePrefix: 'flypic/t' }).graph;
    assert.ok(ok[MS_NODE.unloadModels] && !ok[MS_NODE.chunkFeedForward] && !ok[MS_NODE.lowVramAttention]);
    assert.deepEqual(ok[MS_NODE.guider].inputs.model, [MS_NODE.unet, 0]);
    const core = buildMotionSwapGraph(req(5, '720p', { gpuVramBytes: RTX5090, lowVramNodes: [] }), { filenamePrefix: 'flypic/t' }).graph;
    assert.ok(!core[MS_NODE.unloadModels] && !core[MS_NODE.chunkFeedForward] && !core[MS_NODE.lowVramAttention]);
    assert.deepEqual(core[MS_NODE.guider].inputs, { model: [MS_NODE.unet, 0], conditioning: [MS_NODE.ref2v, 0] });
});

// ── Friendly OOM ────────────────────────────────────────────────────────────

const RAW_OOM = 'SamplerCustomAdvanced: Allocation on device 0 would exceed allowed memory. (out of memory)\nCurrently allocated     : 11.83 GiB\nRequested               : 17.31 GiB';

check('OOM: a raw CUDA allocator error becomes the job\'s actionable hint, never a stack', () => {
    const hint = buildMotionSwapGraph(onGpu(8, '720p'), { filenamePrefix: 'flypic/t' }).oomHint!;
    assert.equal(hint, motionSwapOomMessage(onGpu(8, '720p')));
    assert.match(hint, /^The GPU ran out of memory on Motion Swap \(8s @ 720p needs ~25\.2 GB\) — try a shorter clip or 480p/);
    assert.equal(friendlyError(RAW_OOM, hint), hint);
    assert.equal(friendlyError('torch.OutOfMemoryError: CUDA out of memory. Tried to allocate 6.17 GiB', hint), hint);
    assert.match(friendlyError(RAW_OOM), /^The GPU ran out of memory\./, 'models without a hint get the generic text');
    assert.equal(friendlyError('SAM3_Detect: no masks'), 'SAM3_Detect: no masks', 'other errors pass through');
    assert.match(motionSwapOomMessage(onGpu(14, '720p')), /try 8s or less at 720p, or 480p for longer clips/);
});

// ── Preflight + advertised limits (mocked ComfyUI) ──────────────────────────

function mockComfy(vramTotal: number, nodes: string[]) {
    const real = globalThis.fetch;
    const calls: string[] = [];
    globalThis.fetch = (async (input: string | URL | Request) => {
        const url = new URL(String(input));
        calls.push(url.pathname);
        if (url.pathname === '/system_stats') return Response.json({ system: {}, devices: [{ name: 'cuda:0 NVIDIA GeForce RTX 5090', vram_total: vramTotal, vram_free: vramTotal * 0.8 }] });
        const node = decodeURIComponent(url.pathname.replace('/object_info/', ''));
        return Response.json(nodes.includes(node) ? { [node]: { input: {} } } : {});
    }) as typeof fetch;
    return { calls, restore: () => { globalThis.fetch = real; } };
}

check('preflight: refuses 14 s @ 720p with the guard message; 8 s passes and the build gets low-VRAM nodes', async () => {
    const m = mockComfy(RTX5090, ALL_NODES);
    try {
        const heavy = req(14, '720p');
        const problems = await motionSwap.preflight!(heavy);
        assert.equal(problems.length, 1);
        assert.match(problems[0], /14s @ 720p needs .* Try ≤8s at 720p/);
        assert.equal(heavy.gpuVramBytes, RTX5090);
        assert.deepEqual(heavy.lowVramNodes, ALL_NODES);
        assert.ok(m.calls.includes('/system_stats') && m.calls.every(c => c === '/system_stats' || c.startsWith('/object_info/')), 'read-only GETs');

        const ok = req(8, '720p');
        assert.deepEqual(await motionSwap.preflight!(ok), []);
        assert.ok(motionSwap.build(ok, { filenamePrefix: 'flypic/t' }).graph[MS_NODE.lowVramAttention]);
    } finally { m.restore(); }
});

check('preflight: ComfyUI unreachable → no GPU size → never blocks', async () => {
    const real = globalThis.fetch;
    globalThis.fetch = (async () => { throw new TypeError('fetch failed'); }) as typeof fetch;
    try {
        const r = req(15, '720p');
        assert.deepEqual(await motionSwap.preflight!(r), []);
        assert.equal(r.gpuVramBytes, undefined);
    } finally { globalThis.fetch = real; }
});

check('advertised schema: per-GPU max seconds per resolution for the desktop + cloud controls', () => {
    const s = motionSwap.inputSchemaFor!({ vramTotal: RTX5090, optionalNodes: ALL_NODES }) as { vram: { gpuVramGB: number; lowVramNodes: boolean; maxSecondsByResolution: Record<string, number> } };
    assert.deepEqual(s.vram.maxSecondsByResolution, { '480p': 15, '576p': 15, '720p': 8 });
    assert.equal(s.vram.gpuVramGB, 32);
    const plain = motionSwap.inputSchemaFor!({ vramTotal: RTX5090, optionalNodes: [] }) as typeof s;
    assert.deepEqual(plain.vram.maxSecondsByResolution, { '480p': 15, '576p': 12, '720p': 6 });
    assert.equal(motionSwap.inputSchemaFor!({ optionalNodes: [] }), motionSwap.inputSchema, 'unknown GPU → static schema');
});

// ── Live (opt-in, read-only GET) ────────────────────────────────────────────

if (process.env.COMFY_LIVE) {
    check('live /object_info: VAEDecodeTiled + the low-VRAM nodes exist and accept the built inputs', async () => {
        const base = process.env.COMFYUI_URL || 'http://127.0.0.1:8188';
        const { graph } = buildMotionSwapGraph(onGpu(8, '720p'), { filenamePrefix: 'flypic/t' });
        for (const id of [MS_NODE.decode, MS_NODE.unloadModels, MS_NODE.chunkFeedForward, MS_NODE.lowVramAttention]) {
            const cls = graph[id].class_type;
            const info = (await (await fetch(`${base}/object_info/${encodeURIComponent(cls)}`)).json())[cls];
            assert.ok(info, `${cls} is installed`);
            const spec = { ...info.input.required, ...(info.input.optional ?? {}) } as Record<string, [string, { min?: number; max?: number; step?: number }?]>;
            for (const [k, v] of Object.entries(graph[id].inputs)) {
                assert.ok(spec[k], `${cls}.${k} is a real input`);
                const o = spec[k][1];
                if (typeof v === 'number' && o) {
                    if (o.min !== undefined) assert.ok(v >= o.min, `${cls}.${k} ≥ ${o.min}`);
                    if (o.max !== undefined) assert.ok(v <= o.max, `${cls}.${k} ≤ ${o.max}`);
                }
            }
        }
    });
}

(async () => {
    let failed = 0;
    for (const [name, fn] of checks) {
        try {
            await fn();
            console.log(`  ✓ ${name}`);
        } catch (err) {
            failed++;
            console.log(`  ✗ ${name}\n    ${err instanceof Error ? err.stack : err}`);
        }
    }
    console.log(`\n${checks.length - failed}/${checks.length} checks passed`);
    process.exit(failed ? 1 : 0);
})();

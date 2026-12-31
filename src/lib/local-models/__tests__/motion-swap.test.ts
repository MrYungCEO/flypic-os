/**
 * Motion Swap (MiniMax H3 Character Replacement) — param → workflow mapping, the
 * shipped template, and its manifest ("detect & reuse H3, pull only what's
 * missing"). Pure: in-memory filesystem + mocked fetch/exec. No ComfyUI, no
 * network, no downloads, no generation.
 *
 *   npx tsx src/lib/local-models/__tests__/motion-swap.test.ts
 */

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import path from 'node:path';
import template from '../workflows/motion-swap.minimax-h3.json';
import type { ComfyGraph } from '../minimax-h3/graph';
import { MINIMAX_H3_MODEL_FILES } from '../minimax-h3/graph';
import { buildMotionSwapGraph, MOTION_SWAP_REQUIRED_NODES, MS_NODE, MS_TEMPLATE_NODE_IDS, motionSwapTemplate } from '../motion-swap/graph';
import {
    MOTION_SWAP_DEFAULTS,
    MOTION_SWAP_FILES,
    MOTION_SWAP_MODEL_ID,
    motionSwapDuration,
    motionSwapFrames,
    motionSwapPrompt,
    motionSwapSize,
    normalizeMotionSwapRequest,
    validateMotionSwapRequest,
} from '../motion-swap/spec';
import { getLocalModel } from '../registry';
import { MINIMAX_H3_DURATIONS, MINIMAX_H3_LIMITS, normalizeMiniMaxH3Request, secondsToFrames, validateMiniMaxH3Request } from '../minimax-h3/spec';
import {
    MOTION_SWAP_OPTIONAL_PROMPT_NODE,
    REQUIREMENTS,
    recommendedFeatures,
    requirementsFor,
    validateManifest,
    type ModelRequirement,
    type Requirement,
} from '../requirements';
import { buildPlan, runInstall, type ExecResult, type InstallerIO } from '../installer';

const checks: [string, () => void | Promise<void>][] = [];
const check = (name: string, fn: () => void | Promise<void>) => checks.push([name, fn]);
const GiB = 1024 ** 3;

const VIDEO = { name: 'flypic_abcdef123456.mp4', kind: 'video', duration: 8, width: 720, height: 1280, hasAudio: true, originalName: 'dance.mp4' };
const IMG = (n: number) => ({ name: `flypic_ref${n}abcdef12.png`, kind: 'image', originalName: `hero${n}.png` });
const req = (extra: Record<string, unknown> = {}) => normalizeMotionSwapRequest({ video: VIDEO, referenceImages: [IMG(1)], seed: 42, ...extra });
const build = (extra: Record<string, unknown> = {}) => buildMotionSwapGraph(req(extra), { filenamePrefix: 'flypic/test' });
const isLink = (v: unknown): v is [string, number] => Array.isArray(v) && v.length === 2 && typeof v[0] === 'string' && typeof v[1] === 'number';
const ofClass = (g: ComfyGraph, cls: string) => Object.entries(g).filter(([, n]) => n.class_type === cls);

function assertWellFormed(g: ComfyGraph) {
    for (const [id, node] of Object.entries(g)) {
        assert.ok(node.class_type, `node ${id} has a class_type`);
        for (const [input, v] of Object.entries(node.inputs)) {
            if (isLink(v)) assert.ok(g[v[0]], `node ${id}.${input} links to missing node ${v[0]}`);
        }
    }
}

// ── Template ────────────────────────────────────────────────────────────────

check('template: API-format graph, every link resolves, only H3/SAM3 core nodes (no Wan)', () => {
    const t = (template as unknown as { prompt: ComfyGraph }).prompt;
    assertWellFormed(t);
    const known = new Set<string>(MOTION_SWAP_REQUIRED_NODES);
    for (const [id, n] of Object.entries(t)) assert.ok(known.has(n.class_type), `template node ${id} (${n.class_type}) is in MOTION_SWAP_REQUIRED_NODES`);
    for (const id of MS_TEMPLATE_NODE_IDS) assert.ok(t[id], `MS_NODE id ${id} exists in the template`);
    // The low-VRAM nodes are builder-added (optional KJNodes), never part of the core template.
    for (const id of [MS_NODE.unloadModels, MS_NODE.chunkFeedForward, MS_NODE.lowVramAttention]) assert.ok(!t[id], `${id} is not in the template`);
    assert.ok(!Object.values(t).some(n => /Wan|Sam2|DWPreprocessor|VHS_/.test(n.class_type)), 'no Wan / SAM2 / DWPose / VHS nodes');
});

check('template: the CORRECTION flow is wired end to end', () => {
    const t = (template as unknown as { prompt: ComfyGraph }).prompt;
    const cls = (id: string) => t[id].class_type;
    const from = (id: string, input: string) => (t[id].inputs[input] as [string, number])[0];
    // LoadVideo → Video Slice → GetVideoComponents → SAM3_Detect("person") → mask
    assert.equal(cls(from(MS_NODE.slice, 'video')), 'LoadVideo');
    assert.equal(cls(from(MS_NODE.components, 'video')), 'Video Slice');
    assert.equal(cls(from(MS_NODE.detect, 'image')), 'GetVideoComponents');
    assert.equal(t[MS_NODE.subject].inputs.text, 'person');
    assert.equal(cls(from(MS_NODE.composite, 'mask')), 'SAM3_Detect');
    // reference image + masked motion frames + audio → MiniMaxH3ReferenceToVideo
    const r = t[MS_NODE.ref2v].inputs;
    assert.equal(cls((r['ref_images.ref_image_0'] as [string, number])[0]), 'LoadImage');
    assert.equal(cls((r['ref_videos.ref_video_0'] as [string, number])[0]), 'ImageScaleToTotalPixels');
    assert.deepEqual(r['ref_video_audios.ref_video_audio_0'], [MS_NODE.components, 1]);
    assert.deepEqual([r.width, r.height, r.length], [[MS_NODE.resolution, 0], [MS_NODE.resolution, 1], [MS_NODE.frames, 1]]);
    assert.equal(cls(MS_NODE.unet), 'UNETLoader');
    // → SamplerCustomAdvanced → VAEDecodeTiled → CreateVideo(original audio) → SaveVideo
    assert.equal(cls(MS_NODE.decode), 'VAEDecodeTiled');
    assert.deepEqual(t[MS_NODE.generate].inputs.latent_image, [MS_NODE.ref2v, 1]);
    assert.equal(cls(from(MS_NODE.decode, 'samples')), 'SamplerCustomAdvanced');
    assert.deepEqual(t[MS_NODE.createVideo].inputs.audio, [MS_NODE.components, 1]);
    assert.equal(cls(from(MS_NODE.output, 'video')), 'CreateVideo');
    // Loaders: H3 Ref2VA + Qwen3-VL 32B (minimax) + video/audio VAE + SAM 3.1.
    assert.equal(t[MS_NODE.textEncoder].inputs.type, 'minimax');
    assert.equal(t[MS_NODE.sam3Loader].inputs.ckpt_name, MOTION_SWAP_FILES.sam3);
});

check('template: motionSwapTemplate() returns an independent copy', () => {
    const a = motionSwapTemplate();
    a[MS_NODE.drivingVideo].inputs.file = 'mutated';
    assert.notEqual(motionSwapTemplate()[MS_NODE.drivingVideo].inputs.file, 'mutated');
});

// ── Spec ────────────────────────────────────────────────────────────────────

check('normalize: defaults, aliases (referenceImage, duration, "720"), subject default "person"', () => {
    const r = normalizeMotionSwapRequest({ video: VIDEO, referenceImage: IMG(1), duration: '6', resolution: 576 });
    assert.equal(r.referenceImages.length, 1);
    assert.equal(r.durationSeconds, 6);
    assert.equal(r.resolution, '576p');
    assert.equal(r.subject, 'person');
    assert.equal(r.aspectRatio, 'auto');
    assert.deepEqual([r.sourceWidth, r.sourceHeight], [720, 1280]);
    assert.deepEqual([r.steps, r.sampler, r.scheduler, r.seed, r.keepAudio], [MOTION_SWAP_DEFAULTS.steps, 'res_multistep', 'simple', -1, true]);
    assert.equal(normalizeMotionSwapRequest({ subject: '  woman in   red ' }).subject, 'woman in red');
});

check('validate: video + 1–3 reference images required; bad values rejected', () => {
    assert.deepEqual(validateMotionSwapRequest(req()), []);
    const none = validateMotionSwapRequest(normalizeMotionSwapRequest({}));
    assert.ok(none.includes('A driving video is required'));
    assert.ok(none.includes('At least one reference image is required'));
    assert.ok(validateMotionSwapRequest(req({ referenceImages: [IMG(1), IMG(2), IMG(3), IMG(4)] })).some(e => /at most 3/.test(e)));
    assert.ok(validateMotionSwapRequest(req({ referenceImages: [VIDEO] })).some(e => /must be an image/.test(e)));
    assert.ok(validateMotionSwapRequest(req({ referenceImages: [{ name: '../../etc/passwd', kind: 'image' }] })).some(e => /invalid upload/.test(e)));
    assert.ok(validateMotionSwapRequest(req({ durationSeconds: 30 })).some(e => /Duration/.test(e)));
    assert.ok(validateMotionSwapRequest(req({ resolution: '4k' })).some(e => /Resolution/.test(e)));
    assert.ok(validateMotionSwapRequest(req({ sampler: 'nope' })).some(e => /sampler/.test(e)));
    assert.ok(validateMotionSwapRequest(req({ subject: 'x'.repeat(61) })).some(e => /Subject/.test(e)));
    assert.ok(validateMotionSwapRequest(req({ video: { ...VIDEO, duration: 1 } })).some(e => /at least 2 seconds/.test(e)));
});

check('frames: mirrors the ComfyMathExpression (24 fps, snapped up to 17k+5)', () => {
    // Python: f = max(5, round(a*24)); f + (5 - f % 17) % 17
    const py = (a: number) => { const f = Math.max(5, Math.round(a * 24)); return f + ((((5 - (f % 17)) % 17) + 17) % 17); };
    for (const s of [2, 3, 4.5, 5, 6, 8, 10, 12.3, 15]) assert.equal(motionSwapFrames(s), py(s), `${s}s`);
    assert.equal(motionSwapFrames(5), 124);
});

check('size: matches ResolutionSelector (multiple 32); auto follows the clip, else 16:9', () => {
    // Expected values from ComfyUI's ResolutionSelector formula run in Python.
    assert.deepEqual(motionSwapSize(req()), { width: 736, height: 1280 });
    assert.deepEqual(motionSwapSize(req({ aspectRatio: '16:9' })), { width: 1280, height: 736 });
    assert.deepEqual(motionSwapSize(normalizeMotionSwapRequest({ resolution: '480p' })), { width: 864, height: 480 });
});

// ── Param → workflow mapping ────────────────────────────────────────────────

check('build: every input lands on the right node', () => {
    const b = build({ prompt: 'cinematic', subject: 'man in blue', resolution: '720p', durationSeconds: 6, steps: 12, sampler: 'euler', scheduler: 'beta' });
    const g = b.graph;
    assertWellFormed(g);
    assert.equal(g[MS_NODE.drivingVideo].inputs.file, VIDEO.name);
    assert.deepEqual(g[MS_NODE.slice].inputs, { video: [MS_NODE.drivingVideo, 0], start_time: 0, duration: 6, strict_duration: false });
    assert.equal(g[MS_NODE.subject].inputs.text, 'man in blue');
    assert.equal(g[MS_NODE.duration].inputs.value, 6);
    assert.equal(b.frames, motionSwapFrames(6));
    assert.deepEqual(g[MS_NODE.resolution].inputs, { aspect_ratio: '9:16 (Portrait Widescreen)', megapixels: 0.9, multiple: 32 });
    assert.equal(g[MS_NODE.motionScale].inputs.megapixels, 0.9);
    assert.equal(g[MS_NODE.noise].inputs.noise_seed, 42);
    assert.equal(b.seed, 42);
    assert.equal(g[MS_NODE.sampler].inputs.sampler_name, 'euler');
    assert.deepEqual([g[MS_NODE.scheduler].inputs.scheduler, g[MS_NODE.scheduler].inputs.steps], ['beta', 12]);
    assert.equal(g[MS_NODE.output].inputs.filename_prefix, 'flypic/test');
    assert.equal(b.outputNodeId, MS_NODE.output);
    const prompt = String(g[MS_NODE.prompt].inputs.value);
    assert.match(prompt, /Replace the man in blue in <Video 1> with the character shown in <Picture 1>/);
    assert.match(prompt, /<Audio 1>/);
    assert.match(prompt, /cinematic$/);
    // Model files come from the spec (shared with the manifest/registry).
    assert.equal(g[MS_NODE.unet].inputs.unet_name, MINIMAX_H3_MODEL_FILES.unet);
    assert.equal(g[MS_NODE.textEncoder].inputs.clip_name, MINIMAX_H3_MODEL_FILES.clip);
    assert.equal(g[MS_NODE.videoVae].inputs.vae_name, MINIMAX_H3_MODEL_FILES.videoVae);
    assert.equal(g[MS_NODE.audioVae].inputs.vae_name, MINIMAX_H3_MODEL_FILES.audioVae);
});

check('build: 1–3 reference images → LoadImage nodes → ref_image_0..2', () => {
    const g = build({ referenceImages: [IMG(1), IMG(2), IMG(3)] }).graph;
    assertWellFormed(g);
    const loads = ofClass(g, 'LoadImage');
    assert.deepEqual(loads.map(([, n]) => n.inputs.image), [IMG(1).name, IMG(2).name, IMG(3).name]);
    const r = g[MS_NODE.ref2v].inputs;
    for (let i = 0; i < 3; i++) assert.deepEqual(r[`ref_images.ref_image_${i}`], [loads[i][0], 0]);
    assert.ok(!('ref_images.ref_image_3' in r));
    assert.match(String(g[MS_NODE.prompt].inputs.value), /<Picture 1>, <Picture 2> and <Picture 3>/);
});

check('build: duration capped by the clip; silent clip / keepAudio=false drops audio links', () => {
    const short = build({ video: { ...VIDEO, duration: 3.5 }, durationSeconds: 10 });
    assert.equal(short.graph[MS_NODE.slice].inputs.duration, 3.5);
    assert.equal(short.frames, motionSwapFrames(3.5));
    for (const g of [build({ video: { ...VIDEO, hasAudio: false } }).graph, build({ keepAudio: false }).graph]) {
        assertWellFormed(g);
        assert.ok(!('ref_video_audios.ref_video_audio_0' in g[MS_NODE.ref2v].inputs));
        assert.ok(!('audio' in g[MS_NODE.createVideo].inputs));
        assert.doesNotMatch(String(g[MS_NODE.prompt].inputs.value), /<Audio/);
    }
});

check('build: random seed when -1; user prompt with tags is used verbatim; VERIFY notes stripped', () => {
    const b = build({ seed: -1 });
    assert.ok(b.seed >= 0 && Number.isSafeInteger(b.seed));
    assert.equal(b.graph[MS_NODE.noise].inputs.noise_seed, b.seed);
    assert.equal(motionSwapPrompt(req({ prompt: '<Picture 1> dances like <Video 1>' })), '<Picture 1> dances like <Video 1>');
    for (const n of Object.values(b.graph)) assert.ok(!n._meta || Object.keys(n._meta).join() === 'title', 'only _meta.title reaches ComfyUI');
    // Dapao's paid-cloud prompt node is never in the graph.
    assert.ok(!Object.values(b.graph).some(n => /Dapao/.test(n.class_type)));
});

check('registry: motion-swap is a local video model needing the H3 bundle + SAM 3.1', () => {
    const m = getLocalModel(MOTION_SWAP_MODEL_ID)!;
    assert.ok(m, 'registered');
    assert.equal(m.type, 'video');
    assert.equal(m.name, 'Motion Swap');
    assert.deepEqual(m.requiredFiles.map(f => f.file).sort(), Object.values(MOTION_SWAP_FILES).sort());
    assert.equal((m.inputSchema.inputs as Record<string, { required: boolean }>).referenceImages.required, true);
    const s = m.summarize(m.normalize({ video: VIDEO, referenceImages: [IMG(1)] }));
    assert.deepEqual([s.width, s.height, s.frames], [736, 1280, 124]);
});

// ── Manifest: detect & reuse H3, pull only what's missing ───────────────────

check('manifest: valid; motion-swap = shared H3 (reuse) + SAM 3.1; no Wan, no custom nodes', () => {
    assert.deepEqual(validateManifest(), []);
    const items = requirementsFor(['video-motion-swap']);
    assert.deepEqual(items.map(r => r.id).sort(), ['h3-clip', 'h3-unet', 'h3-vae-audio', 'h3-vae-video', 'sam3-multiplex', 'workflow:local/motion-swap'].sort());
    for (const id of ['h3-unet', 'h3-clip', 'h3-vae-video', 'h3-vae-audio']) {
        const r = items.find(i => i.id === id) as ModelRequirement;
        assert.equal(r.reuseIfPresent, true, `${id} is detect & reuse`);
        assert.ok(r.features.includes('video-minimax-h3'), `${id} still shared with MiniMax H3 (Local)`);
    }
    const sam3 = items.find(i => i.id === 'sam3-multiplex') as ModelRequirement;
    assert.ok(!sam3.reuseIfPresent);
    assert.equal(sam3.targetSubdir, 'models/checkpoints');
    assert.equal(sam3.filename, MOTION_SWAP_FILES.sam3);
    assert.ok(!items.some(r => r.kind === 'custom_node'), 'every Motion Swap node is core ComfyUI');
    assert.ok(!REQUIREMENTS.some(r => /wan|sam2|controlnet-aux|kjnodes/i.test(r.id)), 'Wan entries removed');
    assert.ok(!REQUIREMENTS.some(r => r.filename === MOTION_SWAP_OPTIONAL_PROMPT_NODE.filename), 'paid-API Dapao pack is never auto-installed');
});

check('manifest: offered by default on 24 GB cards, not on 12 GB', () => {
    assert.ok(recommendedFeatures({ tier: 'high', vramBytes: 24 * GiB }).includes('video-motion-swap'));
    assert.ok(!recommendedFeatures({ tier: 'mid', vramBytes: 12 * GiB }).includes('video-motion-swap'));
});

// In-memory ComfyUI folder + mocked network (every fetch/exec is recorded).
const COMFY = '/fake/ComfyUI';
function fakeIO(initial: Record<string, number>) {
    const files = new Map<string, Uint8Array>(Object.entries(initial).map(([p, n]) => [path.join(COMFY, p), new Uint8Array(n)]));
    const fetched: string[] = [];
    const execs: string[] = [];
    const routes = new Map<string, Uint8Array>();
    const io: InstallerIO = {
        async stat(p) {
            if (files.has(p)) return { size: files.get(p)!.byteLength, mtimeMs: 1, isDirectory: false };
            return [...files.keys()].some(k => k.startsWith(p + path.sep)) ? { size: 0, mtimeMs: 0, isDirectory: true } : null;
        },
        async mkdirp() { /* implicit */ },
        async rename(from, to) { files.set(to, files.get(from)!); files.delete(from); },
        async remove(p) { files.delete(p); },
        async readFile(p) { const d = files.get(p); if (!d) throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' }); return d; },
        async writeFile(p, data) { files.set(p, typeof data === 'string' ? Buffer.from(data) : data); },
        async openAppend(p) {
            return { async write(chunk) { files.set(p, Buffer.concat([files.get(p) ?? Buffer.alloc(0), chunk])); }, async close() { /* no-op */ } };
        },
        read(p) { const d = files.get(p) ?? new Uint8Array(0); return (async function* () { yield d; })(); },
        async freeBytes() { return 500 * GiB; },
        fetch: (async (input: RequestInfo | URL) => {
            const url = String(input);
            fetched.push(url);
            const body = routes.get(url);
            if (!body) throw new TypeError(`no mock for ${url}`);
            return new Response(Buffer.from(body), { status: 200 });
        }) as typeof fetch,
        async exec(cmd, args): Promise<ExecResult> { execs.push([cmd, ...args].join(' ')); return { code: 1, stdout: '', stderr: 'not mocked', notFound: true }; },
        async sleep() { /* instant */ },
        now: () => Date.now(),
    };
    return { io, files, fetched, execs, routes };
}

const H3_PATHS = {
    unet: `models/diffusion_models/${MINIMAX_H3_MODEL_FILES.unet}`,
    clip: `models/text_encoders/${MINIMAX_H3_MODEL_FILES.clip}`,
    videoVae: `models/vae/${MINIMAX_H3_MODEL_FILES.videoVae}`,
    audioVae: `models/vae/${MINIMAX_H3_MODEL_FILES.audioVae}`,
};
// Stand-ins for the user's multi-GB files: tiny, so their size/sha256 do NOT match the manifest.
const H3_INSTALLED = { [H3_PATHS.unet]: 11, [H3_PATHS.clip]: 12, [H3_PATHS.videoVae]: 13, [H3_PATHS.audioVae]: 14 };

check('detector: H3 already installed → reported present (any size, alt folders), only SAM 3.1 to download', async () => {
    const w = fakeIO(H3_INSTALLED);
    const plan = await buildPlan({ comfyPath: COMFY, features: ['video-motion-swap'], io: w.io, buildWorkflow: () => ({}) });
    const status = Object.fromEntries(plan.items.map(i => [i.id, i.status]));
    for (const id of ['h3-unet', 'h3-clip', 'h3-vae-video', 'h3-vae-audio']) assert.equal(status[id], 'present', id);
    assert.equal(status['sam3-multiplex'], 'missing');
    const sam3 = REQUIREMENTS.find(r => r.id === 'sam3-multiplex')!;
    assert.equal(plan.totals.downloadBytes, sam3.sizeBytes, 'only SAM 3.1 counts toward the download');
    assert.equal(plan.features.find(f => f.id === 'video-motion-swap')!.installed, false);
    assert.equal(plan.features.find(f => f.id === 'video-minimax-h3')!.installed, false, 'turbo LoRA still missing for H3 (Local)');
    assert.deepEqual(w.fetched, [], 'planning never touches the network');

    // UNET under models/unet and the text encoder under models/clip count too.
    const alt = fakeIO({ [`models/unet/${MINIMAX_H3_MODEL_FILES.unet}`]: 5, [`models/clip/${MINIMAX_H3_MODEL_FILES.clip}`]: 5, [H3_PATHS.videoVae]: 5, [H3_PATHS.audioVae]: 5 });
    const altPlan = await buildPlan({ comfyPath: COMFY, features: ['video-motion-swap'], io: alt.io, buildWorkflow: () => ({}) });
    assert.ok(['h3-unet', 'h3-clip'].every(id => altPlan.items.find(i => i.id === id)!.status === 'present'));

    // Nothing there at all → H3 is missing and WOULD be downloaded (reuse ≠ never install).
    const empty = await buildPlan({ comfyPath: COMFY, features: ['video-motion-swap'], io: fakeIO({}).io, buildWorkflow: () => ({}) });
    assert.equal(empty.items.find(i => i.id === 'h3-unet')!.status, 'missing');
});

check('installer: reuses the installed H3 (no hash, no re-download), pulls only SAM 3.1, runs no git/pip', async () => {
    const w = fakeIO(H3_INSTALLED);
    // The real SAM3 entry with a tiny stand-in body (size + sha patched) so the mocked download completes.
    const body = new Uint8Array(Buffer.from('fake-sam3-weights'));
    const manifest: Requirement[] = REQUIREMENTS.map(r => r.id === 'sam3-multiplex'
        ? { ...(r as ModelRequirement), sizeBytes: body.byteLength, sha256: createHash('sha256').update(body).digest('hex') }
        : r);
    const sam3Url = (manifest.find(r => r.id === 'sam3-multiplex') as ModelRequirement).source!;
    w.routes.set(sam3Url, body);
    const before = Object.fromEntries(Object.keys(H3_INSTALLED).map(p => [p, w.files.get(path.join(COMFY, p))]));

    const result = await runInstall({ comfyPath: COMFY, apiBase: null, features: ['video-motion-swap'], manifest, io: w.io, buildWorkflow: () => ({ '1': { class_type: 'X', inputs: {} } }), backoffMs: [0] });
    assert.equal(result.ok, true, JSON.stringify(result.failed));
    assert.deepEqual(w.fetched, [sam3Url], 'the only network request is SAM 3.1');
    assert.deepEqual(w.execs, [], 'no custom node install (git/pip) needed');
    assert.deepEqual(result.skipped.sort(), ['h3-clip', 'h3-unet', 'h3-vae-audio', 'h3-vae-video']);
    assert.ok(result.installed.includes('sam3-multiplex'));
    assert.equal(w.files.get(path.join(COMFY, 'models/checkpoints', MOTION_SWAP_FILES.sam3))?.byteLength, body.byteLength);
    for (const [p, data] of Object.entries(before)) assert.equal(w.files.get(path.join(COMFY, p)), data, `${p} left untouched`);
});

// ── Requested length is honored (seconds → frames round trip) ─────────────

check('motion swap: requested seconds honored, capped by the clip, frames on the 17k+5 grid (same table as the cloud)', () => {
    // [requested, clip] → [seconds replaced, frames] — mirrored in flypic-release
    // src/lib/byok/__tests__/video-length.test.ts (localMotionLength).
    const table: [number, number | null, number, number][] = [
        [5, null, 5, 124],
        [5, 12, 5, 124],
        [10, 12, 10, 243],
        [15, 30, 15, 362],
        [20, 30, 15, 362],
        [12, 8, 8, 192],
        [1, 10, 2, 56],
        [7, 7, 7, 175],
    ];
    const vid = (duration: number | null) => (duration == null ? undefined : { name: 'flypic_abcdef.mp4', kind: 'video' as const, duration });
    for (const [req, clip, sec, frames] of table) {
        const seconds = motionSwapDuration({ durationSeconds: req, video: vid(clip) });
        assert.equal(seconds, sec, `${req}s on a ${clip}s clip`);
        assert.equal(motionSwapFrames(seconds), frames, `${req}s on a ${clip}s clip → frames`);
    }
    // Any request in range: frames on the grid, ≤ max, and within one grid step of the request.
    for (let s = 2; s <= 15; s += 0.25) {
        const f = motionSwapFrames(motionSwapDuration({ durationSeconds: s, video: undefined }));
        assert.equal(f % 17, 5, `${s}s`);
        assert.ok(f <= MINIMAX_H3_LIMITS.maxLength, `${s}s ≤ 362 frames`);
        assert.ok(f / 24 >= s - 1e-9 && f / 24 - s < 17 / 24, `${s}s → ${f} frames (${(f / 24).toFixed(2)}s)`);
    }
    // The string the cloud may send ("10") and the alias `duration` are honored too.
    assert.equal(normalizeMotionSwapRequest({ durationSeconds: '10' }).durationSeconds, 10);
    assert.equal(normalizeMotionSwapRequest({ duration: 12 }).durationSeconds, 12);
});

check('MiniMax H3: a seconds `duration` (what /api/models advertises) maps to frames instead of the 5s default', () => {
    // Before: normalize read only `length` (frames), so duration "10" rendered 124 frames (5s).
    for (const d of MINIMAX_H3_DURATIONS) {
        const sec = parseInt(d.label, 10);
        assert.equal(secondsToFrames(sec), d.frames, `${sec}s → ${d.frames}`);
        assert.equal(normalizeMiniMaxH3Request({ duration: String(sec) }).length, d.frames, `duration "${sec}"`);
        assert.equal(normalizeMiniMaxH3Request({ durationSeconds: sec }).length, d.frames, `durationSeconds ${sec}`);
    }
    // Frames win when given; out-of-range is clamped onto the grid (never an invalid 379).
    assert.equal(normalizeMiniMaxH3Request({ length: 243, duration: 5 }).length, 243);
    assert.equal(normalizeMiniMaxH3Request({ length: 400 }).length, 362);
    assert.equal(normalizeMiniMaxH3Request({ duration: 40 }).length, 362);
    assert.equal(normalizeMiniMaxH3Request({}).length, 124);
    for (let s = 0.5; s <= 20; s += 0.5) {
        const req = normalizeMiniMaxH3Request({ mode: 't2v', prompt: 'x', duration: s });
        assert.equal(req.length % 17, 5);
        assert.ok(!validateMiniMaxH3Request(req).some((e) => /Length/.test(e)), `${s}s → valid length ${req.length}`);
    }
    // The advertised enum is exactly the seconds the mapping round-trips.
    const advertised = (getLocalModel('local/minimax-h3')?.inputSchema as { duration: { values: number[] } }).duration.values;
    assert.deepEqual(advertised, MINIMAX_H3_DURATIONS.map((d) => parseInt(d.label, 10)));
});

// ── Run ─────────────────────────────────────────────────────────────────────

(async () => {
    let failed = 0;
    for (const [name, fn] of checks) {
        try {
            await fn();
            console.log(`  ✓ ${name}`);
        } catch (err) {
            failed++;
            console.log(`  ✗ ${name}\n    ${err instanceof Error ? err.stack ?? err.message : String(err)}`);
        }
    }
    console.log(`\n${checks.length - failed}/${checks.length} checks passed`);
    process.exit(failed ? 1 : 0);
})();

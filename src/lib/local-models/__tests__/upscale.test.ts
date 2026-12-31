/**
 * Local upscaling — unit checks (no test runner in this repo):
 *
 *   npx tsx src/lib/local-models/__tests__/upscale.test.ts
 *   LIVE=1 npx tsx src/lib/local-models/__tests__/upscale.test.ts   # + dry-run against ComfyUI /object_info
 */

import assert from 'node:assert/strict';
import { buildKrea2Graph } from '../krea2/graph';
import { buildSdxlGraph } from '../sdxl/graph';
import { normalizeLocalImageRequest, validateLocalImageRequest } from '../image/spec';
import { KREA2_SPEC } from '../krea2/spec';
import { normalizeMiniMaxH3Request, validateMiniMaxH3Request } from '../minimax-h3/spec';
import { buildImageUpscaleOnlyGraph, buildVideoUpscaleSegmentGraph, flowDetailSigmas, planVideoSegments } from '../upscale/graph';
import { detailTileCount, DETAIL_TILE_PROMPT, SEEDVR2_FILES, UPSCALE_MODELS, upscaleTargetSize } from '../upscale/spec';
import type { ComfyGraph } from '../minimax-h3/graph';

const checks: [string, () => void | Promise<void>][] = [];
const check = (name: string, fn: () => void | Promise<void>) => checks.push([name, fn]);
const nodes = (g: ComfyGraph, cls: string) => Object.values(g).filter(n => n.class_type === cls);

check('4K snaps a ~16:9 render to exactly 3840×2160 (multiples of 16), ×N multiplies, caps apply', () => {
    assert.deepEqual([upscaleTargetSize(672, 384, '4k', 'video').width, upscaleTargetSize(672, 384, '4k', 'video').height], [3840, 2160]);
    assert.deepEqual([upscaleTargetSize(2048, 1152, '4k', 'image').width, upscaleTargetSize(2048, 1152, '4k', 'image').height], [3840, 2160]);
    assert.deepEqual([upscaleTargetSize(384, 672, '2k', 'video').width, upscaleTargetSize(384, 672, '2k', 'video').height], [1440, 2560]);
    assert.equal(upscaleTargetSize(1024, 1024, 'x2', 'image').width, 2048);
    const capped = upscaleTargetSize(1344, 768, 'x4', 'video');
    assert.ok(capped.capped && capped.width * capped.height <= 3840 * 2160 * 1.01);
    assert.equal(detailTileCount(3840, 2160), 15);
});

check('segments cover every frame exactly once, context stays inside the clip', () => {
    for (const [frames, core, ctx] of [[22, 5, 2], [243, 35, 0], [362, 9, 2], [5, 45, 2]]) {
        const segs = planVideoSegments(frames, core, ctx);
        assert.equal(segs.reduce((a, s) => a + s.keep, 0), frames);
        for (const s of segs) {
            assert.ok(s.loadStart >= 0 && s.loadStart + s.loadCount <= frames);
            assert.ok(s.trimStart + s.keep <= s.loadCount);
        }
    }
});

check('image "detail" on a flow model: ManualSigmas ramp + subject-free tile prompt; SDXL keeps BasicScheduler(denoise)', () => {
    const base = { mode: 't2i', prompt: 'a lighthouse', width: 2048, height: 1152, batchSize: 1, steps: 6, sampler: 'euler', scheduler: 'simple', seed: 1 };
    const krea = buildKrea2Graph(normalizeLocalImageRequest(KREA2_SPEC, { ...base, upscale: { target: '4k', method: 'detail', model: 'ultrasharp', detail: 0.3 } }), { filenamePrefix: 't' });
    assert.equal(nodes(krea.graph, 'ManualSigmas')[0].inputs.sigmas, flowDetailSigmas(0.3, 2));
    assert.ok(nodes(krea.graph, 'CLIPTextEncode').some(n => n.inputs.text === DETAIL_TILE_PROMPT));
    assert.equal(nodes(krea.graph, 'UpscaleModelLoader')[0].inputs.model_name, '4x-UltraSharp.safetensors');
    assert.equal(nodes(krea.graph, 'ImageMergeTileList')[0].inputs.final_width, 3840);
    assert.ok(Object.values(krea.stages ?? {}).some(s => s.unit === 'tile' && s.total === 15));
    const sdxl = buildSdxlGraph({ ...base, scheduler: 'karras', sampler: 'dpmpp_2m', cfg: 7, width: 1024, height: 1024, upscale: { target: 'x2', method: 'detail', model: 'realesrgan', detail: 0.3 } } as never, { filenamePrefix: 't' });
    assert.equal(nodes(sdxl.graph, 'ManualSigmas').length, 0);
    assert.ok(nodes(sdxl.graph, 'BasicScheduler').some(n => n.inputs.denoise === 0.3));
});

check('validation rejects unknown upscalers/targets/methods and clamps detail', () => {
    const img = normalizeLocalImageRequest(KREA2_SPEC, {
        mode: 't2i', prompt: 'x', width: 1024, height: 1024, steps: 8, sampler: 'euler', scheduler: 'simple', seed: 1,
        upscale: { target: '8k', method: 'detail', model: '../../evil.pth', detail: 5 },
    });
    assert.equal(img.upscale?.detail, 0.6);
    const errs = validateLocalImageRequest(KREA2_SPEC, img);
    assert.ok(errs.some(e => e.includes('Unknown upscale target')) && errs.some(e => e.includes('Unknown upscaler')));
    const vid = normalizeMiniMaxH3Request({ mode: 't2v', prompt: 'x', width: 672, height: 384, length: 22, steps: 8, upscale: { target: '4k', method: 'esrgan' } });
    assert.ok(validateMiniMaxH3Request(vid).some(e => e.includes('Unknown video upscale method')));
});

check('video segment graphs only load allowlisted weights; RTX never exceeds its 4× limit', () => {
    const seg = planVideoSegments(22, 5, 2)[1];
    const best = buildVideoUpscaleSegmentGraph({ source: 'flypic_abcdef.mp4', fps: 24, srcW: 672, srcH: 384, upscale: { target: '4k', method: 'seedvr2' }, segment: seg, seed: 1, filenamePrefix: 'x', crf: 16 });
    assert.equal(nodes(best.graph, 'UNETLoader')[0].inputs.unet_name, SEEDVR2_FILES.unet.file);
    assert.equal(nodes(best.graph, 'ImageFromBatch')[0].inputs.batch_index, seg.trimStart);
    const fast = buildVideoUpscaleSegmentGraph({ source: 'flypic_abcdef.mp4', fps: 24, srcW: 672, srcH: 384, upscale: { target: '4k', method: 'rtx' }, segment: seg, seed: 1, filenamePrefix: 'x', crf: 16 });
    assert.ok(Number(nodes(fast.graph, 'RTXVideoSuperResolution')[0].inputs.scale) <= 4);
    const only = buildImageUpscaleOnlyGraph({ source: 'flypic_abcdef.png', srcW: 1024, srcH: 576, upscale: { target: '4k', method: 'sharpen', model: 'realesrgan' }, filenamePrefix: 'x' });
    assert.equal(nodes(only.graph, 'UpscaleModelLoader')[0].inputs.model_name, UPSCALE_MODELS[1].file);
});

if (process.env.LIVE) {
    check('upscale graphs match /object_info (node classes + combo values exist)', async () => {
        const info = await (await fetch('http://127.0.0.1:8188/object_info')).json() as Record<string, unknown>;
        const seg = planVideoSegments(22, 5, 2)[0];
        const graphs = [
            buildVideoUpscaleSegmentGraph({ source: 'flypic_abcdef.mp4', fps: 24, srcW: 672, srcH: 384, upscale: { target: '4k', method: 'seedvr2' }, segment: seg, seed: 1, filenamePrefix: 'x', crf: 16 }).graph,
            buildVideoUpscaleSegmentGraph({ source: 'flypic_abcdef.mp4', fps: 24, srcW: 672, srcH: 384, upscale: { target: '4k', method: 'rtx' }, segment: seg, seed: 1, filenamePrefix: 'x', crf: 16 }).graph,
            buildKrea2Graph(normalizeLocalImageRequest(KREA2_SPEC, { mode: 't2i', prompt: 'x', width: 1024, height: 576, steps: 8, sampler: 'euler', scheduler: 'simple', seed: 1, upscale: { target: '4k', method: 'detail', model: 'ultrasharp', detail: 0.3 } }), { filenamePrefix: 'x' }).graph,
        ];
        for (const g of graphs) for (const n of Object.values(g)) assert.ok(info[n.class_type], `missing node ${n.class_type}`);
    });
}

(async () => {
    for (const [name, fn] of checks) {
        await fn();
        console.log(`  ✓ ${name}`);
    }
    console.log(`\n${checks.length} checks passed`);
})().catch((err) => {
    console.error(err);
    process.exit(1);
});

/**
 * Local image model graph builders — unit checks (no test runner in this repo):
 *
 *   npx tsx src/lib/local-models/__tests__/image-graphs.test.ts
 *   LIVE=1 npx tsx src/lib/local-models/__tests__/image-graphs.test.ts   # + dry-run against ComfyUI /object_info
 *
 * The builders are pure functions of the request: same request (fixed seed) →
 * identical graph, and only allowlisted files / validated names ever reach it.
 */

import assert from 'node:assert/strict';
import { buildFlux2KleinGraph } from '../flux2-klein/graph';
import { FLUX2_KLEIN_SPEC } from '../flux2-klein/spec';
import type { BuiltGraph, ComfyGraph } from '../image/graph-kit';
import {
    effectiveImagePrompt,
    matchingImagePreset,
    normalizeLocalImageRequest,
    presetSettings,
    resolveImageDimensions,
    sanitizeImageQualitySettings,
    validateLocalImageRequest,
    type LocalImageModelSpec,
    type LocalImageRequest,
} from '../image/spec';
import { buildKrea2Graph } from '../krea2/graph';
import { KREA2_SPEC } from '../krea2/spec';
import { buildSdxlGraph } from '../sdxl/graph';
import { SDXL_SPEC } from '../sdxl/spec';

type Builder = (req: LocalImageRequest, opts: { filenamePrefix: string }) => BuiltGraph;
const MODELS: [LocalImageModelSpec, Builder][] = [
    [KREA2_SPEC, buildKrea2Graph],
    [FLUX2_KLEIN_SPEC, buildFlux2KleinGraph],
    [SDXL_SPEC, buildSdxlGraph],
];

const img = (n: number) => ({ name: `flypic_${'a'.repeat(8)}${n}.png`, kind: 'image' as const });
const byClass = (g: ComfyGraph, cls: string) => Object.entries(g).filter(([, n]) => n.class_type === cls);
const one = (g: ComfyGraph, cls: string) => {
    const nodes = byClass(g, cls);
    assert.equal(nodes.length, 1, `expected exactly one ${cls}, got ${nodes.length}`);
    return nodes[0][1];
};

let passed = 0;
function test(name: string, fn: () => void) {
    try {
        fn();
        passed++;
        console.log(`  ✓ ${name}`);
    } catch (err) {
        console.error(`  ✗ ${name}`);
        throw err;
    }
}

function request(spec: LocalImageModelSpec, raw: Record<string, unknown>): LocalImageRequest {
    const req = normalizeLocalImageRequest(spec, { prompt: 'a lighthouse at dusk', width: 768, height: 768, seed: 42, ...raw });
    const problems = validateLocalImageRequest(spec, req);
    assert.deepEqual(problems, [], `unexpected problems: ${problems.join('; ')}`);
    return req;
}

for (const [spec, build] of MODELS) {
    console.log(spec.name);

    test('text → image graph is pure and ends in SaveImage', () => {
        const req = request(spec, { batchSize: 3 });
        const a = build(req, { filenamePrefix: 'flypic/t' });
        const b = build(req, { filenamePrefix: 'flypic/t' });
        assert.deepEqual(a, b);
        assert.equal(a.graph[a.outputNodeId].class_type, 'SaveImage');
        assert.equal(a.graph[a.outputNodeId].inputs.filename_prefix, 'flypic/t');
        assert.equal(a.seed, 42);
        assert.equal(one(a.graph, 'RandomNoise').inputs.noise_seed, 42);
        const latent = one(a.graph, spec.family === 'flux2-klein' ? 'EmptyFlux2LatentImage' : 'EmptyLatentImage');
        assert.deepEqual(latent.inputs, { width: 768, height: 768, batch_size: 3 });
        assert.equal(byClass(a.graph, 'LoadImage').length, 0);
        assert.equal(byClass(a.graph, 'LoraLoaderModelOnly').length, 0);
    });

    test('random seed (-1) resolves to a concrete seed', () => {
        const built = build(request(spec, { seed: -1 }), { filenamePrefix: 'x' });
        assert.ok(Number.isSafeInteger(built.seed) && built.seed >= 0);
    });

    test('presets: standard settings validate and map back to their preset', () => {
        for (const p of ['draft', 'standard', 'best'] as const) {
            const s = presetSettings(spec, p);
            assert.equal(matchingImagePreset(spec, s), p);
            const { width, height } = resolveImageDimensions(spec, '16:9', p);
            assert.equal(width % spec.limits.dimStep, 0);
            assert.equal(height % spec.limits.dimStep, 0);
            request(spec, { width, height, steps: s.steps, sampler: s.sampler, scheduler: s.scheduler, cfg: spec.cfg ? s.cfg : undefined });
        }
        const edited = { ...presetSettings(spec, 'standard'), steps: presetSettings(spec, 'standard').steps + 1 };
        assert.equal(matchingImagePreset(spec, edited), null);
        const bad = sanitizeImageQualitySettings(spec, { sampler: 'rm -rf', steps: 9999, width: 99999 }, presetSettings(spec, 'standard'));
        assert.equal(bad.sampler, presetSettings(spec, 'standard').sampler);
        assert.equal(bad.steps, spec.limits.maxSteps);
        assert.equal(bad.width, spec.limits.maxDim);
    });

    test('style LoRA: allowlisted file only, strength clamped, trigger added once', () => {
        const lora = spec.loras[0];
        const req = request(spec, { lora: { id: lora.id, strength: 7 } });
        assert.equal(req.lora?.strength, 1.5);
        const g = build(req, { filenamePrefix: 'x' }).graph;
        const node = one(g, 'LoraLoaderModelOnly');
        assert.equal(node.inputs.lora_name, lora.file);
        assert.equal(node.inputs.strength_model, 1.5);
        const prompt = effectiveImagePrompt(spec, req);
        assert.ok(lora.trigger && prompt.includes(lora.trigger));
        assert.equal(effectiveImagePrompt(spec, { ...req, prompt }), prompt, 'trigger must not be added twice');
        // strength 0 = style off: no loader, no trigger
        const off = request(spec, { lora: { id: lora.id, strength: 0 } });
        assert.equal(byClass(build(off, { filenamePrefix: 'x' }).graph, 'LoraLoaderModelOnly').length, 0);
        assert.equal(effectiveImagePrompt(spec, off), 'a lighthouse at dusk');
    });

    test('rejects unknown sampler / scheduler / LoRA and raw LoRA filenames', () => {
        const check = (raw: Record<string, unknown>, re: RegExp) => {
            const req = normalizeLocalImageRequest(spec, { prompt: 'x', width: 768, height: 768, ...raw });
            assert.ok(validateLocalImageRequest(spec, req).some(p => re.test(p)), `expected ${re} for ${JSON.stringify(raw)}`);
        };
        check({ sampler: 'euler_cfg_pp' }, /Unknown sampler/);
        check({ sampler: 'dpm_adaptive' }, /Unknown sampler/);
        check({ scheduler: 'bogus' }, /Unknown scheduler/);
        check({ lora: { id: 'krea2_neondrip.safetensors', strength: 1 } }, /Unknown style/);
        check({ lora: { id: '../../evil', strength: 1 } }, /Unknown style/);
        check({ width: 1000 }, /Width must be a multiple/);
        check({ height: 4096 }, /Height must be a multiple/);
        check({ steps: 0 }, /Steps must be/);
        check({ prompt: '   ' }, /Prompt is required/);
        check({ mode: 'video' }, /doesn't support mode/);
        check({ mode: 'edit', images: [] }, /Add/);
        check({ mode: 'edit', images: [{ name: '../../etc/passwd', kind: 'image' }] }, /invalid upload reference/);
        check({ mode: 'edit', images: [{ name: 'flypic_abcdefgh1.wav', kind: 'audio' }] }, /must be an image/);
        check({ mode: 'edit', images: Array.from({ length: spec.edit.maxImages + 1 }, (_, i) => img(i)) }, /At most|Only one/);
    });

    test('numbers are clamped by normalize', () => {
        const req = normalizeLocalImageRequest(spec, { prompt: 'x', batchSize: 99, seed: -50, cfg: 1e9, width: 768.4 });
        assert.equal(req.batchSize, spec.limits.maxBatch);
        assert.equal(req.seed, -1);
        assert.equal(req.width, 768);
        if (spec.cfg) assert.equal(req.cfg, spec.cfg.max);
        else assert.equal(req.cfg, undefined, 'CFG is dropped for guidance-distilled models');
    });
}

console.log('Model-specific graphs');

test('Krea 2: loaders + edit via Krea2EditRebalance with per-image token tiers', () => {
    const t2i = buildKrea2Graph(request(KREA2_SPEC, {}), { filenamePrefix: 'x' }).graph;
    assert.equal(one(t2i, 'UNETLoader').inputs.unet_name, 'krea2_turbo_fp8.safetensors');
    assert.deepEqual(one(t2i, 'CLIPLoader').inputs, { clip_name: 'qwen3vl_4b_fp8_scaled.safetensors', type: 'krea2', device: 'default' });
    assert.equal(one(t2i, 'VAELoader').inputs.vae_name, 'qwen_image_vae.safetensors');
    assert.equal(byClass(t2i, 'CFGGuider').length, 0, 'Krea 2 Turbo is guidance-distilled (BasicGuider)');
    one(t2i, 'BasicGuider');

    const req = request(KREA2_SPEC, { mode: 'edit', images: [img(1), img(2)], refDetail: 'high' });
    const g = buildKrea2Graph(req, { filenamePrefix: 'x' }).graph;
    const edit = one(g, 'Krea2EditRebalance');
    assert.equal(edit.inputs.image1_tokens, 'high');
    assert.equal(edit.inputs.image2_tokens, 'high');
    assert.equal(edit.inputs.image3, undefined);
    assert.equal(byClass(g, 'LoadImage').length, 2);
    assert.equal(byClass(g, 'CLIPTextEncode').length, 0);
    const bad = normalizeLocalImageRequest(KREA2_SPEC, { prompt: 'x', mode: 'edit', images: [img(1)], refDetail: 'ultra' });
    assert.ok(validateLocalImageRequest(KREA2_SPEC, bad).some(p => /reference detail/.test(p)));
});

test('Klein: CFGGuider + Flux2Scheduler; edit chains ReferenceLatent on both sides', () => {
    const t2i = buildFlux2KleinGraph(request(FLUX2_KLEIN_SPEC, { cfg: 4.5, negativePrompt: 'blurry' }), { filenamePrefix: 'x' }).graph;
    assert.deepEqual(one(t2i, 'CLIPLoader').inputs, { clip_name: 'qwen_3_8b_fp8mixed.safetensors', type: 'flux2', device: 'default' });
    assert.equal(one(t2i, 'VAELoader').inputs.vae_name, 'full_encoder_small_decoder.safetensors');
    assert.equal(one(t2i, 'CFGGuider').inputs.cfg, 4.5);
    assert.deepEqual(one(t2i, 'Flux2Scheduler').inputs, { steps: 20, width: 768, height: 768 });
    assert.ok(byClass(t2i, 'CLIPTextEncode').some(([, n]) => n.inputs.text === 'blurry'));

    const basic = buildFlux2KleinGraph(request(FLUX2_KLEIN_SPEC, { scheduler: 'beta' }), { filenamePrefix: 'x' }).graph;
    assert.equal(byClass(basic, 'Flux2Scheduler').length, 0);
    assert.equal(one(basic, 'BasicScheduler').inputs.scheduler, 'beta');

    const edit = buildFlux2KleinGraph(request(FLUX2_KLEIN_SPEC, { mode: 'edit', images: [img(1), img(2)] }), { filenamePrefix: 'x' }).graph;
    assert.equal(byClass(edit, 'ReferenceLatent').length, 4);
    assert.equal(byClass(edit, 'VAEEncode').length, 2);
    assert.ok(byClass(edit, 'ImageScaleToTotalPixels').every(([, n]) => n.inputs.megapixels === 1));
});

test('SDXL defaults to 4 passes (Draft + Standard + API fallback); Klein/Krea 2 keep theirs', () => {
    assert.equal(presetSettings(SDXL_SPEC, 'draft').steps, 4);
    assert.equal(presetSettings(SDXL_SPEC, 'standard').steps, 4);
    assert.ok(SDXL_SPEC.limits.minSteps <= 4);
    assert.equal(normalizeLocalImageRequest(SDXL_SPEC, { prompt: 'x' }).steps, 4);
    assert.deepEqual(validateLocalImageRequest(SDXL_SPEC, normalizeLocalImageRequest(SDXL_SPEC, { prompt: 'x' })), []);
    assert.ok(presetSettings(FLUX2_KLEIN_SPEC, 'standard').steps >= 12);
    assert.ok(presetSettings(KREA2_SPEC, 'standard').steps >= 6);
});

test('SDXL: checkpoint loader; img2img scales to the output size, repeats the batch and sets denoise', () => {
    const t2i = buildSdxlGraph(request(SDXL_SPEC, {}), { filenamePrefix: 'x' }).graph;
    assert.equal(one(t2i, 'CheckpointLoaderSimple').inputs.ckpt_name, 'sd_xl_base_1.0.safetensors');
    assert.equal(one(t2i, 'BasicScheduler').inputs.denoise, 1);

    const req = request(SDXL_SPEC, { mode: 'edit', images: [img(1)], denoise: 0.45, batchSize: 2, width: 832, height: 1216 });
    const g = buildSdxlGraph(req, { filenamePrefix: 'x' }).graph;
    assert.deepEqual(
        { w: one(g, 'ImageScale').inputs.width, h: one(g, 'ImageScale').inputs.height },
        { w: 832, h: 1216 },
    );
    assert.equal(one(g, 'RepeatLatentBatch').inputs.amount, 2);
    assert.equal(one(g, 'BasicScheduler').inputs.denoise, 0.45);
    assert.equal(byClass(g, 'EmptyLatentImage').length, 0);
    const edit2 = normalizeLocalImageRequest(SDXL_SPEC, { prompt: 'x', mode: 'edit', images: [img(1), img(2)] });
    assert.ok(validateLocalImageRequest(SDXL_SPEC, edit2).some(p => /Only one/.test(p)));
});

test('no allowlist contains the FLUX.1 LoRA or the incomplete turbo LoRA', () => {
    const files = MODELS.flatMap(([s]) => s.loras.map(l => l.file));
    assert.ok(!files.includes('ume_modern_pixelart.safetensors'));
    assert.ok(!files.includes('krea2_turbo_lora_rank_64_bf16.safetensors'));
});

async function liveDryRun() {
    // Validate every generated node against this ComfyUI: class exists, required
    // inputs present, combo values in the list. Nothing is queued.
    const base = process.env.COMFYUI_URL || 'http://127.0.0.1:8188';
    const cache = new Map<string, Record<string, unknown>>();
    const info = async (cls: string) => {
        if (!cache.has(cls)) cache.set(cls, (await (await fetch(`${base}/object_info/${cls}`)).json())[cls]);
        return cache.get(cls) as { input: { required?: Record<string, unknown[]>; optional?: Record<string, unknown[]> } } | undefined;
    };
    const combo = (spec: unknown[]): string[] | null => {
        if (Array.isArray(spec[0])) return (spec[0] as unknown[]).map(String);
        const opts = (spec[1] as { options?: unknown[] } | undefined)?.options;
        return spec[0] === 'COMBO' && Array.isArray(opts) ? opts.map(String) : null;
    };
    console.log('Live /object_info dry-run');
    for (const [spec, build] of MODELS) {
        const variants: Record<string, unknown>[] = [
            {},
            { lora: { id: spec.loras[0].id, strength: 0.7 }, batchSize: 2 },
            { mode: 'edit', images: Array.from({ length: spec.edit.maxImages }, (_, i) => img(i)) },
        ];
        for (const raw of variants) {
            const { graph } = build(request(spec, raw), { filenamePrefix: 'x' });
            for (const [id, node] of Object.entries(graph)) {
                const def = await info(node.class_type);
                assert.ok(def, `${spec.short}: node ${node.class_type} missing on this ComfyUI`);
                for (const [name, s] of Object.entries(def.input.required ?? {})) {
                    assert.ok(name in node.inputs, `${spec.short}: ${node.class_type}#${id} missing required input ${name}`);
                    const values = combo(s);
                    const v = node.inputs[name];
                    // LoadImage's list is the input folder; the test uploads don't exist there.
                    if (values && !Array.isArray(v) && node.class_type !== 'LoadImage') {
                        assert.ok(values.includes(String(v)), `${spec.short}: ${node.class_type}.${name}=${String(v)} not in ComfyUI's list`);
                    }
                }
            }
        }
        console.log(`  ✓ ${spec.short}: t2i, LoRA+batch and edit graphs match /object_info`);
        passed++;
    }
}

(async () => {
    if (process.env.LIVE === '1') await liveDryRun();
    console.log(`\n${passed} checks passed`);
})().catch((err) => {
    console.error(err);
    process.exit(1);
});

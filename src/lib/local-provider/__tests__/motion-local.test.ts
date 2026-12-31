/**
 * Local Motion Swap on the Motion Transfer surface — fake DB, no network,
 * no generation.
 *
 *  - the catalog motion-swap entry is the MiniMax H3 character-replacement schema (not Wan)
 *  - an online worker's advertised inputSchema wins over the catalog copy
 *  - local video models are merged into the motion picker list (ready only while a worker is online)
 *  - the schema drives the controls + params; the motion-transfer form routes to a local job
 */
import { clock, fakePrisma, resetDb, rows, seedUser } from '../../provider-jobs/__tests__/fake-db';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { catalogLocalModel, LOCAL_BADGE } from '../catalog';
import { registerWorker, localModelsForUser } from '../workers';
import { routeLocalGeneration, localJobInput } from '../route';
import {
    localMotionModelsFrom,
    localSchemaFields,
    localParamDefaults,
    localMotionParams,
    localMotionBody,
    isLocalMotionKey,
} from '../motion-local';
import { MOTION_MODELS } from '../../motion-models';

const USER = 'user_motion_local';
const VIDEO = 'https://flypic-media.fly.storage.tigris.dev/uploads/drive.mp4';
const IMG = (i: number) => `https://flypic-media.fly.storage.tigris.dev/uploads/char-${i}.png`;
const ld = () => ({ prisma: fakePrisma, now: () => clock.now });

beforeEach(() => {
    resetDb();
    seedUser(USER, 'pro'); // FlyPic Desktop is Pro-only
});

test('catalog motion-swap is the MiniMax H3 character-replacement schema', () => {
    const def = catalogLocalModel('motion-swap')!;
    assert.ok(def);
    assert.equal(def.type, 'video');
    assert.deepEqual(def.requiredInputs, ['video', 'referenceImages']);
    assert.match(def.description, /MiniMax H3/);
    assert.doesNotMatch(JSON.stringify(def), /Wan|faceStrength|poseStrength|cfg|"frames"|"fps"/);
    const s = def.inputSchema as any;
    assert.equal(s.family, 'minimax-h3-character-replacement');
    assert.equal(s.inputs.video.required, true);
    assert.deepEqual([s.inputs.referenceImages.min, s.inputs.referenceImages.max], [1, 3]);
    assert.equal(s.inputs.prompt.required, false);
    assert.equal(s.subject.default, 'person');
    assert.deepEqual(s.resolution.values, ['480p', '576p', '720p']);
    assert.equal(s.resolution.default, '720p');
    assert.deepEqual(s.aspect_ratio.values, ['auto', '1:1', '2:3', '3:2', '3:4', '4:3', '9:16', '16:9', '21:9']);
    assert.equal(s.aspect_ratio.default, 'auto');
    assert.deepEqual([s.durationSeconds.min, s.durationSeconds.max, s.durationSeconds.default], [2, 15, 5]);
    assert.deepEqual([s.steps.min, s.steps.max, s.steps.default], [1, 50, 20]);
    assert.deepEqual(s.sampler.values, ['res_multistep', 'euler', 'euler_ancestral', 'dpmpp_2m', 'uni_pc']);
    assert.equal(s.sampler.default, 'res_multistep');
    assert.deepEqual(s.scheduler.values, ['simple', 'normal', 'beta', 'sgm_uniform', 'karras']);
    assert.equal(s.scheduler.default, 'simple');
    assert.equal(s.seed.default, -1);
    assert.equal(s.keepAudio.default, true);

    const fields = localSchemaFields(s).map((f) => f.key);
    assert.deepEqual(fields, ['subject', 'resolution', 'aspect_ratio', 'durationSeconds', 'steps', 'sampler', 'scheduler', 'seed', 'keepAudio']);
});

test('local motion swap merges into the picker: offline = catalog schema + hint, online = worker schema + ready', async () => {
    // Offline: listed from the catalog, not ready, "open FlyPic Desktop" hint.
    let picker = localMotionModelsFrom(await localModelsForUser(USER, 'video', ld()));
    assert.equal(picker.length, 1);
    let ms = picker[0];
    assert.equal(ms.key, 'local:motion-swap');
    assert.ok(isLocalMotionKey(ms.key));
    assert.ok(!MOTION_MODELS.some((m) => m.key === ms.key), 'no clash with cloud motion keys');
    assert.equal(ms.ready, false);
    assert.equal(ms.schemaSource, 'catalog');
    assert.equal(ms.badge, LOCAL_BADGE);
    assert.match(ms.hint, /Open FlyPic Desktop/);
    assert.deepEqual(ms.images, { min: 1, max: 3 });
    assert.equal(ms.fields.length, 9);

    // Online worker advertising its own (here: tweaked) schema → that schema wins.
    const advertised = JSON.parse(JSON.stringify(catalogLocalModel('motion-swap')!.inputSchema));
    advertised.steps.default = 24;
    advertised.extraKnob = { type: 'boolean', default: false };
    const reg = await registerWorker(USER, { machineId: 'm-1', name: 'Desk', comfyuiUp: true,
        models: [
            { modelId: 'motion-swap', name: 'Motion Swap', type: 'video', description: 'Worker says H3', inputSchema: advertised },
            { modelId: 'minimax-h3', name: 'MiniMax H3 (Local)', type: 'video', inputSchema: { inputs: { prompt: { type: 'string' } } } },
        ] }, ld());
    assert.equal(reg.status, 200);
    picker = localMotionModelsFrom(await localModelsForUser(USER, 'video', ld()));
    assert.deepEqual(picker.map((m) => m.modelId), ['motion-swap'], 'only video+reference-image schemas are motion models');
    ms = picker[0];
    assert.equal(ms.ready, true);
    assert.equal(ms.schemaSource, 'worker');
    assert.equal(ms.description, 'Worker says H3');
    assert.equal(ms.fields.find((f) => f.key === 'steps')!.default, 24);
    assert.ok(ms.fields.some((f) => f.key === 'extraKnob'));
    assert.match(ms.hint, /runs on your machine/);
});

test('schema params: defaults, clamping, and the motion-transfer form routes to a local motion job', async () => {
    const ms = localMotionModelsFrom(await localModelsForUser(USER, 'video', ld()))[0];
    const defaults = localParamDefaults(ms.fields);
    assert.deepEqual(defaults, {
        subject: 'person', resolution: '720p', aspect_ratio: 'auto', durationSeconds: 5, steps: 20,
        sampler: 'res_multistep', scheduler: 'simple', seed: -1, keepAudio: true,
    });
    const params = localMotionParams(ms.fields, { ...defaults, steps: 99, durationSeconds: 1, sampler: 'bogus', seed: '', subject: ' woman in red ', keepAudio: false, aspect_ratio: '9:16' });
    assert.deepEqual(params, {
        subject: 'woman in red', resolution: '720p', aspect_ratio: '9:16', durationSeconds: 2, steps: 50,
        scheduler: 'simple', seed: -1, keepAudio: false,
    });

    const form = new FormData();
    form.append('model', 'motion-swap');
    [1, 2, 3].forEach((i) => form.append('imageUrls', IMG(i)));
    form.append('videoUrl', VIDEO);
    form.append('prompt', 'keep the lighting');
    form.append('params', JSON.stringify(params));
    const body = localMotionBody(form);
    const { input, error } = localJobInput(body);
    assert.equal(error, null);
    assert.equal(input.video, VIDEO);
    assert.deepEqual(input.referenceImages, [IMG(1), IMG(2), IMG(3)]);
    assert.equal(input.prompt, 'keep the lighting');
    for (const [k, v] of Object.entries(params)) assert.deepEqual(input[k], v, k);

    // No worker → 409 open-desktop; worker online → durable local 'motion-transfer' job, free.
    const off = await routeLocalGeneration({ userId: USER, modelId: 'motion-swap', body }, { local: ld() });
    assert.equal(off!.status, 409);
    await registerWorker(USER, { machineId: 'm-1', comfyuiUp: true, models: [{ modelId: 'motion-swap', type: 'video' }] }, ld());
    const noRefs = await routeLocalGeneration({ userId: USER, modelId: 'motion-swap', body: { video: VIDEO } }, { local: ld() });
    assert.equal(noRefs!.status, 400);
    assert.deepEqual(noRefs!.body.missing, ['referenceImages']);
    const ok = await routeLocalGeneration({ userId: USER, modelId: 'motion-swap', body }, { local: ld(), jobs: { prisma: fakePrisma, now: () => clock.now } as any });
    assert.equal(ok!.status, 202);
    assert.equal(ok!.body.provider, 'local');
    assert.equal(ok!.body.creditsUsed, 0);
    const job = rows('job').find((j: any) => j.id === ok!.body.jobId) as any;
    assert.ok(job, 'job row');
    assert.equal(job.type, 'motion-transfer', 'job kind');
    assert.equal(job.provider, 'local');
    const stored = JSON.stringify(job);
    for (const k of Object.keys(params)) assert.ok(stored.includes(`"${k}"`), `job carries ${k}`);
});

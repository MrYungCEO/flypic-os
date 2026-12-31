/**
 * The studio's generate modal (UnifiedStudio Motion mode) and the Motion
 * Transfer page share one motion selection model — fake DB, no network, no
 * generation.
 *
 *  - the picker list (motionPickerGroups) includes the local Motion Swap when
 *    a FlyPic Desktop worker is online (ready), and lists it greyed when not
 *  - a local key resolves to the local video limits + local readiness, and an
 *    unlisted local key falls back to the default cloud model
 *  - localMotionForm shapes a body the route turns into a valid local job input
 *  - UnifiedStudio actually feeds local models to both of its motion pickers
 */
import { clock, fakePrisma, resetDb, seedUser } from '../../provider-jobs/__tests__/fake-db';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { registerWorker, localModelsForUser } from '../workers';
import { localJobInput } from '../route';
import { localMotionModelsFrom, localMotionBody, localParamDefaults } from '../motion-local';
import {
    LOCAL_MOTION_VIDEO,
    localMotionForm,
    motionPickerGroups,
    motionSelectionFacts,
    resolveMotionSelection,
} from '../motion-selection';
import { DEFAULT_MOTION_MODEL_KEY, MOTION_MODELS } from '../../motion-models';

const USER = 'user_motion_selection';
const VIDEO = 'https://flypic-media.fly.storage.tigris.dev/uploads/drive.mp4';
const IMG = (i: number) => `https://flypic-media.fly.storage.tigris.dev/uploads/char-${i}.png`;
const ld = () => ({ prisma: fakePrisma, now: () => clock.now });

beforeEach(() => {
    resetDb();
    seedUser(USER, 'pro'); // FlyPic Desktop is Pro-only
});

const localModels = async () => localMotionModelsFrom(await localModelsForUser(USER, 'video', ld()));

test('generate modal model list includes the local Motion Swap — ready while a worker is online', async () => {
    // Offline: listed (FlyPic Desktop group first) but not selectable.
    let groups = motionPickerGroups(await localModels());
    assert.equal(groups[0].id, 'local');
    assert.equal(groups[0].label, 'FlyPic Desktop');
    let entry = groups[0].entries.find((e) => e.key === 'local:motion-swap')!;
    assert.ok(entry, 'local motion swap listed');
    assert.equal(entry.source, 'local');
    assert.equal(entry.source === 'local' && entry.model.ready, false);

    // Every cloud model is still listed after the local group.
    const cloudKeys = groups.slice(1).flatMap((g) => g.entries.map((e) => e.key));
    assert.deepEqual([...cloudKeys].sort(), MOTION_MODELS.map((m) => m.key).sort());

    // Worker online advertising motion-swap → the same entry is ready.
    const reg = await registerWorker(USER, { machineId: 'm-1', name: 'Desk', comfyuiUp: true,
        models: [{ modelId: 'motion-swap', name: 'Motion Swap', type: 'video' }] }, ld());
    assert.equal(reg.status, 200);
    groups = motionPickerGroups(await localModels());
    entry = groups[0].entries.find((e) => e.key === 'local:motion-swap')!;
    assert.equal(entry.source === 'local' && entry.model.ready, true);

    // No local models at all → no FlyPic Desktop group (cloud-only list unchanged).
    assert.ok(motionPickerGroups([]).every((g) => g.id !== 'local'));
});

test('selection: local key → local limits + readiness; unlisted local key → default cloud model', async () => {
    await registerWorker(USER, { machineId: 'm-1', comfyuiUp: true, models: [{ modelId: 'motion-swap', type: 'video' }] }, ld());
    const models = await localModels();
    const sel = resolveMotionSelection('local:motion-swap', models);
    assert.ok(sel.local);
    assert.equal(sel.key, 'local:motion-swap');
    assert.equal(sel.video, LOCAL_MOTION_VIDEO);
    assert.deepEqual(sel.readiness, { modelId: 'motion-swap', provider: 'local', type: 'video', name: sel.local!.label });
    assert.deepEqual({ min: sel.images.min, max: sel.images.max }, { min: 1, max: 3 });
    assert.deepEqual(motionSelectionFacts(sel, localParamDefaults(sel.local!.fields)), ['720p', '5s', '20 steps', '1–3 refs']);

    const gone = resolveMotionSelection('local:motion-swap', []);
    assert.equal(gone.local, null);
    assert.equal(gone.key, DEFAULT_MOTION_MODEL_KEY);

    const cloud = resolveMotionSelection(MOTION_MODELS[1].key, models);
    assert.equal(cloud.local, null);
    assert.equal(cloud.key, MOTION_MODELS[1].key);
});

test('localMotionForm → /api/motion-transfer body the local route accepts', async () => {
    const ms = (await localModels())[0];
    const form = localMotionForm(ms, {
        imageUrls: [IMG(1), IMG(2), IMG(3), IMG(4)],
        videoUrl: VIDEO,
        prompt: '  keep the lighting ',
        values: { ...localParamDefaults(ms.fields), steps: 99 },
    });
    assert.equal(form.get('model'), 'motion-swap', 'bare model id, routed to the local provider');
    assert.deepEqual(form.getAll('imageUrls'), [IMG(1), IMG(2), IMG(3)], 'capped at the model max');
    const { input, error } = localJobInput(localMotionBody(form));
    assert.equal(error, null);
    assert.equal(input.video, VIDEO);
    assert.equal(input.prompt, 'keep the lighting');
    assert.equal(input.steps, 50, 'clamped to the schema max');
});

test('UnifiedStudio (generate modal) passes local models to both Motion pickers and routes local picks', () => {
    const src = readFileSync(join(process.cwd(), 'src/components/UnifiedStudio.tsx'), 'utf8');
    const pickers = src.match(/<MotionModelPicker[^>]*>/g) ?? [];
    assert.ok(pickers.length >= 2, 'mobile + desktop pickers');
    for (const p of pickers) assert.match(p, /localModels=\{localMotionModels\}/);
    assert.match(src, /useLocalMotionModels\(/);
    assert.match(src, /resolveMotionSelection\(/);
    assert.match(src, /localMotionForm\(/);
    assert.match(src, /<LocalMotionControls/);
});

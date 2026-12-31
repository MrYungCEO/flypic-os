/**
 * Video LENGTH is respected for every video model (src/lib/video-duration.ts +
 * src/lib/video-length.ts). Catalog-driven + mocked only — no provider call.
 *
 *  - per model: requested X → effective length, and the provider body carries it
 *  - invariant: every length a picker offers is accepted unchanged by the
 *    resolver the routes run; every other request is snapped/clamped into range
 *  - combined reference + output cap (Wan 3.0 · Reference to Video)
 *  - motion: motion control follows the source; reference-guided honors a pick
 *  - server-side MP4 length probe (mvhd v0/v1, moov at the end)
 *  - local Motion Swap mirror of the desktop worker's frame math
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

(globalThis as any).prisma = {
  aiModel: { findUnique: async () => null, findFirst: async () => null, findMany: async () => [], upsert: async ({ create }: any) => create },
  config: { findUnique: async () => null },
};
process.env.DATABASE_URL ||= 'stub';

import {
  resolveVideoDuration, durationChoices, describeDuration, durationSpecFromSchema, durationSchemaOf,
  KNOWN_VIDEO_DURATIONS, snapDuration,
} from '../../video-duration';
import { videoLengthContract, resolveModelVideoLength, withVideoLengthSchema } from '../../video-length';
import {
  HIGGSFIELD_STATIC_MODELS, HIGGSFIELD_VIDEO_ENDPOINTS, HIGGSFIELD_PATH_ID_PREFIX, higgsfieldDurationSpec,
  getHiggsfieldModel, higgsfieldAiModelData,
} from '../../higgsfield-catalog';
import { prepareHiggsfieldRequest } from '../../higgsfield';
import { MOTION_MODELS, getMotionModel, motionLength, motionHiggsfieldParams } from '../../motion-models';
import { replicateMotionInput } from '../../provider-jobs/motion';
import { probeVideoDurationSec, secondsFromMoov } from '../../video-probe';
import { localMotionLength, h3AlignFrames } from '../../local-provider/motion-local';

const IMG = 'https://flypic-media.fly.storage.tigris.dev/ref/a.png';
const VID = 'https://flypic-media.fly.storage.tigris.dev/ref/v.mp4';

/** Every Higgsfield video model the app can call: static + documented video endpoints + one discovered generator. */
const HF_VIDEO = [
  ...HIGGSFIELD_STATIC_MODELS.filter((m) => m.type === 'video'),
  ...HIGGSFIELD_VIDEO_ENDPOINTS.map((e) => getHiggsfieldModel(`${HIGGSFIELD_PATH_ID_PREFIX}${e.endpoint}`)!),
  getHiggsfieldModel(`${HIGGSFIELD_PATH_ID_PREFIX}/vendor/new-model/text-to-video`)!,
].filter((m, i, all) => all.findIndex((x) => x.id === m.id) === i);

/** The params /api/video builds for a resolved length (duration + explicit). */
function routeParams(m: (typeof HF_VIDEO)[number], seconds: number | null, send: boolean) {
  const takesVideo = !!m.videoInput;
  const takesImage = m.imageInput !== 'none' && !!m.reference;
  return {
    prompt: 'a dancer',
    ...(takesImage ? { imageUrl: IMG } : {}),
    ...(takesVideo ? { videoUrl: VID } : {}),
    duration: send ? seconds : null,
    explicit: send ? { duration: seconds } : null,
  };
}

// ── Per-model table ─────────────────────────────────────────────────────────

const EXPECTED: Record<string, { kind: string; allowed?: number[]; min?: number; max?: number }> = {
  'higgsfield/kling-2.5-turbo-pro-t2v': { kind: 'set', allowed: [5, 10] },
  'higgsfield/kling-2.5-turbo-pro-i2v': { kind: 'set', allowed: [5, 10] },
  'higgsfield/kling-2.5-turbo-standard-i2v': { kind: 'set', allowed: [5, 10] },
  'higgsfield/hailuo-2.3-standard-t2v': { kind: 'set', allowed: [6, 10] },
  'higgsfield/hailuo-2.3-standard-i2v': { kind: 'set', allowed: [6, 10] },
  'higgsfield/genjutsu-motion-transfer': { kind: 'source', min: 4, max: 30 },
  [`${HIGGSFIELD_PATH_ID_PREFIX}/alibaba/wan-3.0/reference-to-video`]: { kind: 'range', min: 2, max: 30 },
  [`${HIGGSFIELD_PATH_ID_PREFIX}/alibaba/wan-3.0-prime/reference-to-video`]: { kind: 'range', min: 2, max: 30 },
  [`${HIGGSFIELD_PATH_ID_PREFIX}/wan/v2.7/reference-to-video`]: { kind: 'range', min: 2, max: 10 },
  [`${HIGGSFIELD_PATH_ID_PREFIX}/wan/v2.6/reference-to-video`]: { kind: 'set', allowed: [5, 10] },
  [`${HIGGSFIELD_PATH_ID_PREFIX}/minimax/h3/reference-to-video`]: { kind: 'range', min: 5, max: 15 },
  [`${HIGGSFIELD_PATH_ID_PREFIX}/higgsfield/cinema-studio/4.0`]: { kind: 'range', min: 4, max: 30 },
  [`${HIGGSFIELD_PATH_ID_PREFIX}/bytedance/seedance-2.5/reference-to-video`]: { kind: 'range', min: 4, max: 30 },
  [`${HIGGSFIELD_PATH_ID_PREFIX}/bytedance/seedance-2.5/video-extend`]: { kind: 'range', min: 4, max: 30 },
  [`${HIGGSFIELD_PATH_ID_PREFIX}/bytedance/seedance-2.0/reference-to-video`]: { kind: 'range', min: 4, max: 15 },
  [`${HIGGSFIELD_PATH_ID_PREFIX}/kling-video/o3/video-reference`]: { kind: 'range', min: 3, max: 10 },
  [`${HIGGSFIELD_PATH_ID_PREFIX}/kling-video/omni/video-reference`]: { kind: 'range', min: 3, max: 10 },
  [`${HIGGSFIELD_PATH_ID_PREFIX}/kling-video/o3/video-edit`]: { kind: 'source' },
  [`${HIGGSFIELD_PATH_ID_PREFIX}/kling-video/omni/video-edit`]: { kind: 'source' },
  [`${HIGGSFIELD_PATH_ID_PREFIX}/bytedance/seedance-2.5/video-edit`]: { kind: 'source' },
  [`${HIGGSFIELD_PATH_ID_PREFIX}/kling-video/motion-control/std`]: { kind: 'source', min: 3, max: 30 },
  [`${HIGGSFIELD_PATH_ID_PREFIX}/kling-video/v3/motion-control/pro`]: { kind: 'source', min: 3, max: 30 },
  [`${HIGGSFIELD_PATH_ID_PREFIX}/higgsfield/genjutsu/object-swap/v1.0`]: { kind: 'source', min: 4, max: 30 },
  [`${HIGGSFIELD_PATH_ID_PREFIX}/vendor/new-model/text-to-video`]: { kind: 'set', allowed: [5, 10] },
};

test('every Higgsfield video model has a length contract matching its documented limits', () => {
  for (const m of HF_VIDEO) {
    const spec = higgsfieldDurationSpec(m)!;
    assert.ok(spec, `${m.id}: no spec`);
    const exp = EXPECTED[m.id];
    if (!exp) continue; // every row in EXPECTED is checked below, extra endpoints still go through the invariant
    assert.equal(spec.kind, exp.kind, m.id);
    if (spec.kind === 'set') assert.deepEqual([...spec.values], exp.allowed, m.id);
    if (spec.kind === 'range') assert.deepEqual([spec.min, spec.max], [exp.min, exp.max], m.id);
    if (spec.kind === 'source' && exp.max != null) assert.deepEqual([spec.min, spec.max], [exp.min, exp.max], m.id);
  }
  for (const id of Object.keys(EXPECTED)) assert.ok(HF_VIDEO.some((m) => m.id === id), `${id} is in the table but not the catalog`);
});

test('Higgsfield: requested X → effective length, and the provider body carries exactly it', () => {
  const cases: [string, unknown, number | null][] = [
    ['higgsfield/kling-2.5-turbo-pro-t2v', 7, 5],
    ['higgsfield/kling-2.5-turbo-pro-t2v', 8, 10],
    ['higgsfield/kling-2.5-turbo-pro-i2v', '10s', 10],
    ['higgsfield/hailuo-2.3-standard-t2v', null, 6], // default = 6, never the old hard-coded 5
    ['higgsfield/hailuo-2.3-standard-t2v', '5', 6],
    ['higgsfield/hailuo-2.3-standard-i2v', 10, 10],
    [`${HIGGSFIELD_PATH_ID_PREFIX}/alibaba/wan-3.0/reference-to-video`, 27, 27],
    [`${HIGGSFIELD_PATH_ID_PREFIX}/alibaba/wan-3.0/reference-to-video`, 45, 30],
    [`${HIGGSFIELD_PATH_ID_PREFIX}/alibaba/wan-3.0/reference-to-video`, 1, 2],
    [`${HIGGSFIELD_PATH_ID_PREFIX}/wan/v2.7/reference-to-video`, 12, 10],
    [`${HIGGSFIELD_PATH_ID_PREFIX}/wan/v2.6/reference-to-video`, 9, 10],
    [`${HIGGSFIELD_PATH_ID_PREFIX}/minimax/h3/reference-to-video`, 3, 5],
    [`${HIGGSFIELD_PATH_ID_PREFIX}/higgsfield/cinema-studio/4.0`, 7.4, 7],
    [`${HIGGSFIELD_PATH_ID_PREFIX}/kling-video/o3/video-reference`, 4, 4],
    [`${HIGGSFIELD_PATH_ID_PREFIX}/bytedance/seedance-2.0/reference-to-video`, 20, 15],
    // discovered generic model: the pick is now sent (was silently dropped — only `explicit` reached it)
    [`${HIGGSFIELD_PATH_ID_PREFIX}/vendor/new-model/text-to-video`, 10, 10],
    // follows the source: nothing sent
    ['higgsfield/genjutsu-motion-transfer', 10, null],
    [`${HIGGSFIELD_PATH_ID_PREFIX}/kling-video/v3/motion-control/pro`, 10, null],
    [`${HIGGSFIELD_PATH_ID_PREFIX}/kling-video/o3/video-edit`, 10, null],
  ];
  for (const [id, requested, want] of cases) {
    const m = getHiggsfieldModel(id)!;
    const r = resolveModelVideoLength({ modelId: id }, requested);
    assert.equal(r.send ? r.seconds : null, want, `${id} ${String(requested)} → ${want}`);
    const { input } = prepareHiggsfieldRequest(id, routeParams(m, r.seconds, r.send));
    assert.equal(input.duration, want ?? undefined, `${id}: body duration`);
  }
});

const REPLICATE_TABLE: [string, unknown, number | null, boolean][] = [
  // modelId, requested, effective, sent
  ['google/veo-3', 5, 4, true],
  ['google/veo-3', null, 8, true],
  ['kwaivgi/kling-v3-video', 12, 12, true], // range 3–15 (the stored row said 5|10)
  ['kwaivgi/kling-v2.6', 7, 5, true],
  ['wan-video/wan-2.5-i2v-fast', 15, 10, true], // stored row offered 15, which the schema rejects
  ['wan-video/wan-2.5-t2v-fast', 15, 10, true],
  ['wan-video/wan2.6-i2v-flash', 15, 15, true],
  ['bytedance/seedance-1.5-pro', 12, 12, true],
  ['bytedance/seedance-1.5-pro', 1, 2, true],
  ['bytedance/seedance-2.0', 15, 15, true],
  ['xai/grok-imagine-video', 15, 15, true],
  ['luma/ray', 8, 9, true],
  ['minimax/video-01', 10, null, false], // no duration field
  ['kwaivgi/kling-v2.6-motion-control', 10, null, false], // follows the motion video
];

test('Replicate: code contracts beat stale rows; requested X → effective length and send flag', () => {
  for (const [id, requested, want, send] of REPLICATE_TABLE) {
    // A stale stored row must not win over the schema-derived contract.
    const r = resolveModelVideoLength({ modelId: id, inputSchema: { duration: { type: 'enum', values: [5, 10, 15], default: 5 } } }, requested);
    assert.equal(r.send, send, id);
    assert.equal(r.send ? r.seconds : null, want, `${id} ${String(requested)}`);
  }
  // Kling motion control body: no duration field at all.
  assert.equal('duration' in replicateMotionInput({ userId: 'u', prompt: '', videoUrl: VID, imageUrls: [IMG], duration: 6 }), false);
});

// ── The invariant: displayed range == enforced range ────────────────────────

test('invariant: every offered length is accepted unchanged; every request lands inside the contract', () => {
  const specs = [
    ...HF_VIDEO.map((m) => ({ id: m.id, spec: higgsfieldDurationSpec(m)!, combined: m.videoInput?.combinedMaxSec ?? null })),
    ...Object.entries(KNOWN_VIDEO_DURATIONS).map(([id, k]) => ({ id, spec: k.spec, combined: null })),
    { id: 'local:minimax-h3', spec: durationSpecFromSchema({ duration: { type: 'enum', values: [1, 3, 5, 8, 10, 15], default: 5 } })!, combined: null },
  ];
  const requests: unknown[] = [undefined, null, '', 0, -3, 0.4, 1, 2, 3, 4, 5, 6, 7, 7.6, 8, 9, 10, 11, 12, 14, 15, 16, 20, 27, 30, 45, '7s', '10'];
  for (const { id, spec, combined } of specs) {
    for (const sourceSec of [null, 4, 15, 26]) {
      const ctx = { sourceSec, combinedMaxSec: combined, label: id };
      const choices = durationChoices(spec, ctx);
      for (const c of choices) {
        const r = resolveVideoDuration(spec, c, ctx);
        assert.equal(r.seconds, c, `${id}: offered ${c}s must be accepted`);
        assert.equal(r.adjusted, false, `${id}: offered ${c}s must not be adjusted`);
      }
      // The schema the pickers read round-trips to the same contract.
      if (spec.kind === 'set' || spec.kind === 'range') {
        assert.deepEqual(durationChoices(durationSpecFromSchema({ duration: durationSchemaOf(spec) }), ctx), choices, `${id}: schema round-trip`);
      }
      for (const q of requests) {
        const r = resolveVideoDuration(spec, q, ctx);
        if (spec.kind === 'source' || spec.kind === 'none') {
          assert.equal(r.send, false, `${id}: nothing sent for ${spec.kind}`);
          continue;
        }
        if (r.impossible) {
          assert.ok(combined != null && sourceSec != null && r.message, `${id}: impossible only via the combined cap`);
          assert.equal(r.send, false);
          continue;
        }
        assert.equal(r.send, true);
        assert.ok(Number.isInteger(r.seconds), `${id}: integer seconds`);
        if (spec.kind === 'set') assert.ok(spec.values.includes(r.seconds!), `${id}: ${String(q)} → ${r.seconds} not allowed`);
        else assert.ok(r.seconds! >= spec.min && r.seconds! <= spec.max, `${id}: ${String(q)} → ${r.seconds} outside ${spec.min}–${spec.max}`);
        if (combined != null && sourceSec != null) assert.ok(sourceSec + r.seconds! <= combined, `${id}: combined cap`);
        const n = typeof q === 'number' ? q : typeof q === 'string' ? parseFloat(q) : NaN;
        if (Number.isFinite(n) && n > 0) assert.equal(r.adjusted, r.seconds !== n, `${id}: adjusted flag for ${String(q)}`);
        if (r.adjusted) assert.ok(r.message && r.message.includes(`${r.seconds}s`), `${id}: adjusted message names the used length`);
      }
    }
  }
});

test('pickers read the real contract from /api/models (stale rows overlaid)', () => {
  const stale = withVideoLengthSchema({ modelId: 'wan-video/wan-2.5-i2v-fast', type: 'video', inputSchema: { duration: { type: 'enum', values: [5, 10, 15], default: 5 } } });
  assert.deepEqual((stale.inputSchema as any).duration.values, [5, 10]);
  const wan = withVideoLengthSchema({ modelId: `${HIGGSFIELD_PATH_ID_PREFIX}/alibaba/wan-3.0/reference-to-video`, type: 'video', inputSchema: { duration: { type: 'enum', values: [5, 10, 15], default: 5 } } });
  assert.deepEqual((wan.inputSchema as any).duration, { type: 'enum', mode: 'range', min: 2, max: 30, step: 1, values: [5, 10, 15, 30], default: 5, combinedMaxSec: 30 });
  const genjutsu = higgsfieldAiModelData(getHiggsfieldModel('higgsfield/genjutsu-motion-transfer')!);
  assert.equal((genjutsu.inputSchema as any).duration.mode, 'source');
  assert.equal(describeDuration(videoLengthContract({ modelId: 'higgsfield/hailuo-2.3-standard-t2v' }).spec), '6 or 10s');
  // Image rows are left alone.
  const img = { modelId: 'x/y', type: 'image', inputSchema: { a: 1 } };
  assert.equal(withVideoLengthSchema(img), img);
  assert.equal(snapDuration(undefined, [6, 10]), 6);
});

// ── Combined reference + output cap (Wan 3.0 · Reference to Video) ──────────

test('Wan 3.0 combined cap: clamps to 30 − reference, explains it, and refuses when nothing fits', () => {
  const id = `${HIGGSFIELD_PATH_ID_PREFIX}/alibaba/wan-3.0/reference-to-video`;
  const m = getHiggsfieldModel(id)!;
  assert.equal(m.videoInput?.combinedMaxSec, 30);
  assert.equal(m.videoInput?.maxDurationSec, 15); // live API: "A reference … exceeds 15 seconds"

  // The exact failing prod request: 15s reference + 27s output → now 15s, with a reason.
  const r = resolveModelVideoLength({ modelId: id }, 27, { sourceSec: 15 });
  assert.equal(r.seconds, 15);
  assert.equal(r.adjusted, true);
  assert.match(r.message!, /reference video is 15s .* reference \+ output ≤ 30s/);
  const { input } = prepareHiggsfieldRequest(id, routeParams(m, r.seconds, r.send));
  assert.equal(input.duration, 15);

  // The picker offers only what fits.
  assert.deepEqual(durationChoices(r.contract.spec, { sourceSec: 15, combinedMaxSec: 30 }), [5, 10, 15]);
  assert.deepEqual(durationChoices(r.contract.spec, { sourceSec: 22, combinedMaxSec: 30 }), [5, 8]);
  assert.deepEqual(durationChoices(r.contract.spec, { sourceSec: null, combinedMaxSec: 30 }), [5, 10, 15, 30]);
  // 28.4s reference leaves 1s < min 2s → impossible, actionable message, nothing sent.
  const none = resolveModelVideoLength({ modelId: id }, 5, { sourceSec: 28.4 });
  assert.equal(none.impossible, true);
  assert.equal(none.send, false);
  assert.match(none.message!, /Trim the reference to 28s or less/);
  // No combined cap on Wan 2.7: a long source doesn't limit the output.
  assert.equal(resolveModelVideoLength({ modelId: `${HIGGSFIELD_PATH_ID_PREFIX}/wan/v2.7/reference-to-video` }, 10, { sourceSec: 25 }).seconds, 10);
});

// ── Motion models ───────────────────────────────────────────────────────────

test('motion: motion control follows the source; reference-guided honors the pick within range + cap', () => {
  for (const m of MOTION_MODELS) {
    const r = motionLength(m, { sourceSec: 9, requestedSec: 12 });
    if (m.kind === 'motion-control') {
      assert.equal(m.length.kind, 'source', m.key);
      assert.equal(r.send, false, m.key);
      assert.equal(r.seconds, 9, `${m.key}: shows the source length`);
    } else {
      assert.ok(m.length.kind === 'range' || m.length.kind === 'set', m.key);
      assert.equal(r.send, true, m.key);
    }
  }
  const wan = getMotionModel('higgsfield-wan-3.0-r2v')!;
  assert.equal(motionLength(wan, { sourceSec: 9 }).seconds, 9); // default: match the source
  assert.equal(motionLength(wan, { sourceSec: 9 }).adjusted, false);
  assert.equal(motionLength(wan, { sourceSec: 9, requestedSec: 12 }).seconds, 12); // user pick honored
  const capped = motionLength(wan, { sourceSec: 15, requestedSec: 27 });
  assert.deepEqual([capped.seconds, capped.adjusted], [15, true]);
  assert.equal(motionLength(wan, { sourceSec: 29 }).impossible, true);
  const wan27 = getMotionModel('higgsfield-wan-2.7-r2v')!;
  assert.equal(motionLength(wan27, { sourceSec: 25, requestedSec: 8 }).seconds, 8);
  assert.equal(motionLength(wan27, { sourceSec: 25 }).seconds, 10); // match source, clamped to 10
  // The Higgsfield body for the user's pick.
  const p = motionHiggsfieldParams(wan, { videoUrl: VID, imageUrls: [IMG], sourceSec: 10, outputSec: 18 });
  const { input } = prepareHiggsfieldRequest(wan.modelId, p);
  assert.equal(input.duration, 18);
  const p2 = motionHiggsfieldParams(wan, { videoUrl: VID, imageUrls: [IMG], sourceSec: 14, outputSec: 25 });
  assert.equal(prepareHiggsfieldRequest(wan.modelId, p2).input.duration, 16);
  // Motion control sends no duration.
  const kling = getMotionModel('higgsfield-kling-3-mc-pro')!;
  const k = prepareHiggsfieldRequest(kling.modelId, motionHiggsfieldParams(kling, { videoUrl: VID, imageUrls: [IMG], sourceSec: 10, outputSec: 5 }));
  assert.equal(k.input.duration, undefined);
});

// ── MP4 length probe ────────────────────────────────────────────────────────

function box(type: string, payload: Buffer): Buffer {
  const h = Buffer.alloc(8);
  h.writeUInt32BE(8 + payload.length, 0);
  h.write(type, 4, 'latin1');
  return Buffer.concat([h, payload]);
}
function mvhd(version: 0 | 1, timescale: number, duration: number): Buffer {
  const p = Buffer.alloc(version === 1 ? 32 : 20);
  p[0] = version;
  if (version === 1) { p.writeUInt32BE(timescale, 20); p.writeBigUInt64BE(BigInt(duration), 24); }
  else { p.writeUInt32BE(timescale, 12); p.writeUInt32BE(duration, 16); }
  return box('mvhd', p);
}
function fakeFetcher(file: Buffer) {
  const calls: string[] = [];
  const fetcher = async (_url: string, init: RequestInit) => {
    const range = String((init.headers as Record<string, string>).Range);
    calls.push(range);
    const [, a, b] = range.match(/bytes=(\d+)-(\d+)/)!;
    const start = Number(a);
    const end = Math.min(Number(b), file.length - 1);
    return new Response(file.subarray(start, end + 1), { status: 206, headers: { 'content-range': `bytes ${start}-${end}/${file.length}` } });
  };
  return { fetcher, calls };
}

test('probe: reads the real source length (moov first, moov after a large mdat, mvhd v1)', async () => {
  const ftyp = box('ftyp', Buffer.from('isom0000isomiso2'));
  const front = Buffer.concat([ftyp, box('moov', mvhd(0, 1000, 15000)), box('mdat', Buffer.alloc(200))]);
  assert.equal(await probeVideoDurationSec(VID, fakeFetcher(front)), 15);
  // moov at the end, after a 300 KB mdat (outside the first 64 KB window).
  const back = Buffer.concat([ftyp, box('mdat', Buffer.alloc(300_000)), box('moov', Buffer.concat([mvhd(1, 600, 15924), box('trak', Buffer.alloc(40))]))]);
  const f = fakeFetcher(back);
  assert.equal(await probeVideoDurationSec(VID, f), 26.54);
  assert.ok(f.calls.length <= 3, 'a few small ranged reads, never the whole file');
  assert.equal(secondsFromMoov(mvhd(0, 0, 10)), null);
  // Not an MP4 / no Range support → null (caller keeps the client hint).
  assert.equal(await probeVideoDurationSec(VID, { fetcher: async () => new Response('nope', { status: 403 }) }), null);
  assert.equal(await probeVideoDurationSec('data:video/mp4;base64,AAAA'), null);
});

// ── Local Motion Swap (mirror of the desktop worker) ───────────────────────

test('local Motion Swap: requested seconds honored, capped by the clip, frames on the 17k+5 grid', () => {
  // [requested, clip] → [seconds replaced, frames] — same table as flypic-motion-swap-h3's motion-swap test.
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
  for (const [req, clip, sec, frames] of table) {
    const r = localMotionLength(req, clip);
    assert.deepEqual([r.seconds, r.frames], [sec, frames], `${req}s on a ${clip}s clip`);
    assert.equal(r.frames % 17, 5);
    assert.ok(r.frames <= 362);
    assert.equal(r.adjusted, sec !== req);
    if (r.adjusted) assert.ok(r.message);
  }
  assert.equal(h3AlignFrames(120), 124);
  assert.match(localMotionLength(12, 8).message!, /driving video is 8\.0s/);
});

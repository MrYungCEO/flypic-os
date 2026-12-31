import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DAILY_LIMIT_CODE,
  DAILY_LIMIT_STATUS,
  FREE_DAILY_IMAGE_LIMIT,
  dailyLimitPayload,
  decideImageAccess,
  isDailyLimitBody,
  nextUtcDayStart,
  utcDayStart,
} from '../daily-limit';
import { resolveImageKeyAccessWith, type ImageAccessDeps } from '../daily-limit-server';
import type { ResolvedKey } from '../../byok/resolve';
import type { PlanTier } from '../features';

test('the free daily image limit is 7', () => {
  assert.equal(FREE_DAILY_IMAGE_LIMIT, 7);
});

test('UTC day window', () => {
  const now = new Date('2026-10-03T23:59:59.000Z');
  assert.equal(utcDayStart(now).toISOString(), '2026-10-03T00:00:00.000Z');
  assert.equal(nextUtcDayStart(now).toISOString(), '2026-10-04T00:00:00.000Z');
  assert.equal(utcDayStart(new Date('2026-10-04T00:00:00.000Z')).toISOString(), '2026-10-04T00:00:00.000Z');
});

test('decideImageAccess: BYOK always wins, on every tier, with any usage', () => {
  for (const plan of ['free', 'starter', 'pro', 'creator'] as const) {
    assert.deepEqual(
      decideImageAccess({ plan, keySource: 'byok', platformKeyAvailable: true, usedToday: 999, isImage: true }),
      { kind: 'byok' }
    );
  }
});

test('decideImageAccess: free tier gets 7 platform images, then limit_reached', () => {
  for (let used = 0; used < 7; used++) {
    const a = decideImageAccess({ plan: 'free', keySource: 'platform', platformKeyAvailable: true, usedToday: used, isImage: true });
    assert.deepEqual(a, { kind: 'platform', used, limit: 7, remaining: 7 - used });
  }
  assert.deepEqual(
    decideImageAccess({ plan: 'free', keySource: 'platform', platformKeyAvailable: true, usedToday: 7, isImage: true }),
    { kind: 'limit_reached', used: 7, limit: 7 }
  );
  assert.equal(
    decideImageAccess({ plan: 'free', keySource: 'platform', platformKeyAvailable: true, usedToday: 12, isImage: true }).kind,
    'limit_reached'
  );
});

test('decideImageAccess: paid tiers without a key must add one (no platform use)', () => {
  for (const plan of ['starter', 'pro', 'creator', 'studio']) {
    assert.deepEqual(
      decideImageAccess({ plan, keySource: 'platform', platformKeyAvailable: true, usedToday: 0, isImage: true }),
      { kind: 'setup_required' }
    );
  }
});

test('decideImageAccess: non-image jobs and missing platform key need the user key', () => {
  assert.equal(decideImageAccess({ plan: 'free', keySource: 'platform', platformKeyAvailable: true, usedToday: 0, isImage: false }).kind, 'setup_required');
  assert.equal(decideImageAccess({ plan: 'free', keySource: 'none', platformKeyAvailable: false, usedToday: 0, isImage: true }).kind, 'setup_required');
});

test('daily_limit_reached payload shape', () => {
  const now = new Date('2026-10-03T12:00:00.000Z');
  const body = dailyLimitPayload(7, 7, now);
  assert.equal(DAILY_LIMIT_STATUS, 429);
  assert.equal(body.code, DAILY_LIMIT_CODE);
  assert.equal(body.code, 'daily_limit_reached');
  assert.equal(body.used, 7);
  assert.equal(body.limit, 7);
  assert.equal(body.upgradeTo, 'starter');
  assert.equal(body.resetsAt, '2026-10-04T00:00:00.000Z');
  assert.match(body.error, /7 free images today/);
  assert.ok(isDailyLimitBody(body));
  assert.equal(isDailyLimitBody({ code: 'provider_setup_required' }), false);
});

// ── Counter + resolver against a fake Generation/Job store ─────────────────

interface FakeWorld {
  plan: PlanTier;
  userKey: string | null;
  platformKey: string | null;
  /** createdAt of successful platform image Generation rows */
  generations: Date[];
  inFlight: number;
}

function depsFor(world: FakeWorld): ImageAccessDeps {
  return {
    async resolveKey(): Promise<ResolvedKey> {
      if (world.userKey) return { key: world.userKey, source: 'byok' };
      if (world.platformKey) return { key: world.platformKey, source: 'platform' };
      return { key: null, source: 'none' };
    },
    async getPlan() {
      return world.plan;
    },
    async countToday(_userId, now = new Date()) {
      const start = utcDayStart(now).getTime();
      return world.generations.filter((d) => d.getTime() >= start).length;
    },
    async countInFlight() {
      return world.inFlight;
    },
  };
}

/** Simulate the route: check, then (if allowed) the job succeeds → a Generation row. */
async function generate(world: FakeWorld, now: Date) {
  const res = await resolveImageKeyAccessWith(depsFor(world), 'u1', 'openrouter', { isImage: true, includeInFlight: true, now });
  if (res.access.kind === 'platform') world.generations.push(now);
  return res;
}

test('free platform user: 7 images succeed today, the 8th is refused, resets next UTC day', async () => {
  const world: FakeWorld = { plan: 'free', userKey: null, platformKey: 'sk-platform', generations: [], inFlight: 0 };
  const day = new Date('2026-10-03T09:00:00.000Z');
  for (let i = 0; i < 7; i++) {
    const r = await generate(world, day);
    assert.equal(r.access.kind, 'platform', `image ${i + 1} should run`);
    assert.equal(r.source, 'platform');
    assert.equal(r.key, 'sk-platform');
    assert.equal(r.access.kind === 'platform' && r.access.remaining, 7 - i);
  }
  const eighth = await generate(world, day);
  assert.deepEqual(eighth.access, { kind: 'limit_reached', used: 7, limit: 7 });
  assert.equal(eighth.key, null, 'no key is handed out once the limit is hit');

  // Yesterday's images don't count today.
  const tomorrow = new Date('2026-10-04T00:00:01.000Z');
  assert.equal((await generate(world, tomorrow)).access.kind, 'platform');
});

test('queued/running platform jobs count against the allowance before they finish', async () => {
  const world: FakeWorld = { plan: 'free', userKey: null, platformKey: 'sk-platform', generations: [], inFlight: 0 };
  const now = new Date('2026-10-03T10:00:00.000Z');
  world.generations = Array.from({ length: 5 }, () => now);
  world.inFlight = 2;
  const routeCheck = await resolveImageKeyAccessWith(depsFor(world), 'u1', 'openrouter', { isImage: true, includeInFlight: true, now });
  assert.equal(routeCheck.access.kind, 'limit_reached');
  // The worker re-check excludes in-flight jobs (its own job is one of them).
  const workerCheck = await resolveImageKeyAccessWith(depsFor(world), 'u1', 'openrouter', { isImage: true, now });
  assert.equal(workerCheck.access.kind, 'platform');
});

test('BYOK bypasses the daily limit entirely — unlimited on any tier', async () => {
  for (const plan of ['free', 'starter', 'pro'] as PlanTier[]) {
    const world: FakeWorld = { plan, userKey: 'sk-mine', platformKey: 'sk-platform', generations: [], inFlight: 0 };
    world.generations = Array.from({ length: 50 }, () => new Date());
    const counted: string[] = [];
    const deps = depsFor(world);
    const r = await resolveImageKeyAccessWith(
      { ...deps, countToday: async (...a) => { counted.push('today'); return deps.countToday(...a); } },
      'u1', 'openrouter', { isImage: true, includeInFlight: true }
    );
    assert.deepEqual(r, { access: { kind: 'byok' }, key: 'sk-mine', source: 'byok' });
    assert.equal(counted.length, 0, 'BYOK never even counts usage');
  }
});

test('paid tiers with no key are sent to provider setup (no platform generation)', async () => {
  for (const plan of ['starter', 'pro'] as PlanTier[]) {
    const world: FakeWorld = { plan, userKey: null, platformKey: 'sk-platform', generations: [], inFlight: 0 };
    const r = await generate(world, new Date());
    assert.deepEqual(r, { access: { kind: 'setup_required' }, key: null, source: 'none' });
    assert.equal(world.generations.length, 0);
  }
});

test('free text jobs (enhance/storyboard) never use the platform key', async () => {
  const world: FakeWorld = { plan: 'free', userKey: null, platformKey: 'sk-platform', generations: [], inFlight: 0 };
  const r = await resolveImageKeyAccessWith(depsFor(world), 'u1', 'openrouter', { isImage: false });
  assert.equal(r.access.kind, 'setup_required');
  assert.equal(r.key, null);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BYOK_PAINS,
  PLAN_PITCH,
  PRICING_FAQ,
  buildComparison,
  perDayLabel,
  planAdds,
} from '../comparison';
import {
  FEATURE_LABELS,
  FREE_DAILY_IMAGE_LIMIT,
  PLAN_TIERS,
  getConcurrency,
  hasFeature,
  type BaseFeature,
} from '../features';

const rows = () => buildComparison().flatMap((g) => g.rows);

test('comparison columns are exactly the sellable tiers', () => {
  for (const row of rows()) assert.deepEqual(Object.keys(row.values), [...PLAN_TIERS], row.id);
});

test('every plan feature has a row, and its cells match the PLAN_FEATURES matrix', () => {
  const byFeature = new Map(rows().filter((r) => r.feature).map((r) => [r.feature!, r]));
  for (const feature of Object.keys(FEATURE_LABELS) as BaseFeature[]) {
    const row = byFeature.get(feature);
    assert.ok(row, `missing comparison row for ${feature}`);
    for (const tier of PLAN_TIERS) assert.equal(row.values[tier], hasFeature(tier, feature), `${feature}/${tier}`);
  }
});

test('real gates: Starter adds premium providers/workflows/batch, Pro adds builder/scheduling/MCP/Higgsfield', () => {
  const r = Object.fromEntries(rows().map((row) => [row.id, row.values]));
  assert.deepEqual(r.premiumProviders, { free: false, starter: true, pro: true });
  assert.deepEqual(r.workflows, { free: false, starter: true, pro: true });
  assert.deepEqual(r.batch, { free: false, starter: true, pro: true });
  assert.deepEqual(r.visualWorkflows, { free: false, starter: false, pro: true });
  assert.deepEqual(r.scheduledWorkflows, { free: false, starter: false, pro: true });
  assert.deepEqual(r.mcp, { free: false, starter: false, pro: true });
  assert.deepEqual(r.higgsfield, { free: false, starter: false, pro: true });
  assert.deepEqual(r.localModels, { free: true, starter: true, pro: true });
});

test('usage rows: BYOK unlimited everywhere, free-only daily images, concurrency 1/3/5', () => {
  const r = Object.fromEntries(rows().map((row) => [row.id, row.values]));
  assert.deepEqual(r.byok, { free: 'Unlimited', starter: 'Unlimited', pro: 'Unlimited' });
  assert.deepEqual(r.markup, { free: '$0', starter: '$0', pro: '$0' });
  assert.deepEqual(r.platform, { free: `${FREE_DAILY_IMAGE_LIMIT} / day`, starter: false, pro: false });
  assert.deepEqual(r.concurrency, { free: '1', starter: '3', pro: '5' });
  for (const tier of PLAN_TIERS) assert.equal(r.concurrency[tier], String(getConcurrency(tier)));
});

test('ungated capabilities (core models, trim) are on every plan', () => {
  const r = Object.fromEntries(rows().map((row) => [row.id, row.values]));
  for (const id of ['core', 'trim']) assert.deepEqual(r[id], { free: true, starter: true, pro: true }, id);
});

test('FlyPic Desktop / local Motion Swap is included on Free and links to /download', () => {
  const row = rows().find((r) => r.id === 'localModels');
  assert.ok(row);
  assert.deepEqual(row.values, { free: true, starter: true, pro: true });
  assert.equal(row.href, '/download');
  assert.match(row.hint ?? '', /Motion Swap/);
  assert.ok(!rows().some((r) => r.id === 'localMotion'), 'no stale every-plan local row');
});

test('per-day anchor is the monthly price over 30 days', () => {
  assert.equal(perDayLabel('free'), null);
  assert.equal(perDayLabel('starter'), '$0.30');
  assert.equal(perDayLabel('pro'), '$0.97');
});

test('each plan pitch only promises features that plan really has', () => {
  for (const tier of PLAN_TIERS) {
    for (const p of PLAN_PITCH[tier].pains) {
      if (p.feature && p.feature !== 'concurrency') assert.ok(hasFeature(tier, p.feature), `${tier}: ${p.relief}`);
    }
  }
});

test('"Everything in X, plus" lists only what the tier adds', () => {
  assert.deepEqual(planAdds('starter'), {
    base: 'free',
    added: ['3 generations at once', 'Premium providers', 'Workflows', 'Batch generation'],
  });
  assert.deepEqual(planAdds('pro'), {
    base: 'starter',
    added: ['5 generations at once', 'Higgsfield models', 'Visual workflow builder', 'Scheduled workflows', 'MCP & API access'],
  });
});

test('no invented social proof in pricing copy', () => {
  const copy = JSON.stringify({ BYOK_PAINS, PLAN_PITCH, PRICING_FAQ });
  assert.doesNotMatch(copy, /\d[\d,]*\+?\s*(creators|users|customers)|rated|★|\d(\.\d)?\/5\b|testimonial/i);
});

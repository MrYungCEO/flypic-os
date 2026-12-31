import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPlanList, CATALOG_PLANS, planFeatureList } from '../catalog';
import { WhopProvider } from '../../payments/providers/whop';

test('/api/plans lists only Free / Starter $9 / Pro $29 (what GET /api/plans returns)', () => {
  // Same call the route makes: buildPlanList(whopProvider.getAllPlans()).
  const plans = buildPlanList(new WhopProvider().getAllPlans());
  assert.deepEqual(plans.map((p) => [p.id, p.name, p.price]), [
    ['free', 'Free', 0],
    ['starter', 'Starter', 9],
    ['pro', 'Pro', 29],
  ]);
  assert.equal(plans.some((p) => p.price === 99 || p.price === 149 || p.price === 59), false);
  assert.equal(plans.filter((p) => p.popular).map((p) => p.id).join(), 'pro');
});

test('archived Creator/Studio are dropped even if a provider still reports them', () => {
  const whop = new WhopProvider();
  const plans = buildPlanList([...whop.getAllPlans(), ...whop.getLegacyPlans()]);
  assert.deepEqual(plans.map((p) => p.id), ['free', 'starter', 'pro']);
});

test('each tier lists its real features from the matrix', () => {
  assert.deepEqual(planFeatureList('free'), [
    '7 free images a day — no key needed',
    'Unlimited generations with your own AI keys',
    '1 generation at once',
    'FlyPic Desktop (local models)',
  ]);
  assert.deepEqual(planFeatureList('starter'), [
    'Unlimited generations with your own AI keys',
    '3 generations at once',
    'Workflows',
    'Batch generation',
    'Premium providers',
    'FlyPic Desktop (local models)',
  ]);
  assert.deepEqual(planFeatureList('pro'), [
    'Unlimited generations with your own AI keys',
    '5 generations at once',
    'Workflows',
    'Visual workflow builder',
    'Batch generation',
    'Scheduled workflows',
    'MCP & API access',
    'Premium providers',
    'Higgsfield',
    'FlyPic Desktop (local models)',
  ]);
  assert.deepEqual(CATALOG_PLANS.map((p) => p.price), [0, 9, 29]);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PLAN_FEATURES,
  PLAN_PRICES,
  PLAN_TIERS,
  normalizeTier,
  WHOP_PLAN_TIERS,
  getConcurrency,
  getUserPlan,
  hasFeature,
  minimumPlanFor,
  requiredFeatureForProvider,
  tierForPlanId,
  type BaseFeature,
} from '../features';
import { buildFeatureCheck } from '../guard';
import { WhopProvider } from '../../payments/providers/whop';
import { PLAN_LIMITS, getPlanLimits } from '../../queue/plan-limits';

test('only Free / Starter / Pro are sellable tiers', () => {
  assert.deepEqual([...PLAN_TIERS], ['free', 'starter', 'pro']);
  assert.deepEqual(PLAN_PRICES, { free: 0, starter: 9, pro: 29 });
});

test('the plan matrix is exactly the owner-approved feature set (Free includes localModels)', () => {
  assert.deepEqual(PLAN_FEATURES, {
    free: ['concurrency:1', 'localModels'],
    starter: ['concurrency:3', 'workflows', 'batch', 'premiumProviders', 'localModels'],
    pro: ['concurrency:5', 'workflows', 'visualWorkflows', 'batch', 'scheduledWorkflows', 'mcp', 'premiumProviders', 'higgsfield', 'localModels'],
  });
});

test('hasFeature follows the plan matrix (Free includes localModels)', () => {
  assert.equal(hasFeature('free', 'localModels'), true);
  assert.equal(hasFeature('starter', 'localModels'), true);
  assert.equal(hasFeature('pro', 'localModels'), true);
  assert.equal(hasFeature(null, 'localModels'), true);
  assert.equal(hasFeature(undefined, 'localModels'), true);
  assert.equal(hasFeature('free', 'mcp'), false);
  assert.equal(hasFeature('free', 'workflows'), false);
  assert.equal(hasFeature('free', 'batch'), false);
  assert.equal(hasFeature('starter', 'workflows'), true);
  assert.equal(hasFeature('starter', 'batch'), true);
  assert.equal(hasFeature('starter', 'premiumProviders'), true);
  assert.equal(hasFeature('starter', 'visualWorkflows'), false);
  assert.equal(hasFeature('starter', 'scheduledWorkflows'), false);
  assert.equal(hasFeature('starter', 'mcp'), false);
  assert.equal(hasFeature('starter', 'higgsfield'), false);
  assert.equal(hasFeature('pro', 'visualWorkflows'), true);
  assert.equal(hasFeature('pro', 'mcp'), true);
  assert.equal(hasFeature('pro', 'scheduledWorkflows'), true);
  assert.equal(hasFeature('pro', 'higgsfield'), true);
});

test('archived Creator / Studio subscribers keep the full Pro feature set', () => {
  for (const legacy of ['creator', 'studio', 'Creator', 'STUDIO']) {
    assert.equal(normalizeTier(legacy), 'pro');
    assert.equal(getUserPlan({ subscriptionStatus: legacy }), 'pro');
    for (const f of PLAN_FEATURES.pro) assert.equal(hasFeature(legacy, f), true, `${legacy} should keep ${f}`);
  }
  assert.equal(getPlanLimits('creator').concurrency, getConcurrency('pro'));
  assert.equal(getPlanLimits('studio').concurrency, getConcurrency('pro'));
});

test('higher tiers include everything lower tiers have', () => {
  const base: BaseFeature[] = ['workflows', 'visualWorkflows', 'batch', 'scheduledWorkflows', 'mcp', 'premiumProviders', 'higgsfield', 'localModels'];
  for (let i = 1; i < PLAN_TIERS.length; i++) {
    for (const f of base) {
      if (hasFeature(PLAN_TIERS[i - 1], f)) assert.equal(hasFeature(PLAN_TIERS[i], f), true, `${PLAN_TIERS[i]} should keep ${f}`);
    }
    assert.ok(getConcurrency(PLAN_TIERS[i]) > getConcurrency(PLAN_TIERS[i - 1]));
  }
});

test('concurrency:<n> is a threshold and matches the queue limits', () => {
  assert.equal(hasFeature('free', 'concurrency:1'), true);
  assert.equal(hasFeature('free', 'concurrency:2'), false);
  assert.equal(hasFeature('starter', 'concurrency:3'), true);
  assert.equal(hasFeature('pro', 'concurrency:5'), true);
  assert.equal(hasFeature('pro', 'concurrency:10'), false);
  for (const tier of PLAN_TIERS) {
    assert.equal(PLAN_LIMITS[tier].concurrency, getConcurrency(tier));
    assert.ok(PLAN_FEATURES[tier].some((f) => f.startsWith('concurrency:')));
  }
});

test('unknown plans are treated as free', () => {
  assert.equal(hasFeature('enterprise-legacy', 'mcp'), false);
  assert.equal(hasFeature(null, 'workflows'), false);
  assert.equal(hasFeature(undefined, 'concurrency:1'), true);
});

test('getUserPlan reads subscriptionStatus; admins get the top tier', () => {
  assert.equal(getUserPlan(null), 'free');
  assert.equal(getUserPlan({ subscriptionStatus: 'free' }), 'free');
  assert.equal(getUserPlan({ subscriptionStatus: 'Starter' }), 'starter');
  assert.equal(getUserPlan({ subscriptionStatus: 'pro', role: 'user' }), 'pro');
  assert.equal(getUserPlan({ subscriptionStatus: 'something-else' }), 'free');
  assert.equal(getUserPlan({ subscriptionStatus: 'free', role: 'admin' }), 'pro');
});

test('minimumPlanFor returns the cheapest unlocking plan', () => {
  assert.equal(minimumPlanFor('localModels'), 'free');
  assert.equal(minimumPlanFor('workflows'), 'starter');
  assert.equal(minimumPlanFor('batch'), 'starter');
  assert.equal(minimumPlanFor('premiumProviders'), 'starter');
  assert.equal(minimumPlanFor('visualWorkflows'), 'pro');
  assert.equal(minimumPlanFor('scheduledWorkflows'), 'pro');
  assert.equal(minimumPlanFor('mcp'), 'pro');
  assert.equal(minimumPlanFor('higgsfield'), 'pro');
  assert.equal(minimumPlanFor('concurrency:5'), 'pro');
  assert.equal(minimumPlanFor('concurrency:10'), null);
  assert.equal(minimumPlanFor('concurrency:99'), null);
});

test('buildFeatureCheck produces the upgrade payload', () => {
  const locked = buildFeatureCheck('free', 'mcp');
  assert.equal(locked.allowed, false);
  assert.equal(locked.upgradeTo, 'pro');
  assert.match(locked.error!, /needs the Pro plan/);
  const open = buildFeatureCheck('pro', 'mcp');
  assert.deepEqual(open, { allowed: true, plan: 'pro', feature: 'mcp', upgradeTo: null });
});

test('provider gating: higgsfield + premium providers only', () => {
  assert.equal(requiredFeatureForProvider('higgsfield'), 'higgsfield');
  assert.equal(requiredFeatureForProvider('kling'), 'premiumProviders');
  assert.equal(requiredFeatureForProvider('openrouter'), null);
  assert.equal(requiredFeatureForProvider('replicate'), null);
  assert.equal(requiredFeatureForProvider(null), null);
});

// ── Whop plan id → tier mapping ───────────────────────────────────────

test('Whop sells exactly Starter $9 and Pro $29 (real plan ids)', () => {
  const whop = new WhopProvider();
  const plans = whop.getAllPlans().map((p) => ({ id: p.internalId, price: p.priceUsd, ext: p.externalId }));
  assert.deepEqual(plans, [
    { id: 'starter', price: 900, ext: process.env.WHOP_PLAN_STARTER_ID || 'plan_EU6DoXUEKwpVi' },
    { id: 'pro', price: 2900, ext: process.env.WHOP_PLAN_PRO_ID || 'plan_lJMYbSI02qLfc' },
  ]);
  for (const plan of whop.getAllPlans()) {
    assert.equal(tierForPlanId(plan.internalId), plan.internalId);
    assert.equal(plan.priceUsd / 100, PLAN_PRICES[plan.internalId as 'starter' | 'pro']);
  }
});

test('archived Whop plans (Creator $99, Studio $149) are recognised but map to Pro', () => {
  const whop = new WhopProvider();
  const legacy = whop.getLegacyPlans();
  assert.deepEqual(legacy.map((p) => p.internalId), ['creator', 'studio']);
  for (const plan of legacy) {
    assert.equal(tierForPlanId(plan.internalId), 'pro');
    // A renewal arriving with the real Whop plan id is still matched.
    assert.equal(whop.getPlanMappingByExternal(plan.externalId)?.internalId, plan.internalId);
  }
});

test('tierForPlanId: starter→starter, pro→pro, creator→pro, studio→pro', () => {
  assert.equal(tierForPlanId('starter'), 'starter');
  assert.equal(tierForPlanId('pro'), 'pro');
  assert.equal(tierForPlanId('creator'), 'pro');
  assert.equal(tierForPlanId('studio'), 'pro');
  assert.equal(tierForPlanId('Studio'), 'pro');
});

test('credit packs are mapped and never change the tier', () => {
  for (const pack of ['starter-drop', 'creator-pack', 'studio-bundle', 'founders-vault']) {
    assert.ok(pack in WHOP_PLAN_TIERS, `${pack} must be mapped`);
    assert.equal(tierForPlanId(pack), null);
  }
});

test('unknown plan ids grant no tier', () => {
  assert.equal(tierForPlanId('plan_does_not_exist'), null);
  assert.equal(tierForPlanId(undefined), null);
  assert.equal(tierForPlanId('PRO'), 'pro');
});

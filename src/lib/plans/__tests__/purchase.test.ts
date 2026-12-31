import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolvePurchase, isCreditPackId, providerPaymentIdFromRaw } from '../purchase';
import { hasFeature } from '../features';
import { createHmac } from 'node:crypto';
import { WhopProvider } from '../../payments/providers/whop';
import { computeReadiness, type ReadinessState } from '../../../hooks/useProviderReadiness';

test('buying a subscription plan sets that tier and unlocks its features', () => {
  const pro = resolvePurchase('pro', 'free');
  assert.equal(pro.tier, 'pro');
  assert.equal(pro.isCreditPack, false);
  assert.ok(pro.unlocks.includes('mcp'));
  assert.ok(pro.unlocks.includes('higgsfield'));

  const starter = resolvePurchase('starter', 'free');
  assert.equal(starter.tier, 'starter');
  assert.ok(starter.unlocks.includes('workflows'));
  assert.equal(starter.unlocks.includes('mcp'), false);
  assert.ok(starter.unlocks.includes('batch'));
  assert.ok(starter.unlocks.includes('premiumProviders'));
});

test('every Whop plan the webhook can deliver resolves to a tier with features', () => {
  for (const plan of new WhopProvider().getAllPlans()) {
    const effect = resolvePurchase(plan.internalId, 'free');
    assert.equal(effect.tier, plan.internalId);
    assert.ok(hasFeature(effect.tier, 'workflows'), `${plan.internalId} should unlock workflows`);
  }
  // Archived plans: a renewal for an existing subscriber sets Pro.
  for (const plan of new WhopProvider().getLegacyPlans()) {
    const effect = resolvePurchase(plan.internalId, plan.internalId);
    assert.equal(effect.tier, 'pro');
    assert.ok(effect.unlocks.includes('higgsfield'));
  }
});

test('retired credit packs grant nothing — the tier is untouched', () => {
  for (const pack of ['starter-drop', 'creator-pack', 'studio-bundle', 'founders-vault']) {
    assert.equal(isCreditPackId(pack), true);
    const onFree = resolvePurchase(pack, 'free');
    assert.equal(onFree.tier, null);
    assert.equal(onFree.isCreditPack, true);
    assert.equal(onFree.unlocks.includes('workflows'), false);

    const onPro = resolvePurchase(pack, 'pro');
    assert.equal(onPro.tier, null);
    assert.ok(onPro.unlocks.includes('mcp'), 'existing Pro features stay unlocked');
  }
});

test('unknown / missing plan ids never change the tier', () => {
  assert.equal(resolvePurchase(undefined, 'starter').tier, null);
  assert.equal(resolvePurchase('plan_unknown', 'starter').tier, null);
  assert.ok(resolvePurchase('plan_unknown', 'starter').unlocks.includes('batch'));
  // An existing archived-Creator subscriber keeps Pro features.
  assert.ok(resolvePurchase('plan_unknown', 'creator').unlocks.includes('mcp'));
});

test('payment id prefers the payment object id for idempotency', () => {
  assert.equal(providerPaymentIdFromRaw({ id: 'msg_1', data: { id: 'pay_1' } }), 'pay_1');
  assert.equal(providerPaymentIdFromRaw({ id: 'msg_1', data: {} }), 'msg_1');
  assert.equal(providerPaymentIdFromRaw({ data: {} }), undefined);
  assert.equal(providerPaymentIdFromRaw(null), undefined);
});

// ── Whop purchase line: signed webhook → plan id → tier → features ──────────

function signedWhopRequest(payload: unknown, secret: string): Request {
  const body = JSON.stringify(payload);
  const t = Math.floor(Date.now() / 1000).toString();
  const v1 = createHmac('sha256', secret).update(`${t}.${body}`).digest('hex');
  return new Request('https://flypic.test/api/payments/webhook', {
    method: 'POST',
    headers: { 'whop-signature': `t=${t},v1=${v1}` },
    body,
  });
}

test('a signed Whop payment for an inline subscription plan resolves to its tier', async () => {
  process.env.WHOP_WEBHOOK_SECRET = 'test_secret';
  // Checkout creates an inline plan, so Whop's plan id is unknown to us — the
  // bought plan arrives in the checkout metadata.
  const event = await new WhopProvider().handleWebhook(
    signedWhopRequest(
      {
        type: 'payment.succeeded',
        data: {
          id: 'pay_test_1',
          plan: { id: 'plan_inline_random' },
          metadata: { user_id: 'user_1', email: 'buyer@example.com', plan_id: 'pro' },
          user: { id: 'whop_user', email: 'buyer@example.com' },
          membership: { id: 'mem_1' },
        },
      },
      'test_secret'
    )
  );
  assert.equal(event.type, 'payment.succeeded');
  assert.equal(event.data.planId, 'pro');
  assert.equal(event.data.userEmail, 'buyer@example.com');

  const effect = resolvePurchase(event.data.planId, 'free');
  assert.equal(effect.tier, 'pro');
  assert.equal(effect.isCreditPack, false);
  assert.ok(effect.unlocks.includes('mcp'));
  assert.ok(effect.unlocks.includes('scheduledWorkflows'));
});

test('a Whop webhook with a bad signature is rejected', async () => {
  process.env.WHOP_WEBHOOK_SECRET = 'test_secret';
  await assert.rejects(
    new WhopProvider().handleWebhook(signedWhopRequest({ type: 'payment.succeeded', data: {} }, 'wrong_secret')),
    /Invalid webhook signature/
  );
});

// ── Pure BYOK readiness rule (client hard gate) ─────────────────────────────

test('a model is ready only when the user has a key for its provider', () => {
  const base: ReadinessState = {
    loading: false, loaded: true, cryptoConfigured: true, byokEnabled: false, plan: 'free', providers: {},
  };
  const image = { modelId: 'google/gemini-3-pro-image-preview', provider: 'google', type: 'image' };

  // No providers configured → setup needed, and the provider to set up is named.
  const none = computeReadiness(base, image);
  assert.equal(none.status, 'setup-needed');
  assert.equal(none.provider, 'openrouter');

  const withKey: ReadinessState = {
    ...base,
    byokEnabled: true,
    providers: { openrouter: { id: 'openrouter', configured: true, last4: '1234', requiresPlan: null } },
  };
  assert.equal(computeReadiness(withKey, image).status, 'ready');
  // An OpenRouter key does not make a Replicate (video) model ready.
  assert.equal(computeReadiness(withKey, { modelId: 'kwaivgi/kling', provider: 'replicate', type: 'video' }).status, 'setup-needed');
  // No bring-your-own-key option → unavailable (there is no credit fallback).
  const atlas = computeReadiness(withKey, { modelId: 'wan-2.6', provider: 'atlas-cloud', type: 'video' });
  assert.equal(atlas.status, 'setup-needed');
  assert.equal(atlas.provider, null);
});

test('free tier without a key: OpenRouter image models run on the 7/day allowance', () => {
  const base: ReadinessState = {
    loading: false, loaded: true, cryptoConfigured: true, byokEnabled: false, plan: 'free', providers: {},
    freeImages: { eligible: true, platformAvailable: true, used: 2, limit: 7, remaining: 5, resetsAt: '2026-10-04T00:00:00.000Z' },
  };
  const image = { modelId: 'google/gemini-3-pro-image-preview', provider: 'google', type: 'image' };
  const r = computeReadiness(base, image);
  assert.equal(r.status, 'ready');
  assert.equal(r.freeAllowance, 'available');

  const exhausted = computeReadiness({ ...base, freeImages: { ...base.freeImages!, used: 7, remaining: 0 } }, image);
  assert.equal(exhausted.status, 'setup-needed');
  assert.equal(exhausted.freeAllowance, 'exhausted');

  // Video (Replicate) is never on the free allowance.
  assert.equal(computeReadiness(base, { modelId: 'kwaivgi/kling', provider: 'replicate', type: 'video' }).freeAllowance, undefined);
  // Paid tier (not eligible) → needs a key.
  assert.equal(computeReadiness({ ...base, plan: 'starter', freeImages: { ...base.freeImages!, eligible: false } }, image).status, 'setup-needed');
});

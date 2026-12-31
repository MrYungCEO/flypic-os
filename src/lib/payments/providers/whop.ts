/**
 * FlyPic Payment Provider - Whop
 * Sells two subscription tiers: Starter ($9/mo) and Pro ($29/mo).
 */

import Whop from '@whop/sdk';
import { createHmac, timingSafeEqual } from 'crypto';
import type { 
  PaymentProvider, 
  CheckoutParams, 
  CheckoutResult, 
  WebhookEvent,
  PlanMapping 
} from '../types';

/**
 * Plan Mappings — the SELLABLE subscription plans (reads env vars at call
 * time to avoid stale module cache). Only Starter ($9/mo) and Pro ($29/mo)
 * are sold. `credits` is legacy (pure BYOK — no credits are granted).
 */
function getPlanMappings(): PlanMapping[] {
  return [
    {
      internalId: 'starter',
      externalId: process.env.WHOP_PLAN_STARTER_ID || 'plan_EU6DoXUEKwpVi',
      credits: 0,
      priceUsd: 900,
      name: 'Starter',
    },
    {
      internalId: 'pro',
      externalId: process.env.WHOP_PLAN_PRO_ID || 'plan_lJMYbSI02qLfc',
      credits: 0,
      priceUsd: 2900,
      name: 'Pro',
    },
  ];
}

/**
 * Archived subscription plans — never sold or listed, but still recognised
 * when Whop delivers a renewal/payment for an existing subscriber. They
 * resolve to the Pro feature set (see WHOP_PLAN_TIERS in plans/features.ts).
 */
function getLegacyPlanMappings(): PlanMapping[] {
  return [
    {
      internalId: 'creator',
      externalId: process.env.WHOP_PLAN_CREATOR_ID || 'plan_CuyTYByXl5ObO',
      credits: 0,
      priceUsd: 9900,
      name: 'Creator',
    },
    {
      internalId: 'studio',
      externalId: process.env.WHOP_PLAN_STUDIO_ID || 'plan_RYV6nzrUZEHo9',
      credits: 0,
      priceUsd: 14900,
      name: 'Studio',
    },
  ];
}

/** Sellable + archived plans — for matching incoming payments only. */
function getKnownPlanMappings(): PlanMapping[] {
  return [...getPlanMappings(), ...getLegacyPlanMappings()];
}

/**
 * Credit Pack Mappings — one-time grand opening purchases
 */
function getCreditPackMappings(): PlanMapping[] {
  return [
    {
      internalId: 'starter-drop',
      externalId: process.env.WHOP_PACK_STARTER_DROP_ID || '',
      credits: 400,
      priceUsd: 900,
      name: 'Starter Drop',
    },
    {
      internalId: 'creator-pack',
      externalId: process.env.WHOP_PACK_CREATOR_ID || '',
      credits: 1500,
      priceUsd: 2900,
      name: 'Creator Pack',
    },
    {
      internalId: 'studio-bundle',
      externalId: process.env.WHOP_PACK_STUDIO_ID || '',
      credits: 5000,
      priceUsd: 9900,
      name: 'Studio Bundle',
    },
    {
      internalId: 'founders-vault',
      externalId: process.env.WHOP_PACK_FOUNDERS_ID || '',
      credits: 12500,
      priceUsd: 19900,
      name: "Founder's Vault",
    },
  ];
}

/**
 * Model Access by Plan Tier
 * Controls which AI models are available to each plan
 */
export const MODEL_ACCESS = {
  free: ['black-forest-labs/flux-1-schnell', 'stability-ai/sdxl', 'stability-ai/stable-diffusion-3.5-large-turbo', 'google/gemini-3.1-flash-image-preview', 'openai/gpt-5-image-mini', 'wavespeedai/wan-2.1-t2v-480p'],
  starter: ['black-forest-labs/flux-1-schnell', 'stability-ai/sdxl', 'stability-ai/stable-diffusion-3.5-large-turbo', 'google/gemini-3.1-flash-image-preview', 'openai/gpt-5-image-mini', 'wavespeedai/wan-2.1-t2v-480p', 'black-forest-labs/flux-1-dev', 'black-forest-labs/flux-1.1-pro', 'stability-ai/stable-diffusion-3.5-large', 'ideogram/ideogram-v2-turbo', 'recraft/recraft-v3', 'openai/gpt-image-1', 'stability-ai/stable-diffusion-3.5-large'],
  creator: ['black-forest-labs/flux-1-schnell', 'stability-ai/sdxl', 'stability-ai/stable-diffusion-3.5-large-turbo', 'google/gemini-3.1-flash-image-preview', 'openai/gpt-5-image-mini', 'wavespeedai/wan-2.1-t2v-480p', 'black-forest-labs/flux-1-dev', 'black-forest-labs/flux-1.1-pro', 'stability-ai/stable-diffusion-3.5-large', 'ideogram/ideogram-v2-turbo', 'recraft/recraft-v3', 'openai/gpt-image-1', 'black-forest-labs/flux-1-pro', 'black-forest-labs/flux-1.1-pro-ultra', 'ideogram/ideogram-v2', 'google/gemini-3-pro-image-preview', 'openai/gpt-5-image'],
  pro: ['black-forest-labs/flux-1-schnell', 'stability-ai/sdxl', 'stability-ai/stable-diffusion-3.5-large-turbo', 'google/gemini-3.1-flash-image-preview', 'openai/gpt-5-image-mini', 'wavespeedai/wan-2.1-t2v-480p', 'black-forest-labs/flux-1-dev', 'black-forest-labs/flux-1.1-pro', 'stability-ai/stable-diffusion-3.5-large', 'ideogram/ideogram-v2-turbo', 'recraft/recraft-v3', 'openai/gpt-image-1', 'black-forest-labs/flux-1-pro', 'black-forest-labs/flux-1.1-pro-ultra', 'ideogram/ideogram-v2', 'google/gemini-3-pro-image-preview', 'openai/gpt-5-image', 'google/veo-3', 'openai/sora', 'minimax/video-01', 'luma/ray', 'kwaivgi/kling-v2.1-5s-t2v', 'kwaivgi/kling-v2.1-i2v', 'wan-video/wan-2.6-flash-i2v'],
  studio: ['black-forest-labs/flux-1-schnell', 'stability-ai/sdxl', 'stability-ai/stable-diffusion-3.5-large-turbo', 'google/gemini-3.1-flash-image-preview', 'openai/gpt-5-image-mini', 'wavespeedai/wan-2.1-t2v-480p', 'black-forest-labs/flux-1-dev', 'black-forest-labs/flux-1.1-pro', 'stability-ai/stable-diffusion-3.5-large', 'ideogram/ideogram-v2-turbo', 'recraft/recraft-v3', 'openai/gpt-image-1', 'black-forest-labs/flux-1-pro', 'black-forest-labs/flux-1.1-pro-ultra', 'ideogram/ideogram-v2', 'google/gemini-3-pro-image-preview', 'openai/gpt-5-image', 'google/veo-3', 'openai/sora', 'minimax/video-01', 'luma/ray', 'kwaivgi/kling-v2.1-5s-t2v', 'kwaivgi/kling-v2.1-i2v', 'wan-video/wan-2.6-flash-i2v'], // All models + enterprise features
};

/**
 * Verify Whop webhook signature
 * Whop uses HMAC-SHA256 signature in the 'whop-signature' header
 */
function verifyWebhookSignature(
  payload: string,
  signature: string | null,
  secret: string
): boolean {
  if (!signature || !secret) {
    console.error('[Whop] Missing signature or secret');
    return false;
  }

  try {
    // Whop signature format: t=timestamp,v1=signature
    const parts = signature.split(',');
    const timestamp = parts.find(p => p.startsWith('t='))?.slice(2);
    const sig = parts.find(p => p.startsWith('v1='))?.slice(3);

    if (!timestamp || !sig) {
      // Fallback: try direct HMAC comparison (older format)
      const expected = createHmac('sha256', secret)
        .update(payload)
        .digest('hex');
      return timingSafeEqual(
        Buffer.from(signature),
        Buffer.from(expected)
      );
    }

    // Verify timestamp isn't too old (5 min tolerance)
    const timestampMs = parseInt(timestamp) * 1000;
    const now = Date.now();
    if (Math.abs(now - timestampMs) > 5 * 60 * 1000) {
      console.error('[Whop] Webhook timestamp too old');
      return false;
    }

    // Compute expected signature
    const signedPayload = `${timestamp}.${payload}`;
    const expected = createHmac('sha256', secret)
      .update(signedPayload)
      .digest('hex');

    return timingSafeEqual(
      Buffer.from(sig),
      Buffer.from(expected)
    );
  } catch (error) {
    console.error('[Whop] Signature verification error:', error);
    return false;
  }
}

export class WhopProvider implements PaymentProvider {
  name = 'whop' as const;
  private _client: Whop | null = null;
  private companyId: string = '';

  constructor() {
    // Lazy initialization - don't throw at build time
    this.companyId = process.env.WHOP_COMPANY_ID || '';
  }

  private get client(): Whop {
    if (!this._client) {
      const apiKey = process.env.WHOP_API_KEY;
      if (!apiKey) {
        throw new Error('WHOP_API_KEY not configured');
      }
      this._client = new Whop({ apiKey });
    }
    return this._client;
  }

  async createCheckout(params: CheckoutParams): Promise<CheckoutResult> {
    const isCreditPack = params.isCreditPack === true;
    const mappings = isCreditPack ? getCreditPackMappings() : getPlanMappings();
    const plan = mappings.find(p => p.internalId === params.planId);
    if (!plan) {
      throw new Error(`Unknown ${isCreditPack ? 'credit pack' : 'plan'}: ${params.planId}`);
    }

    const productId = process.env.WHOP_PRODUCT_ID;

    if (isCreditPack) {
      // One-time credit pack purchase
      try {
        // If an external plan ID is configured for this pack, use it
        if (plan.externalId) {
          const session = await this.client.checkoutConfigurations.create({
            plan_id: plan.externalId,
            redirect_url: params.successUrl,
            metadata: {
              user_id: params.userId,
              email: params.userEmail,
              plan_id: plan.internalId,
              type: 'credit-pack',
            },
          });
          const checkoutUrl = session.purchase_url || `https://whop.com/checkout/${session.id}`;
          console.log(`[Whop] Credit pack checkout created for ${params.planId}: ${checkoutUrl}`);
          return { url: checkoutUrl, sessionId: session.id };
        }

        // Create inline one-time plan.
        // Whop enforces a 30-char max on plan.title — keep it short.
        const session = await this.client.checkoutConfigurations.create({
          plan: {
            company_id: this.companyId,
            product_id: productId || undefined,
            currency: 'usd',
            plan_type: 'one_time',
            initial_price: plan.priceUsd / 100,
            title: plan.name,
            description: `${plan.credits.toLocaleString()} credits — one-time grand opening pack`,
          },
          redirect_url: params.successUrl,
          metadata: {
            user_id: params.userId,
            email: params.userEmail,
            plan_id: plan.internalId,
            type: 'credit-pack',
            credits: String(plan.credits),
          },
        });

        const checkoutUrl = session.purchase_url || `https://whop.com/checkout/${session.id}`;
        console.log(`[Whop] Credit pack checkout created for ${params.planId} (inline): ${checkoutUrl}`);
        return { url: checkoutUrl, sessionId: session.id };
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        console.error(`[Whop] Credit pack checkout failed for ${params.planId}:`, e);
        throw new Error(`Failed to create checkout for credit pack ${params.planId}: ${msg}`);
      }
    }

    // Subscription plan checkout
    if (!plan.externalId) {
      console.error(`[Whop] Missing externalId for plan ${params.planId}. Env WHOP_PLAN_${params.planId.toUpperCase()}_ID is not set.`);
      throw new Error(`Plan ${params.planId} is not configured. Contact support.`);
    }

    // Create checkout with inline plan — no initial fee
    try {
      const session = await this.client.checkoutConfigurations.create({
        plan: {
          company_id: this.companyId,
          product_id: productId || undefined,
          currency: 'usd',
          plan_type: 'renewal',
          billing_period: 30,
          renewal_price: plan.priceUsd / 100,
          initial_price: 0,
          title: plan.name,
        },
        redirect_url: params.successUrl,
        metadata: {
          user_id: params.userId,
          email: params.userEmail,
          plan_id: plan.internalId,
        },
      });

      const checkoutUrl = session.purchase_url || `https://whop.com/checkout/${session.id}`;
      console.log(`[Whop] Checkout session created for ${params.planId} (no initial fee): ${checkoutUrl}`);

      return {
        url: checkoutUrl,
        sessionId: session.id,
      };
    } catch (e) {
      console.warn(`[Whop] Inline plan checkout failed, falling back to plan_id:`, e);
      // Fallback: use existing plan_id (may have initial fee)
      try {
        const session = await this.client.checkoutConfigurations.create({
          plan_id: plan.externalId,
          redirect_url: params.successUrl,
          metadata: {
            user_id: params.userId,
            email: params.userEmail,
          },
        });
        const checkoutUrl = session.purchase_url || `https://whop.com/checkout/${plan.externalId}/?session=${session.id}`;
        return { url: checkoutUrl, sessionId: session.id };
      } catch (e2) {
        console.warn(`[Whop] All checkout methods failed, using static URL:`, e2);
        const checkoutUrl = `https://whop.com/checkout/${plan.externalId}?d=true&email=${encodeURIComponent(params.userEmail)}&redirect_url=${encodeURIComponent(params.successUrl)}`;
        return { url: checkoutUrl, sessionId: plan.externalId };
      }
    }
  }

  /**
   * Look a payment up at Whop and report who paid for which plan. Used by the
   * post-checkout redirect so a plan is only activated for a payment Whop
   * confirms — never on the client's say-so.
   */
  async verifyPayment(paymentId: string): Promise<{
    paid: boolean;
    planId?: string;
    userId?: string;
    email?: string;
    membershipId?: string;
  }> {
    const payment = await this.client.payments.retrieve(paymentId);
    const metadata = (payment.metadata || {}) as Record<string, unknown>;
    const metadataPlanId = typeof metadata.plan_id === 'string' ? metadata.plan_id : undefined;
    const plan =
      getKnownPlanMappings().find(p => p.externalId === payment.plan?.id) ||
      (metadata.type !== 'credit-pack' && metadataPlanId
        ? getKnownPlanMappings().find(p => p.internalId === metadataPlanId)
        : undefined);
    return {
      paid: payment.status === 'paid' || payment.substatus === 'succeeded',
      planId: plan?.internalId,
      userId: typeof metadata.user_id === 'string' ? metadata.user_id : undefined,
      email: payment.user?.email ?? (typeof metadata.email === 'string' ? metadata.email : undefined),
      membershipId: payment.membership?.id,
    };
  }

  async handleWebhook(request: Request): Promise<WebhookEvent> {
    // Get raw body for signature verification
    const rawBody = await request.text();
    
    // Verify webhook signature
    const signature = request.headers.get('whop-signature');
    const secret = process.env.WHOP_WEBHOOK_SECRET;
    
    if (!secret) {
      throw new Error('WHOP_WEBHOOK_SECRET not configured');
    }

    if (!verifyWebhookSignature(rawBody, signature, secret)) {
      throw new Error('Invalid webhook signature');
    }

    const payload = JSON.parse(rawBody);
    const eventType = payload.type;
    
    console.log(`[Whop] Verified webhook: ${eventType}`);

    // Map Whop events to our internal types
    if (eventType === 'payment.succeeded') {
      const data = payload.data;
      const planId = data.plan?.id;
      const metadataPlanId = data.metadata?.plan_id;
      const isCreditPack = data.metadata?.type === 'credit-pack';

      // Look up in subscription plans first, then credit packs
      let plan = getKnownPlanMappings().find(p => p.externalId === planId);
      if (!plan && isCreditPack && metadataPlanId) {
        plan = getCreditPackMappings().find(p => p.internalId === metadataPlanId);
      }
      // Subscription checkouts are created with an inline plan (see
      // createCheckout), so Whop's plan id is not one of ours — the plan the
      // user bought travels in the checkout metadata.
      if (!plan && !isCreditPack && metadataPlanId) {
        plan = getKnownPlanMappings().find(p => p.internalId === metadataPlanId);
      }
      if (!plan) {
        plan = getCreditPackMappings().find(p => p.externalId === planId);
      }
      
      // Whop sends amount in dollars. Our priceUsd is in cents, so convert.
      const whopAmount = data.amount || data.final_amount || 0;
      const amountUsd = whopAmount > 0 ? whopAmount : (plan?.priceUsd ? plan.priceUsd / 100 : 0);

      return {
        type: 'payment.succeeded',
        provider: 'whop',
        data: {
          userId: data.user?.id,
          userEmail: data.user?.email,
          planId: plan?.internalId,
          credits: plan?.credits || 0,
          membershipId: data.membership?.id,
          amountUsd,
          raw: payload,
        },
      };
    }

    // Whop emits several shapes for failures depending on product config:
    //   payment.failed, payment_attempt.failed, membership.payment_failed
    // Normalize them all into 'payment.failed'.
    if (
      eventType === 'payment.failed' ||
      eventType === 'payment_attempt.failed' ||
      eventType === 'membership.payment_failed'
    ) {
      const data = payload.data || {};
      const planId = data.plan?.id;
      const metadataPlanId = data.metadata?.plan_id;
      const plan =
        getKnownPlanMappings().find(p => p.externalId === planId) ||
        (metadataPlanId ? getKnownPlanMappings().find(p => p.internalId === metadataPlanId) : undefined);

      const rawAmount = data.amount || data.final_amount || 0;
      const amountUsd = rawAmount > 0 ? rawAmount : plan ? plan.priceUsd / 100 : 0;

      return {
        type: 'payment.failed',
        provider: 'whop',
        data: {
          userId: data.user?.id,
          userEmail: data.user?.email,
          planId: plan?.internalId || metadataPlanId,
          membershipId: data.membership?.id || data.membership_id,
          amountUsd,
          providerPaymentId: data.id,
          failureCode: data.failure_code || data.error_code || data.decline_code,
          failureMessage: data.failure_message || data.error_message || data.decline_reason,
          raw: payload,
        },
      };
    }

    if (eventType === 'membership.activated') {
      const data = payload.data;
      return {
        type: 'membership.activated',
        provider: 'whop',
        data: {
          userId: data.user?.id,
          userEmail: data.user?.email,
          membershipId: data.id,
          raw: payload,
        },
      };
    }

    if (eventType === 'membership.deactivated') {
      const data = payload.data;
      return {
        type: 'membership.deactivated',
        provider: 'whop',
        data: {
          userId: data.user?.id,
          userEmail: data.user?.email,
          membershipId: data.id,
          raw: payload,
        },
      };
    }

    return {
      type: 'unknown',
      provider: 'whop',
      data: { raw: payload },
    };
  }

  async getCustomerPortal(userId: string): Promise<string | null> {
    // Whop doesn't have a dedicated portal URL
    // Users manage subscriptions via their Whop dashboard
    return 'https://whop.com/orders';
  }

  // Helper to get plan mapping
  getPlanMapping(internalId: string): PlanMapping | undefined {
    return getKnownPlanMappings().find(p => p.internalId === internalId);
  }

  getPlanMappingByExternal(externalId: string): PlanMapping | undefined {
    return getKnownPlanMappings().find(p => p.externalId === externalId);
  }

  /** Sellable plans only (Starter, Pro) — what pricing surfaces list. */
  getAllPlans(): PlanMapping[] {
    return getPlanMappings();
  }

  /** Archived plans still honoured for existing subscribers (Creator, Studio). */
  getLegacyPlans(): PlanMapping[] {
    return getLegacyPlanMappings();
  }

  /**
   * Check if user has access to a specific model
   */
  hasModelAccess(planTier: string, modelId: string): boolean {
    const allowedModels = MODEL_ACCESS[planTier as keyof typeof MODEL_ACCESS] || MODEL_ACCESS.free;
    return allowedModels.includes(modelId);
  }
}

export const whopProvider = new WhopProvider();

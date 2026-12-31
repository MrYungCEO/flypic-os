/**
 * FlyPic Modular Payment System - Types
 */

export type PaymentProviderType = 'whop' | 'stripe' | 'square';

export interface PaymentProvider {
  name: PaymentProviderType;
  
  /** Create a checkout session and return the URL */
  createCheckout(params: CheckoutParams): Promise<CheckoutResult>;
  
  /** Verify and parse a webhook request */
  handleWebhook(request: Request): Promise<WebhookEvent>;
  
  /** Get customer portal URL for managing subscription */
  getCustomerPortal?(userId: string): Promise<string | null>;
}

export interface CheckoutParams {
  planId: string;          // Internal plan ID: 'pro' | 'creator' or credit pack ID
  userId: string;          // Clerk user ID
  userEmail: string;
  successUrl: string;
  cancelUrl: string;
  isCreditPack?: boolean;  // True for one-time credit pack purchases
}

export interface CheckoutResult {
  url: string;
  sessionId?: string;
}

export interface WebhookEvent {
  type:
    | 'payment.succeeded'
    | 'payment.failed'
    | 'payment.refunded'
    | 'membership.activated'
    | 'membership.deactivated'
    | 'unknown';
  provider: PaymentProviderType;
  data: {
    userId?: string;
    userEmail?: string;
    planId?: string;
    credits?: number;
    membershipId?: string;
    amountUsd?: number; // Amount paid in cents
    providerPaymentId?: string;
    failureCode?: string;       // e.g. 'card_declined' | 'insufficient_funds'
    failureMessage?: string;    // Human-readable reason from the provider
    raw: unknown;
  };
}

export interface PlanMapping {
  internalId: string;      // 'pro' | 'creator'
  externalId: string;      // Provider's plan ID
  credits: number;         // Credits to grant
  priceUsd: number;        // Price in cents
  name: string;
}

export interface ProviderConfig {
  name: PaymentProviderType;
  enabled: boolean;
  isDefault: boolean;
  plans: PlanMapping[];
  // Provider-specific config stored as JSON
  config: Record<string, string>;
}

// Credit tiers
export const CREDIT_TIERS: Record<string, { credits: number; price: number }> = {
  pro: { credits: 500, price: 2900 },
  creator: { credits: 3000, price: 9900 },
};

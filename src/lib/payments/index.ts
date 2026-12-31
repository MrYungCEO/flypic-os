/**
 * FlyPic Modular Payment System
 * 
 * Supports multiple payment providers with admin-configurable switching.
 * Default: Whop (with existing 6-figure history)
 * Future: Stripe, Square
 */

import type { PaymentProvider, PaymentProviderType, ProviderConfig } from './types';
import { WhopProvider } from './providers/whop';

// Provider registry
const providers: Record<string, PaymentProvider> = {};

// Default provider (can be overridden via admin config)
let defaultProvider: PaymentProviderType = 'whop';

/**
 * Initialize a payment provider
 */
function initProvider(type: PaymentProviderType): PaymentProvider {
  switch (type) {
    case 'whop':
      return new WhopProvider();
    case 'stripe':
      // TODO: Implement Stripe provider
      throw new Error('Stripe provider not yet implemented');
    case 'square':
      // TODO: Implement Square provider
      throw new Error('Square provider not yet implemented');
    default:
      throw new Error(`Unknown provider: ${type}`);
  }
}

/**
 * Get a payment provider instance
 */
export function getProvider(type?: PaymentProviderType): PaymentProvider {
  const providerType = type || defaultProvider;
  
  if (!providers[providerType]) {
    providers[providerType] = initProvider(providerType);
  }
  
  return providers[providerType];
}

/**
 * Get the default payment provider
 */
export function getDefaultProvider(): PaymentProvider {
  return getProvider(defaultProvider);
}

/**
 * Set the default payment provider (for admin config)
 */
export function setDefaultProvider(type: PaymentProviderType): void {
  defaultProvider = type;
}

/**
 * Get list of available providers
 */
export function getAvailableProviders(): PaymentProviderType[] {
  const available: PaymentProviderType[] = [];
  
  // Check which providers are configured
  if (process.env.WHOP_API_KEY) {
    available.push('whop');
  }
  if (process.env.STRIPE_SECRET_KEY) {
    available.push('stripe');
  }
  // Square would go here
  
  return available;
}

/**
 * Check if a provider is configured
 */
export function isProviderConfigured(type: PaymentProviderType): boolean {
  switch (type) {
    case 'whop':
      return !!process.env.WHOP_API_KEY && !!process.env.WHOP_COMPANY_ID;
    case 'stripe':
      return !!process.env.STRIPE_SECRET_KEY;
    case 'square':
      return false; // Not yet implemented
    default:
      return false;
  }
}

// Re-export types
export * from './types';

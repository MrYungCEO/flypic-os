/**
 * Model Pricing Configuration
 * 
 * Centralized pricing for all AI models used in FlyPic.
 * This is the SINGLE SOURCE OF TRUTH for credit costs.
 * 
 * Pricing strategy:
 * - 1 credit = $0.10 USD
 * - We charge 10-20x API cost for healthy margins
 * - Cheaper models subsidize premium ones
 */

import { prisma } from '@/lib/db';
import { HIGGSFIELD_MODELS } from '@/lib/higgsfield-catalog';

// ==================== Model Pricing Registry ====================

export interface ModelPricing {
  modelId: string;           // Full provider ID (e.g., 'google/gemini-3-pro-image-preview')
  friendlyName: string;      // Short name (e.g., 'nanobanana')
  displayName: string;       // UI name (e.g., 'Nano Banana Pro')
  creditCost: number;        // Credits per generation
  apiCostUsd: number;        // Actual API cost (for margin tracking)
  type: 'image' | 'video' | 'text';
  tier: 'free' | 'budget' | 'standard' | 'premium' | 'enterprise';
  isActive: boolean;
}

const higgsfieldFriendly = (id: string) => id.replace('/', '-');

function higgsfieldPricing(): Record<string, ModelPricing> {
  return Object.fromEntries(HIGGSFIELD_MODELS.map((m) => [m.id, {
    modelId: m.id,
    friendlyName: higgsfieldFriendly(m.id),
    displayName: m.name,
    creditCost: m.creditCost,
    apiCostUsd: m.apiCostUsd,
    type: m.type,
    tier: 'premium',
    isActive: true,
  } satisfies ModelPricing]));
}

function higgsfieldAliases(): Record<string, string> {
  return Object.fromEntries(HIGGSFIELD_MODELS.map((m) => [higgsfieldFriendly(m.id), m.id]));
}

/**
 * Default pricing (used when DB has no entry)
 * KEEP THIS UPDATED with actual API costs
 */
export const DEFAULT_MODEL_PRICING: Record<string, ModelPricing> = {
  // ==================== Gemini / Nano Banana ====================
  'google/gemini-3-pro-image-preview': {
    modelId: 'google/gemini-3-pro-image-preview',
    friendlyName: 'nanobanana',
    displayName: 'Nano Banana Pro',
    creditCost: 4,
    apiCostUsd: 0.134,
    type: 'image',
    tier: 'premium',
    isActive: true,
  },
  'google/gemini-3.1-flash-image-preview': {
    modelId: 'google/gemini-3.1-flash-image-preview',
    friendlyName: 'gemini-flash',
    displayName: 'Gemini Flash',
    creditCost: 1,
    apiCostUsd: 0.005,
    type: 'image',
    tier: 'budget',
    isActive: true,
  },
  'google/gemini-2.5-flash-image': {
    modelId: 'google/gemini-2.5-flash-image',
    friendlyName: 'gemini-2.5',
    displayName: 'Gemini 2.5 Flash',
    creditCost: 1,
    apiCostUsd: 0.025,
    type: 'image',
    tier: 'budget',
    isActive: true,
  },

  // ==================== Higgsfield ====================
  // Derived from the catalog (src/lib/higgsfield-catalog.ts) — add models there.
  // VERIFY: catalog costs are estimates; BYOK jobs are never charged credits.
  ...higgsfieldPricing(),

  // ==================== OpenAI / GPT Image ====================
  'openai/gpt-5-image': {
    modelId: 'openai/gpt-5-image',
    friendlyName: 'gpt-image',
    displayName: 'GPT-5 Image',
    creditCost: 3,
    apiCostUsd: 0.080,
    type: 'image',
    tier: 'premium',
    isActive: true,
  },
  'openai/gpt-5-image-mini': {
    modelId: 'openai/gpt-5-image-mini',
    friendlyName: 'gpt-image-mini',
    displayName: 'GPT-5 Image Mini',
    creditCost: 1,
    apiCostUsd: 0.020,
    type: 'image',
    tier: 'standard',
    isActive: true,
  },
  'openai/gpt-image-1': {
    modelId: 'openai/gpt-image-1',
    friendlyName: 'dall-e',
    displayName: 'DALL-E',
    creditCost: 2,
    apiCostUsd: 0.040,
    type: 'image',
    tier: 'standard',
    isActive: true,
  },

  // ==================== FLUX Models ====================
  'black-forest-labs/flux-1-schnell': {
    modelId: 'black-forest-labs/flux-1-schnell',
    friendlyName: 'flux-schnell',
    displayName: 'FLUX Schnell',
    creditCost: 1,
    apiCostUsd: 0.003,
    type: 'image',
    tier: 'budget',
    isActive: true,
  },
  'black-forest-labs/flux-1-dev': {
    modelId: 'black-forest-labs/flux-1-dev',
    friendlyName: 'flux-dev',
    displayName: 'FLUX Dev',
    creditCost: 2,
    apiCostUsd: 0.025,
    type: 'image',
    tier: 'standard',
    isActive: true,
  },
  'black-forest-labs/flux-1-pro': {
    modelId: 'black-forest-labs/flux-1-pro',
    friendlyName: 'flux-pro',
    displayName: 'FLUX Pro',
    creditCost: 3,
    apiCostUsd: 0.055,
    type: 'image',
    tier: 'premium',
    isActive: true,
  },
  'black-forest-labs/flux-1.1-pro': {
    modelId: 'black-forest-labs/flux-1.1-pro',
    friendlyName: 'flux-1.1-pro',
    displayName: 'FLUX 1.1 Pro',
    creditCost: 2,
    apiCostUsd: 0.040,
    type: 'image',
    tier: 'standard',
    isActive: true,
  },
  'black-forest-labs/flux-1.1-pro-ultra': {
    modelId: 'black-forest-labs/flux-1.1-pro-ultra',
    friendlyName: 'flux-1.1-ultra',
    displayName: 'FLUX 1.1 Pro Ultra',
    creditCost: 4,
    apiCostUsd: 0.080,
    type: 'image',
    tier: 'premium',
    isActive: true,
  },

  // ==================== Ideogram (best for text) ====================
  'ideogram/ideogram-v2': {
    modelId: 'ideogram/ideogram-v2',
    friendlyName: 'ideogram',
    displayName: 'Ideogram v2',
    creditCost: 3,
    apiCostUsd: 0.080,
    type: 'image',
    tier: 'premium',
    isActive: true,
  },
  'ideogram/ideogram-v2-turbo': {
    modelId: 'ideogram/ideogram-v2-turbo',
    friendlyName: 'ideogram-turbo',
    displayName: 'Ideogram v2 Turbo',
    creditCost: 2,
    apiCostUsd: 0.040,
    type: 'image',
    tier: 'standard',
    isActive: true,
  },

  // ==================== Recraft ====================
  'recraft/recraft-v3': {
    modelId: 'recraft/recraft-v3',
    friendlyName: 'recraft',
    displayName: 'Recraft v3',
    creditCost: 2,
    apiCostUsd: 0.040,
    type: 'image',
    tier: 'standard',
    isActive: true,
  },

  // ==================== SDXL (legacy) ====================
  'stabilityai/sdxl': {
    modelId: 'stabilityai/sdxl',
    friendlyName: 'sdxl',
    displayName: 'Stable Diffusion XL',
    creditCost: 1,
    apiCostUsd: 0.002,
    type: 'image',
    tier: 'budget',
    isActive: true,
  },

  // ==================== Stable Diffusion 3.5 ====================
  'stabilityai/sd-3.5-large': {
    modelId: 'stabilityai/sd-3.5-large',
    friendlyName: 'sd-3.5-large',
    displayName: 'SD 3.5 Large',
    creditCost: 2,
    apiCostUsd: 0.035,
    type: 'image',
    tier: 'standard',
    isActive: true,
  },
  'stabilityai/sd-3.5-turbo': {
    modelId: 'stabilityai/sd-3.5-turbo',
    friendlyName: 'sd-3.5-turbo',
    displayName: 'SD 3.5 Turbo',
    creditCost: 1,
    apiCostUsd: 0.020,
    type: 'image',
    tier: 'budget',
    isActive: true,
  },

  // ==================== Edit Models (Upscale/BG Remove) ====================
  'clarity-upscaler': {
    modelId: 'clarity-upscaler',
    friendlyName: 'upscale',
    displayName: 'Clarity Upscaler',
    creditCost: 2, // Base cost for 2x
    apiCostUsd: 0.01,
    type: 'image',
    tier: 'standard',
    isActive: true,
  },
  'remove-bg': {
    modelId: 'remove-bg',
    friendlyName: 'bgremove',
    displayName: 'Background Removal',
    creditCost: 3,
    apiCostUsd: 0.015,
    type: 'image',
    tier: 'standard',
    isActive: true,
  },

  // ==================== Gemma 4 ====================
  'google/gemma-4-31b-it': {
    modelId: 'google/gemma-4-31b-it',
    friendlyName: 'gemma4',
    displayName: 'Gemma 4',
    creditCost: 0,
    apiCostUsd: 0,
    type: 'text',
    tier: 'free',
    isActive: true,
  },

  // ==================== Text Models ====================
  'google/gemini-2.0-flash': {
    modelId: 'google/gemini-2.0-flash',
    friendlyName: 'gemini-text',
    displayName: 'Gemini 2.0 Flash (Text)',
    creditCost: 0.1,
    apiCostUsd: 0.00025,
    type: 'text',
    tier: 'budget',
    isActive: true,
  },
  'google/gemini-2.5-flash': {
    modelId: 'google/gemini-2.5-flash',
    friendlyName: 'gemini-2.5-text',
    displayName: 'Gemini 2.5 Flash (Text)',
    creditCost: 0.15,
    apiCostUsd: 0.0003,
    type: 'text',
    tier: 'standard',
    isActive: true,
  },
};

/**
 * Friendly name → Model ID mapping
 */
export const FRIENDLY_NAME_MAP: Record<string, string> = {
  'nanobanana': 'google/gemini-3-pro-image-preview',
  'gemini': 'google/gemini-3-pro-image-preview',
  'gemini-flash': 'google/gemini-3.1-flash-image-preview',
  'gemini-2.5': 'google/gemini-2.5-flash-image',
  'gpt-image': 'openai/gpt-5-image',
  'gpt-image-mini': 'openai/gpt-5-image-mini',
  'dall-e': 'openai/gpt-image-1',
  'flux-schnell': 'black-forest-labs/flux-1-schnell',
  'flux-dev': 'black-forest-labs/flux-1-dev',
  'flux-pro': 'black-forest-labs/flux-1-pro',
  'flux-1.1-pro': 'black-forest-labs/flux-1.1-pro',
  'flux-1.1-ultra': 'black-forest-labs/flux-1.1-pro-ultra',
  'ideogram': 'ideogram/ideogram-v2',
  'ideogram-turbo': 'ideogram/ideogram-v2-turbo',
  'recraft': 'recraft/recraft-v3',
  'sdxl': 'stabilityai/sdxl',
  'sd-3.5-large': 'stabilityai/sd-3.5-large',
  'sd-3.5-turbo': 'stabilityai/sd-3.5-turbo',
  'gemma4': 'google/gemma-4-31b-it',
  'higgsfield': 'higgsfield/soul',
  ...higgsfieldAliases(),
  'upscale': 'clarity-upscaler',
  'bgremove': 'remove-bg',
};

// ==================== Cache ====================

interface PricingCache {
  models: Map<string, ModelPricing>;
  lastFetch: number;
}

const CACHE_TTL = 5 * 60 * 1000; // 5 minutes
let cache: PricingCache = {
  models: new Map(),
  lastFetch: 0,
};

/**
 * Refresh pricing cache from database
 */
async function refreshCache(): Promise<void> {
  const now = Date.now();
  if (now - cache.lastFetch < CACHE_TTL && cache.models.size > 0) return;

  try {
    const models = await prisma.aiModel.findMany({
      where: { isActive: true },
      select: {
        modelId: true,
        name: true,
        creditCost: true,
        type: true,
        tier: true,
      },
    });

    cache.models.clear();
    
    // Load DB models first
    for (const m of models) {
      const defaultPricing = DEFAULT_MODEL_PRICING[m.modelId];
      cache.models.set(m.modelId, {
        modelId: m.modelId,
        friendlyName: defaultPricing?.friendlyName || m.modelId.split('/').pop() || m.modelId,
        displayName: m.name,
        creditCost: m.creditCost ?? defaultPricing?.creditCost ?? 5,
        apiCostUsd: defaultPricing?.apiCostUsd ?? 0.01,
        type: (m.type as 'image' | 'video' | 'text') || 'image',
        tier: (m.tier as ModelPricing['tier']) || 'standard',
        isActive: true,
      });
    }

    // Fill in defaults for models not in DB
    for (const [modelId, pricing] of Object.entries(DEFAULT_MODEL_PRICING)) {
      if (!cache.models.has(modelId)) {
        cache.models.set(modelId, pricing);
      }
    }

    cache.lastFetch = now;
    console.log(`[ModelPricing] Cache refreshed: ${cache.models.size} models`);
  } catch (error) {
    console.error('[ModelPricing] Cache refresh failed:', error);
    
    // Fall back to defaults
    if (cache.models.size === 0) {
      for (const [modelId, pricing] of Object.entries(DEFAULT_MODEL_PRICING)) {
        cache.models.set(modelId, pricing);
      }
    }
  }
}

/**
 * Invalidate cache (call after admin updates)
 */
export function invalidatePricingCache(): void {
  cache.lastFetch = 0;
  console.log('[ModelPricing] Cache invalidated');
}

// ==================== Public API ====================

/**
 * Resolve a friendly model name to full model ID
 */
export function resolveModelId(nameOrId: string): string {
  return FRIENDLY_NAME_MAP[nameOrId.toLowerCase()] || nameOrId;
}

/**
 * Get pricing for a model by ID or friendly name
 */
export async function getModelPricing(modelIdOrName: string): Promise<ModelPricing | null> {
  await refreshCache();
  
  const modelId = resolveModelId(modelIdOrName);
  
  // Try exact match
  if (cache.models.has(modelId)) {
    return cache.models.get(modelId)!;
  }
  
  // Try finding by friendly name
  for (const pricing of cache.models.values()) {
    if (pricing.friendlyName === modelIdOrName.toLowerCase()) {
      return pricing;
    }
  }
  
  // Return default pricing if not found
  const defaultPricing = DEFAULT_MODEL_PRICING[modelId];
  if (defaultPricing) {
    return defaultPricing;
  }
  
  // Ultimate fallback
  return {
    modelId,
    friendlyName: modelIdOrName,
    displayName: modelIdOrName,
    creditCost: 5, // Safe default
    apiCostUsd: 0.02,
    type: 'image',
    tier: 'standard',
    isActive: true,
  };
}

/**
 * Get credit cost for a model (simple helper)
 */
export async function getModelCreditCost(modelIdOrName: string): Promise<number> {
  const pricing = await getModelPricing(modelIdOrName);
  return pricing?.creditCost ?? 5;
}

/**
 * Get all active models with pricing
 */
export async function getAllModelPricing(): Promise<ModelPricing[]> {
  await refreshCache();
  return Array.from(cache.models.values()).filter(m => m.isActive);
}

/**
 * Get pricing grouped by tier
 */
export async function getPricingByTier(): Promise<Record<string, ModelPricing[]>> {
  const all = await getAllModelPricing();
  return all.reduce((acc, m) => {
    if (!acc[m.tier]) acc[m.tier] = [];
    acc[m.tier].push(m);
    return acc;
  }, {} as Record<string, ModelPricing[]>);
}

/**
 * Update model pricing in database
 */
export async function updateModelPricing(
  modelId: string,
  creditCost: number
): Promise<void> {
  await prisma.aiModel.updateMany({
    where: { modelId },
    data: { creditCost },
  });
  invalidatePricingCache();
}

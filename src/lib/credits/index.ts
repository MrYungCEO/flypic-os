/**
 * Credits Module - Unified Export
 * 
 * Import from '@/lib/credits' for all credit-related functionality.
 */

// Core credit operations
export {
  checkCredits,
  deductCredits,
  addCredits,
  getUserCredits,
  chargeForTextGeneration,
  chargeForImageGeneration,
  chargeForGeneration,
  preflightCreditCheck,
  calculateTextGenerationCost,
  getCreditValueUsd,
  getProfitMultiplier,
  setProfitMultiplier,
  getPricingSummary,
  isByokSource,
  type CreditCheckResult,
  type CreditDeductionResult,
  type TextGenerationCost,
} from './credit-service';

// Model pricing
export {
  getModelPricing,
  getModelCreditCost,
  getAllModelPricing,
  getPricingByTier,
  updateModelPricing,
  resolveModelId,
  invalidatePricingCache,
  DEFAULT_MODEL_PRICING,
  FRIENDLY_NAME_MAP,
  type ModelPricing,
} from './model-pricing';

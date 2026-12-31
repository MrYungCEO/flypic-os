/**
 * Credit Service — RETIRED (pure BYOK).
 *
 * FlyPic no longer has a credit system: every job runs on the user's own
 * provider key and plans unlock features only. The functions below keep
 * their signatures so existing call sites compile, but they never read,
 * check, deduct or add to `User.credits` (the column is kept only for
 * backward compatibility). A job is gated on the provider key instead —
 * see src/lib/byok/policy.ts and `resolveProviderKey`.
 *
 * Usage is still written to `designAgentUsageLog` (creditsUsed: 0) so usage
 * analytics keep working.
 *
 * Historical notes (no longer in effect):
 * 
 * PRICING STRATEGY (profitable by default):
 * - Gemini 2.0 Flash: $0.10/1M input, $0.40/1M output tokens
 * - We charge ~10-20x API cost for healthy margins
 * - 1 credit = $0.10 USD (configurable in admin)
 */

import { prisma } from '@/lib/db';
import type { KeySource } from '@/lib/byok/resolve';

// ==================== Types ====================

export interface CreditCheckResult {
  allowed: boolean;
  currentCredits: number;
  requiredCredits: number;
  shortfall: number;
}

export interface CreditDeductionResult {
  success: boolean;
  previousCredits: number;
  creditsDeducted: number;
  newCredits: number;
  reason?: string;
  /** Whose provider key ran the job. 'byok' jobs are never charged. */
  keySource?: KeySource;
}

/**
 * BYOK rule: a job that ran on the user's own provider key costs 0 credits
 * and is never blocked on balance. Platform-key jobs charge as normal.
 */
export function isByokSource(keySource?: KeySource | string | null): boolean {
  // Pure BYOK: every job runs on the user's own key.
  void keySource;
  return true;
}

export interface TextGenerationCost {
  inputTokens: number;
  outputTokens: number;
  apiCostUsd: number;
  creditCost: number;
}

// ==================== Constants ====================

// Default pricing (overridden by database values)
const DEFAULT_CREDIT_VALUE_USD = 0.10; // 1 credit = $0.10

// Gemini 2.0 Flash API costs
const GEMINI_FLASH_INPUT_COST_PER_1M = 0.10;  // $0.10 per 1M input tokens
const GEMINI_FLASH_OUTPUT_COST_PER_1M = 0.40; // $0.40 per 1M output tokens

// Profit multiplier (how much more we charge vs API cost)
// 15x margin means if API costs $0.001, we charge $0.015 worth of credits
const DEFAULT_PROFIT_MULTIPLIER = 15;

// Minimum credit charge for any text generation (prevents dust charges)
const MIN_TEXT_CREDIT_CHARGE = 0.1; // 0.1 credits minimum

// ==================== Core Functions ====================

/**
 * Get credit value in USD from database config
 */
export async function getCreditValueUsd(): Promise<number> {
  try {
    const config = await prisma.config.findUnique({
      where: { key: 'CREDIT_VALUE_USD' }
    });
    return parseFloat(config?.value || String(DEFAULT_CREDIT_VALUE_USD));
  } catch {
    return DEFAULT_CREDIT_VALUE_USD;
  }
}

/**
 * Get profit multiplier from database config
 */
export async function getProfitMultiplier(): Promise<number> {
  try {
    const config = await prisma.config.findUnique({
      where: { key: 'TEXT_GEN_PROFIT_MULTIPLIER' }
    });
    return parseFloat(config?.value || String(DEFAULT_PROFIT_MULTIPLIER));
  } catch {
    return DEFAULT_PROFIT_MULTIPLIER;
  }
}

/**
 * Calculate text generation cost in credits
 * 
 * Formula:
 * 1. Calculate API cost: (inputTokens * inputRate + outputTokens * outputRate)
 * 2. Apply profit multiplier: apiCost * multiplier
 * 3. Convert to credits: profitableCost / creditValueUsd
 * 4. Apply minimum charge
 */
export async function calculateTextGenerationCost(
  inputTokens: number,
  outputTokens: number
): Promise<TextGenerationCost> {
  // Calculate raw API cost
  const inputCost = (inputTokens / 1_000_000) * GEMINI_FLASH_INPUT_COST_PER_1M;
  const outputCost = (outputTokens / 1_000_000) * GEMINI_FLASH_OUTPUT_COST_PER_1M;
  const apiCostUsd = inputCost + outputCost;
  
  // Get pricing config
  const [creditValueUsd, profitMultiplier] = await Promise.all([
    getCreditValueUsd(),
    getProfitMultiplier()
  ]);
  
  // Calculate profitable credit cost
  const profitableCostUsd = apiCostUsd * profitMultiplier;
  let creditCost = profitableCostUsd / creditValueUsd;
  
  // Apply minimum charge
  creditCost = Math.max(creditCost, MIN_TEXT_CREDIT_CHARGE);
  
  // Round to 2 decimal places
  creditCost = Math.round(creditCost * 100) / 100;
  
  return {
    inputTokens,
    outputTokens,
    apiCostUsd,
    creditCost
  };
}

/**
 * Get user ID from email lookup
 */
async function getUserIdFromEmail(email: string): Promise<string | null> {
  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true }
  });
  return user?.id || null;
}

/**
 * Legacy preflight credit check by email (for compatibility)
 */
export async function preflightCreditCheckByEmail(
  email: string,
  requiredCredits: number,
  keySource?: KeySource
): Promise<{ canProceed: boolean; blockReason?: string; currentCredits?: number }> {
  // Pure BYOK: there is no balance to check.
  void email; void requiredCredits; void keySource;
  return { canProceed: true, currentCredits: 0 };
}

/**
 * Legacy charge by email (for compatibility)
 */
export async function chargeForGenerationByEmail(
  email: string,
  creditCost: number,
  context: Record<string, unknown>,
  userId?: string
): Promise<void> {
  // Pure BYOK: nothing is charged. Record the usage for analytics only.
  const actualUserId = userId || await getUserIdFromEmail(email);
  if (!actualUserId) return;
  await deductCredits(actualUserId, creditCost, (context.type as string) || 'generation', context);
}

/**
 * Check if user has enough credits for an operation
 */
export async function checkCredits(
  userId: string,
  requiredCredits: number,
  keySource?: KeySource
): Promise<CreditCheckResult> {
  // Pure BYOK: never gate on a balance.
  void userId; void requiredCredits; void keySource;
  return { allowed: true, currentCredits: 0, requiredCredits: 0, shortfall: 0 };
}

/**
 * Deduct credits from user account
 * Pure BYOK: never deducts; always succeeds
 */
export async function deductCredits(
  userId: string,
  amount: number,
  reason: string,
  metadata?: Record<string, unknown>
): Promise<CreditDeductionResult> {
  // Pure BYOK: charge nothing and never touch User.credits. Keep a usage row
  // so analytics can still count what ran.
  void amount;
  await prisma.designAgentUsageLog.create({
    data: {
      userId,
      action: 'byok_usage',
      creditsUsed: 0,
      metadata: { reason, ...metadata, keySource: 'byok' } as any,
    },
  }).catch((err) => console.error('[usage] usage log failed:', err));

  return { success: true, previousCredits: 0, creditsDeducted: 0, newCredits: 0, keySource: 'byok' };
}

/**
 * Combined operation: calculate cost, check credits, and deduct if allowed
 * Use this for text generation billing
 */
export async function chargeForTextGeneration(
  userId: string,
  inputTokens: number,
  outputTokens: number,
  context?: string,
  keySource?: KeySource
): Promise<{
  success: boolean;
  cost: TextGenerationCost;
  deduction?: CreditDeductionResult;
  error?: string;
}> {
  // Calculate cost
  const cost = await calculateTextGenerationCost(inputTokens, outputTokens);
  
  // Check and deduct
  const deduction = await deductCredits(
    userId,
    cost.creditCost,
    'text_generation',
    {
      inputTokens,
      outputTokens,
      apiCostUsd: cost.apiCostUsd,
      context,
      ...(keySource ? { keySource } : {}),
    }
  );
  
  if (!deduction.success) {
    return {
      success: false,
      cost,
      deduction,
      error: deduction.reason
    };
  }
  
  return {
    success: true,
    cost,
    deduction
  };
}

/**
 * Charge for image generation
 * Uses the model's creditCost from database or model-pricing defaults
 */
export async function chargeForImageGeneration(
  userId: string,
  modelId: string,
  imageCount: number = 1,
  context?: {
    prompt?: string;
    style?: string;
    action?: string;
    keySource?: KeySource;
  }
): Promise<{
  success: boolean;
  creditCost: number;
  deduction?: CreditDeductionResult;
  error?: string;
}> {
  // Import model pricing dynamically to avoid circular deps
  const { getModelCreditCost, resolveModelId } = await import('./model-pricing');
  
  // Resolve friendly names to full model IDs
  const resolvedModelId = resolveModelId(modelId);
  
  // Get model credit cost from unified pricing
  const perImageCost = await getModelCreditCost(resolvedModelId);
  const totalCost = perImageCost * imageCount;
  const byok = isByokSource(context?.keySource);
  
  
  // Deduct credits with full metadata
  const deduction = await deductCredits(
    userId,
    totalCost,
    'image_generation',
    {
      modelId: resolvedModelId,
      friendlyModelId: modelId,
      imageCount,
      perImageCost,
      ...context,
    }
  );
  
  if (!deduction.success) {
    return {
      success: false,
      creditCost: totalCost,
      deduction,
      error: deduction.reason
    };
  }
  
  return {
    success: true,
    creditCost: byok ? 0 : totalCost,
    deduction
  };
}

/**
 * Unified generation charge - handles all generation types
 * This is the PREFERRED method for all credit consumption
 */
export async function chargeForGeneration(
  userId: string,
  params: {
    modelId: string;
    type: 'image' | 'text' | 'video' | 'edit';
    count?: number;
    inputTokens?: number;
    outputTokens?: number;
    context?: Record<string, unknown>;
    /** 'byok' → charge 0 and never block; 'platform'/undefined → charge as normal */
    keySource?: KeySource;
  }
): Promise<{
  success: boolean;
  creditCost: number;
  previousCredits: number;
  newCredits: number;
  error?: string;
  keySource?: KeySource;
}> {
  const { modelId, type, count = 1, inputTokens, outputTokens, context, keySource } = params;
  const byok = isByokSource(keySource);
  
  // For text generation with token counts, use token-based pricing
  if (type === 'text' && inputTokens !== undefined && outputTokens !== undefined) {
    const result = await chargeForTextGeneration(userId, inputTokens, outputTokens, context?.prompt as string, keySource);
    return {
      keySource,
      success: result.success,
      creditCost: byok ? 0 : result.cost.creditCost,
      previousCredits: result.deduction?.previousCredits ?? 0,
      newCredits: result.deduction?.newCredits ?? 0,
      error: result.error,
    };
  }
  
  // For image/video/edit, use model-based pricing
  const result = await chargeForImageGeneration(userId, modelId, count, {
    action: type,
    ...(context as { prompt?: string; style?: string }),
    ...(keySource ? { keySource } : {}),
  });
  
  return {
    keySource,
    success: result.success,
    creditCost: result.creditCost,
    previousCredits: result.deduction?.previousCredits ?? 0,
    newCredits: result.deduction?.newCredits ?? 0,
    error: result.error,
  };
}

/**
 * Pre-flight credit check with model pricing
 * Use before expensive operations to fail fast
 */
export async function preflightCreditCheck(
  userId: string,
  modelId: string,
  count: number = 1,
  keySource?: KeySource
): Promise<{
  allowed: boolean;
  currentCredits: number;
  requiredCredits: number;
  shortfall: number;
  modelName?: string;
}> {
  // Pure BYOK: never gate on a balance.
  void userId; void modelId; void count; void keySource;
  return { allowed: true, currentCredits: 0, requiredCredits: 0, shortfall: 0 };
}

/**
 * Get user's current credit balance
 */
export async function getUserCredits(userId: string): Promise<number> {
  // Pure BYOK: there is no balance.
  void userId;
  return 0;
}

/**
 * Add credits to user account (for purchases, bonuses, etc.)
 */
export async function addCredits(
  userId: string,
  amount: number,
  reason: string,
  metadata?: Record<string, unknown>
): Promise<CreditDeductionResult> {
  // Pure BYOK: credits are never granted. Kept so old call sites compile.
  void userId; void amount; void reason; void metadata;
  return { success: true, previousCredits: 0, creditsDeducted: 0, newCredits: 0 };
}

// ==================== Admin Functions ====================

/**
 * Set profit multiplier for text generation
 */
export async function setProfitMultiplier(multiplier: number): Promise<void> {
  await prisma.config.upsert({
    where: { key: 'TEXT_GEN_PROFIT_MULTIPLIER' },
    update: { value: String(multiplier) },
    create: { key: 'TEXT_GEN_PROFIT_MULTIPLIER', value: String(multiplier) }
  });
}

/**
 * Get pricing summary for admin display
 */
export async function getPricingSummary(): Promise<{
  creditValueUsd: number;
  profitMultiplier: number;
  geminiInputCostPer1M: number;
  geminiOutputCostPer1M: number;
  estimatedCostPer1000Tokens: {
    apiCostUsd: number;
    creditCost: number;
    profitMargin: number;
  };
}> {
  const [creditValueUsd, profitMultiplier] = await Promise.all([
    getCreditValueUsd(),
    getProfitMultiplier()
  ]);
  
  // Estimate for typical 1000 token conversation (500 in, 500 out)
  const apiCostUsd = (500 / 1_000_000 * GEMINI_FLASH_INPUT_COST_PER_1M) +
                     (500 / 1_000_000 * GEMINI_FLASH_OUTPUT_COST_PER_1M);
  const profitableCostUsd = apiCostUsd * profitMultiplier;
  let creditCost = profitableCostUsd / creditValueUsd;
  creditCost = Math.max(creditCost, MIN_TEXT_CREDIT_CHARGE);
  
  return {
    creditValueUsd,
    profitMultiplier,
    geminiInputCostPer1M: GEMINI_FLASH_INPUT_COST_PER_1M,
    geminiOutputCostPer1M: GEMINI_FLASH_OUTPUT_COST_PER_1M,
    estimatedCostPer1000Tokens: {
      apiCostUsd,
      creditCost: Math.round(creditCost * 100) / 100,
      profitMargin: profitMultiplier
    }
  };
}

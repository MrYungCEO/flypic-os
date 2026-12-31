/**
 * Design Agent Admin Utilities
 * Config checking, rate limiting, and usage logging
 */

import { prisma } from '@/lib/db';

export interface DesignAgentConfig {
  id: string;
  enabled: boolean;
  defaultModel: string;
  defaultImageModel: string;
  maxTokens: number;
  rateLimit: number;
  defaultPersonality: string;
  systemPromptOverride: string | null;
  enabledFeatures: {
    imageGen: boolean;
    imageEdit: boolean;
    brandIntegration: boolean;
  };
  enabledModels: string[];
}

// Cache config for 60 seconds to reduce DB hits
let cachedConfig: DesignAgentConfig | null = null;
let cacheTime: number = 0;
const CACHE_TTL = 60 * 1000; // 60 seconds

/**
 * Get the current Design Agent configuration
 */
export async function getDesignAgentConfig(): Promise<DesignAgentConfig> {
  const now = Date.now();
  
  if (cachedConfig && (now - cacheTime) < CACHE_TTL) {
    return cachedConfig;
  }

  let config = await prisma.designAgentConfig.findUnique({
    where: { id: 'global' },
  });

  if (!config) {
    // Create default config
    config = await prisma.designAgentConfig.create({
      data: {
        id: 'global',
        enabled: true,
        defaultModel: 'gemini-2.0-flash',
        defaultImageModel: 'flux-dev',
        maxTokens: 4096,
        rateLimit: 50,
        defaultPersonality: 'friendly-helper',
        enabledFeatures: {
          imageGen: true,
          imageEdit: true,
          brandIntegration: true,
        },
        enabledModels: ['flux-dev', 'flux-schnell', 'gemini-2.0-flash'],
      },
    });
  }

  cachedConfig = {
    ...config,
    enabledFeatures: config.enabledFeatures as DesignAgentConfig['enabledFeatures'],
  } as DesignAgentConfig;
  cacheTime = now;

  return cachedConfig;
}

/**
 * Check if a user is blocked from using the Design Agent
 */
export async function isUserBlocked(userId: string): Promise<boolean> {
  const block = await prisma.designAgentUserBlock.findUnique({
    where: { userId },
  });
  return !!block;
}

/**
 * Check if user has exceeded rate limit
 * Returns { allowed: boolean, remaining: number, resetAt: Date }
 */
export async function checkRateLimit(userId: string): Promise<{
  allowed: boolean;
  remaining: number;
  resetAt: Date;
}> {
  const config = await getDesignAgentConfig();
  const windowStart = new Date();
  windowStart.setHours(windowStart.getHours() - 1);

  const requestCount = await prisma.designAgentUsageLog.count({
    where: {
      userId,
      createdAt: { gte: windowStart },
      action: { notIn: ['admin_block', 'admin_unblock', 'admin_credit_adjustment'] },
    },
  });

  const remaining = Math.max(0, config.rateLimit - requestCount);
  const resetAt = new Date(windowStart.getTime() + 60 * 60 * 1000);

  return {
    allowed: requestCount < config.rateLimit,
    remaining,
    resetAt,
  };
}

/**
 * Log usage to the DesignAgentUsageLog table
 */
export async function logDesignAgentUsage(data: {
  userId: string;
  chatId?: string;
  action: string;
  model?: string;
  tokensIn?: number;
  tokensOut?: number;
  creditsUsed?: number;
  success?: boolean;
  errorMessage?: string;
  metadata?: any;
  duration?: number;
}): Promise<void> {
  try {
    await prisma.designAgentUsageLog.create({
      data: {
        userId: data.userId,
        chatId: data.chatId,
        action: data.action,
        model: data.model,
        tokensIn: data.tokensIn || 0,
        tokensOut: data.tokensOut || 0,
        creditsUsed: data.creditsUsed || 0,
        success: data.success ?? true,
        errorMessage: data.errorMessage,
        metadata: data.metadata,
        duration: data.duration,
      },
    });
  } catch (error) {
    console.error('Failed to log design agent usage:', error);
    // Don't throw - logging failures shouldn't break the main flow
  }
}

/**
 * Get rate limit info for display
 */
export async function getRateLimitInfo(userId: string): Promise<{
  used: number;
  limit: number;
  remaining: number;
  resetAt: Date;
}> {
  const config = await getDesignAgentConfig();
  const { remaining, resetAt } = await checkRateLimit(userId);
  
  return {
    used: config.rateLimit - remaining,
    limit: config.rateLimit,
    remaining,
    resetAt,
  };
}

/**
 * Invalidate the config cache (call after admin updates config)
 */
export function invalidateConfigCache(): void {
  cachedConfig = null;
  cacheTime = 0;
}

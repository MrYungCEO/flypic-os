/**
 * Design Agent Model Registry
 * 
 * Centralized model reference system with:
 * - Database-driven model config
 * - Friendly aliases for agent use
 * - Cost, speed, quality metadata
 * - Capability flags
 * - Auto-recommendations based on task
 */

import { prisma } from '@/lib/db';

// ==================== Types ====================

export interface ModelInfo {
  id: string;                    // Friendly ID (e.g., 'flux-dev')
  modelId: string;               // Full provider ID (e.g., 'black-forest-labs/flux-1-dev')
  name: string;                  // Display name
  description: string;
  provider: string;              // openrouter, replicate, google, etc.
  type: 'image' | 'video' | 'text';
  
  // Pricing
  creditCost: number;
  apiCostPerImage?: number;
  
  // Performance
  tier: 'free' | 'fast' | 'balanced' | 'quality' | 'premium';
  speedRating: 1 | 2 | 3 | 4 | 5;  // 1=slow, 5=fastest
  qualityRating: 1 | 2 | 3 | 4 | 5; // 1=basic, 5=best
  
  // Capabilities
  capabilities: {
    textRendering: boolean;      // Good at text in images
    photoRealism: boolean;       // Photorealistic output
    artistic: boolean;           // Good for artistic styles
    logos: boolean;              // Good for logo design
    editing: boolean;            // Supports img2img/editing
    controlNet: boolean;         // Supports ControlNet
  };
  
  // Usage hints
  bestFor: string[];             // ['social posts', 'quick iterations']
  avoid: string[];               // ['detailed text', 'logos']
  
  isActive: boolean;
  isDefault: boolean;
}

export interface ModelRecommendation {
  model: ModelInfo;
  score: number;
  reason: string;
}

// ==================== Default Model Definitions ====================

/**
 * Built-in model definitions (used if DB is empty or as fallback)
 */
const BUILTIN_MODELS: Omit<ModelInfo, 'isActive' | 'isDefault'>[] = [
  {
    id: 'nanobanana',
    modelId: 'google/gemini-3-pro-image-preview',
    name: 'Nano Banana Pro',
    description: 'Gemini 3 Pro image generation. High quality, great for all tasks.',
    provider: 'google',
    type: 'image',
    creditCost: 2,
    tier: 'fast',
    speedRating: 4,
    qualityRating: 4,
    capabilities: {
      textRendering: true,
      photoRealism: true,
      artistic: true,
      logos: true,
      editing: true,
      controlNet: false,
    },
    bestFor: ['quick drafts', 'brainstorming', 'iterations', 'editing', 'logos'],
    avoid: [],
  },
  {
    id: 'gemini',
    modelId: 'google/gemini-3-pro-image-preview',
    name: 'Gemini 3 Pro',
    description: 'Alias for Nano Banana Pro. High quality image generation.',
    provider: 'google',
    type: 'image',
    creditCost: 2,
    tier: 'fast',
    speedRating: 4,
    qualityRating: 4,
    capabilities: {
      textRendering: true,
      photoRealism: true,
      artistic: true,
      logos: true,
      editing: true,
      controlNet: false,
    },
    bestFor: ['quick drafts', 'brainstorming', 'general purpose'],
    avoid: [],
  },
  {
    id: 'gemini-flash',
    modelId: 'google/gemini-3.1-flash-image-preview',
    name: 'Gemini Flash',
    description: 'Fastest Gemini model. Good for quick iterations.',
    provider: 'google',
    type: 'image',
    creditCost: 1,
    tier: 'free',
    speedRating: 5,
    qualityRating: 3,
    capabilities: {
      textRendering: true,
      photoRealism: true,
      artistic: true,
      logos: false,
      editing: true,
      controlNet: false,
    },
    bestFor: ['quick drafts', 'brainstorming', 'low-budget projects'],
    avoid: ['detailed logos', 'final deliverables'],
  },
  {
    id: 'gemini-2.5',
    modelId: 'google/gemini-2.5-flash-image',
    name: 'Gemini 2.5 Flash',
    description: 'Previous gen Gemini. Still capable for most tasks.',
    provider: 'google',
    type: 'image',
    creditCost: 2,
    tier: 'fast',
    speedRating: 4,
    qualityRating: 3,
    capabilities: {
      textRendering: true,
      photoRealism: true,
      artistic: true,
      logos: true,
      editing: false,
      controlNet: false,
    },
    bestFor: ['social media', 'quick iterations', 'general purpose'],
    avoid: ['extremely detailed work'],
  },
  {
    id: 'gpt-image-mini',
    modelId: 'openai/gpt-5-image-mini',
    name: 'GPT Image Mini',
    description: 'Fast GPT image generation. Good quality at lower cost.',
    provider: 'openai',
    type: 'image',
    creditCost: 3,
    tier: 'balanced',
    speedRating: 3,
    qualityRating: 4,
    capabilities: {
      textRendering: true,
      photoRealism: true,
      artistic: true,
      logos: true,
      editing: true,
      controlNet: false,
    },
    bestFor: ['most tasks', 'social media', 'marketing materials'],
    avoid: [],
  },
  {
    id: 'gpt-image',
    modelId: 'openai/gpt-5-image',
    name: 'GPT Image',
    description: 'Highest quality GPT image generation. Premium results.',
    provider: 'openai',
    type: 'image',
    creditCost: 10,
    tier: 'premium',
    speedRating: 2,
    qualityRating: 5,
    capabilities: {
      textRendering: true,
      photoRealism: true,
      artistic: true,
      logos: true,
      editing: true,
      controlNet: false,
    },
    bestFor: ['final deliverables', 'hero images', 'print materials', 'high-stakes projects'],
    avoid: ['quick iterations'],
  },
  {
    id: 'higgsfield',
    modelId: 'higgsfield/soul',
    name: 'Higgsfield Soul',
    description: 'Higgsfield Soul. Photoreal, fashion-grade imagery at 2K/4K (text-to-image). Runs on your own Higgsfield key.',
    provider: 'higgsfield',
    type: 'image',
    creditCost: 4,
    tier: 'premium',
    speedRating: 3,
    qualityRating: 5,
    capabilities: {
      textRendering: false,
      photoRealism: true,
      artistic: true,
      logos: false,
      editing: false,
      controlNet: false,
    },
    bestFor: ['fashion and lifestyle shots', 'photoreal portraits', 'UGC-style ad imagery'],
    avoid: ['text-heavy designs', 'logos'],
  },
  {
    id: 'gemma4',
    modelId: 'google/gemma-4-31b-it',
    name: 'Gemma 4',
    description: 'Gemma 4 31B via OpenRouter. Free, 128k context. Text generation and image understanding.',
    provider: 'openrouter',
    type: 'text',
    creditCost: 0,
    tier: 'free',
    speedRating: 3,
    qualityRating: 3,
    capabilities: {
      textRendering: false,
      photoRealism: false,
      artistic: false,
      logos: false,
      editing: false,
      controlNet: false,
    },
    bestFor: ['prompt enhancement', 'design suggestions', 'image analysis', 'text generation'],
    avoid: ['image generation', 'final deliverables'],
  },
];

// ==================== Registry Class ====================

class ModelRegistry {
  private models: Map<string, ModelInfo> = new Map();
  private lastRefresh: number = 0;
  private readonly CACHE_TTL = 5 * 60 * 1000; // 5 minutes

  /**
   * Refresh models from database
   */
  async refresh(): Promise<void> {
    try {
      const dbModels = await prisma.aiModel.findMany({
        where: { type: 'image' },
        orderBy: { creditCost: 'asc' },
      });

      this.models.clear();

      // First, load built-in models
      for (const model of BUILTIN_MODELS) {
        this.models.set(model.id, {
          ...model,
          isActive: true,
          isDefault: model.id === 'flux-dev',
        });
      }

      // Override/merge with database models
      for (const dbModel of dbModels) {
        const friendlyId = this.extractFriendlyId(dbModel.modelId);
        const existing = this.models.get(friendlyId);

        if (existing) {
          // Merge DB values into existing model
          this.models.set(friendlyId, {
            ...existing,
            creditCost: dbModel.creditCost ?? existing.creditCost,
            apiCostPerImage: dbModel.apiCostPerImage ?? existing.apiCostPerImage,
            isActive: dbModel.isActive,
            isDefault: dbModel.isDefault,
            name: dbModel.name || existing.name,
            description: dbModel.description || existing.description,
          });
        } else {
          // New model from DB - create minimal entry
          this.models.set(friendlyId, {
            id: friendlyId,
            modelId: dbModel.modelId,
            name: dbModel.name,
            description: dbModel.description || '',
            provider: dbModel.provider || 'unknown',
            type: 'image',
            creditCost: dbModel.creditCost ?? 5,
            apiCostPerImage: dbModel.apiCostPerImage ?? undefined,
            tier: this.inferTier(dbModel.creditCost ?? 5),
            speedRating: 3,
            qualityRating: 3,
            capabilities: {
              textRendering: false,
              photoRealism: true,
              artistic: true,
              logos: false,
              editing: false,
              controlNet: false,
            },
            bestFor: [],
            avoid: [],
            isActive: dbModel.isActive,
            isDefault: dbModel.isDefault,
          });
        }
      }

      this.lastRefresh = Date.now();
    } catch (error) {
      console.error('[ModelRegistry] Failed to refresh:', error);
      // Keep using cached/builtin data
    }
  }

  /**
   * Extract friendly ID from full model ID
   */
  private extractFriendlyId(modelId: string): string {
    // Map known full IDs to friendly names
    const mappings: Record<string, string> = {
      'google/gemini-3-pro-image-preview': 'nanobanana',
      'google/gemini-3.1-flash-image-preview': 'gemini-flash',
      'black-forest-labs/flux-1-schnell': 'flux-schnell',
      'black-forest-labs/flux-1-dev': 'flux-dev',
      'black-forest-labs/flux-1-pro': 'flux-pro',
      'stabilityai/stable-diffusion-xl-base-1.0': 'sdxl',
      'ideogram/ideogram-v2': 'ideogram',
      'recraft/recraft-v3': 'recraft',
      'google/gemma-4-31b-it': 'gemma4',
    };

    if (mappings[modelId]) return mappings[modelId];

    // Fallback: extract last part
    const parts = modelId.split('/');
    return parts[parts.length - 1].replace(/[^a-z0-9-]/gi, '-').toLowerCase();
  }

  /**
   * Infer tier from credit cost
   */
  private inferTier(cost: number): ModelInfo['tier'] {
    if (cost <= 1) return 'free';
    if (cost <= 3) return 'fast';
    if (cost <= 7) return 'balanced';
    if (cost <= 12) return 'quality';
    return 'premium';
  }

  /**
   * Ensure cache is fresh
   */
  private async ensureFresh(): Promise<void> {
    if (Date.now() - this.lastRefresh > this.CACHE_TTL) {
      await this.refresh();
    }
  }

  /**
   * Get model by friendly ID
   */
  async getModel(id: string): Promise<ModelInfo | null> {
    await this.ensureFresh();
    return this.models.get(id) || null;
  }

  /**
   * Get full model ID from friendly ID
   */
  async resolveModelId(friendlyId: string): Promise<string> {
    const model = await this.getModel(friendlyId);
    return model?.modelId || friendlyId;
  }

  /**
   * Get all active models
   */
  async getAllModels(): Promise<ModelInfo[]> {
    await this.ensureFresh();
    return Array.from(this.models.values()).filter(m => m.isActive);
  }

  /**
   * Get models by tier
   */
  async getModelsByTier(tier: ModelInfo['tier']): Promise<ModelInfo[]> {
    const all = await this.getAllModels();
    return all.filter(m => m.tier === tier);
  }

  /**
   * Get default model
   */
  async getDefaultModel(): Promise<ModelInfo | null> {
    const all = await this.getAllModels();
    return all.find(m => m.isDefault) || all.find(m => m.id === 'flux-dev') || all[0] || null;
  }

  /**
   * Recommend model for a specific task
   */
  async recommendModel(task: {
    type?: string;
    needsText?: boolean;
    needsPhotoRealism?: boolean;
    budget?: 'low' | 'medium' | 'high';
    speed?: 'fast' | 'normal' | 'quality';
  }): Promise<ModelRecommendation[]> {
    const all = await this.getAllModels();
    const scored: ModelRecommendation[] = [];

    for (const model of all) {
      let score = 50; // Base score
      const reasons: string[] = [];

      // Budget scoring
      if (task.budget === 'low' && model.creditCost <= 3) {
        score += 20;
        reasons.push('lightweight and fast');
      } else if (task.budget === 'high' && model.tier === 'premium') {
        score += 15;
        reasons.push('premium quality');
      } else if (task.budget === 'medium' && model.tier === 'balanced') {
        score += 10;
        reasons.push('good value');
      }

      // Speed scoring
      if (task.speed === 'fast' && model.speedRating >= 4) {
        score += 20;
        reasons.push('fast generation');
      } else if (task.speed === 'quality' && model.qualityRating >= 4) {
        score += 15;
        reasons.push('high quality');
      }

      // Capability scoring
      if (task.needsText && model.capabilities.textRendering) {
        score += 25;
        reasons.push('good text rendering');
      } else if (task.needsText && !model.capabilities.textRendering) {
        score -= 30;
      }

      if (task.needsPhotoRealism && model.capabilities.photoRealism) {
        score += 15;
        reasons.push('photorealistic');
      }

      // Type-specific scoring
      if (task.type) {
        const typeMatches = model.bestFor.some(b => 
          b.toLowerCase().includes(task.type!.toLowerCase())
        );
        if (typeMatches) {
          score += 20;
          reasons.push(`great for ${task.type}`);
        }

        const typeAvoid = model.avoid.some(a =>
          a.toLowerCase().includes(task.type!.toLowerCase())
        );
        if (typeAvoid) {
          score -= 20;
        }
      }

      scored.push({
        model,
        score: Math.max(0, Math.min(100, score)),
        reason: reasons.join(', ') || 'general purpose',
      });
    }

    // Sort by score descending
    return scored.sort((a, b) => b.score - a.score);
  }

  /**
   * Get formatted model list for agent context
   */
  async getAgentModelContext(): Promise<string> {
    const models = await this.getAllModels();
    
    let context = '## Available Image Models\n\n';
    
    // Group by tier
    const tiers = ['free', 'fast', 'balanced', 'quality', 'premium'] as const;
    
    for (const tier of tiers) {
      const tierModels = models.filter(m => m.tier === tier);
      if (tierModels.length === 0) continue;

      const tierEmoji = {
        free: '🆓',
        fast: '⚡',
        balanced: '⚖️',
        quality: '✨',
        premium: '👑',
      }[tier];

      // Tier names are internal quality bands, not prices (usage is unlimited on the user's own AI keys).
      const tierLabel = tier === 'free' ? 'Light' : tier.charAt(0).toUpperCase() + tier.slice(1);
      context += `### ${tierEmoji} ${tierLabel} Tier\n`;
      
      for (const model of tierModels) {
        context += `- **${model.id}**: ${model.description}\n`;
        if (model.bestFor.length > 0) {
          context += `  - Best for: ${model.bestFor.join(', ')}\n`;
        }
        if (model.capabilities.textRendering) {
          context += `  - ✅ Good text rendering\n`;
        }
      }
      context += '\n';
    }

    return context;
  }

  /**
   * Get model cost
   */
  async getModelCost(friendlyId: string): Promise<number> {
    const model = await this.getModel(friendlyId);
    return model?.creditCost ?? 5;
  }
}

// ==================== Singleton Export ====================

export const modelRegistry = new ModelRegistry();

// ==================== Convenience Functions ====================

export async function getModel(id: string) {
  return modelRegistry.getModel(id);
}

export async function resolveModelId(friendlyId: string) {
  return modelRegistry.resolveModelId(friendlyId);
}

export async function getAllImageModels() {
  return modelRegistry.getAllModels();
}

export async function recommendModelForTask(task: Parameters<typeof modelRegistry.recommendModel>[0]) {
  return modelRegistry.recommendModel(task);
}

export async function getAgentModelContext() {
  return modelRegistry.getAgentModelContext();
}

export async function getModelCost(id: string) {
  return modelRegistry.getModelCost(id);
}

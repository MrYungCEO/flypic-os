import { prisma } from '@/lib/db';

// In-memory cache with TTL
interface CostCache {
  nodeCosts: Map<string, number>;
  modelCosts: Map<string, number | null>;
  lastFetch: number;
}

const CACHE_TTL = 5 * 60 * 1000; // 5 minutes
let cache: CostCache = {
  nodeCosts: new Map(),
  modelCosts: new Map(),
  lastFetch: 0
};

// Default fallback costs (matching current hardcoded values)
const DEFAULT_NODE_COSTS: Record<string, number> = {
  'ai-text': 1,
  'ai-image': 1,
  'ai-video': 5,
  'motion-control': 10,
  'telegram': 0,
  'face-swap': 2,
  'text-input': 0,
  'list-picker': 0,
  'image-set': 0,
};

/**
 * Refresh the in-memory cache from database if TTL expired
 */
async function refreshCache() {
  const now = Date.now();
  if (now - cache.lastFetch < CACHE_TTL) return;

  try {
    // Check if nodeTypeCost model exists (after migration)
    const p = prisma as any;
    if (p.nodeTypeCost) {
      // Fetch all node type costs
      const nodeCosts = await p.nodeTypeCost.findMany({
        where: { isActive: true }
      });

      cache.nodeCosts.clear();
      nodeCosts.forEach((nc: any) => {
        cache.nodeCosts.set(nc.nodeType, nc.creditCost);
      });
    } else {
      console.warn('[CreditCostService] NodeTypeCost table not found. Using defaults. Please restart dev server after migrations.');
    }

    // Fetch all model costs
    const models = await prisma.aiModel.findMany({
      where: { isActive: true },
      select: { modelId: true, creditCost: true, type: true }
    });

    cache.modelCosts.clear();
    models.forEach(m => {
      cache.modelCosts.set(m.modelId, m.creditCost);
    });

    cache.lastFetch = now;
    console.log('[CreditCostService] Cache refreshed successfully');
  } catch (error) {
    console.error('[CreditCostService] Failed to refresh cache:', error);
    // Don't throw - use fallback defaults if cache refresh fails
  }
}

/**
 * Get credit cost for a node type
 * Priority: Database cache → Default fallback → 0
 */
export async function getNodeTypeCost(nodeType: string): Promise<number> {
  await refreshCache();

  // Try cache first
  if (cache.nodeCosts.has(nodeType)) {
    return cache.nodeCosts.get(nodeType)!;
  }

  // Fallback to default
  const defaultCost = DEFAULT_NODE_COSTS[nodeType];
  if (defaultCost !== undefined) {
    return defaultCost;
  }

  // Unknown node type defaults to 0
  return 0;
}

/**
 * Get credit cost for a specific model
 * Priority: Model-specific cost → Node type default → 0
 */
export async function getModelCost(modelId: string, modelType: 'text' | 'image' | 'video'): Promise<number> {
  await refreshCache();

  // Try model-specific cost first
  if (cache.modelCosts.has(modelId)) {
    const cost = cache.modelCosts.get(modelId);
    if (cost !== null && cost !== undefined) {
      return cost;
    }
  }

  // Fallback to node type default
  const nodeType = modelType === 'video' ? 'ai-video' : modelType === 'image' ? 'ai-image' : 'ai-text';
  return getNodeTypeCost(nodeType);
}

/**
 * Calculate total credit cost for AI generation
 * @param modelId - The AI model identifier
 * @param isImageGeneration - Whether this is image generation (vs text)
 * @param imageCount - Number of images to generate (for image generation only)
 */
export async function getAIGenerationCost(
  modelId: string,
  isImageGeneration: boolean,
  imageCount: number = 1
): Promise<number> {
  const modelType = isImageGeneration ? 'image' : 'text';
  const costPerUnit = await getModelCost(modelId, modelType);

  // For images, multiply by count
  if (isImageGeneration) {
    return costPerUnit * imageCount;
  }

  return costPerUnit;
}

/**
 * Invalidate the cache (call after admin updates)
 * Forces next cost lookup to refresh from database
 */
export function invalidateCostCache() {
  cache.lastFetch = 0;
  console.log('[CreditCostService] Cache invalidated');
}

/**
 * Get all costs for admin display
 */
export async function getAllCosts() {
  const p = prisma as any;

  const nodeCostsPromise = p.nodeTypeCost
    ? p.nodeTypeCost.findMany({ orderBy: { nodeType: 'asc' } })
    : Promise.resolve([]);

  const modelsPromise = prisma.aiModel.findMany({
    where: { isActive: true },
    select: {
      id: true,
      modelId: true,
      name: true,
      type: true,
      creditCost: true,
      isDefault: true
    },
    orderBy: [
      { type: 'asc' },
      { isDefault: 'desc' },
      { name: 'asc' }
    ]
  });

  const [nodeCosts, models] = await Promise.all([nodeCostsPromise, modelsPromise]);

  return { nodeCosts, models };
}

/**
 * Get current cache stats (for debugging)
 */
export function getCacheStats() {
  return {
    nodeCostsCached: cache.nodeCosts.size,
    modelCostsCached: cache.modelCosts.size,
    lastFetchTimestamp: cache.lastFetch,
    cacheAge: Date.now() - cache.lastFetch,
    ttl: CACHE_TTL
  };
}

import { prisma } from './db'
import { resolveProviderKey, type ResolvedKey } from './byok/resolve'

/**
 * Resolve the OpenRouter key for a user: their own BYOK key if present,
 * otherwise the platform key (env, then admin Config).
 */
export async function resolveOpenRouterKey(userId?: string | null): Promise<ResolvedKey> {
    return resolveProviderKey(userId, 'openrouter')
}

export interface OpenRouterModel {
    id: string
    name: string
    description?: string
    context_length?: number
    architecture?: {
        modality: string
        input_modalities?: string[]
        output_modalities?: string[]
    }
    pricing?: {
        prompt: string
        completion: string
        image?: string
    }
}

export interface OpenRouterModelsResponse {
    data: OpenRouterModel[]
}

/**
 * Fetch available models from OpenRouter API
 */
export async function fetchOpenRouterModels(apiKey: string): Promise<OpenRouterModel[]> {
    const response = await fetch('https://openrouter.ai/api/v1/models', {
        headers: {
            'Authorization': `Bearer ${apiKey}`,
        },
    })

    if (!response.ok) {
        throw new Error(`Failed to fetch models: ${response.status}`)
    }

    const data: OpenRouterModelsResponse = await response.json()
    return data.data
}

/**
 * Filter models by output modality
 */
export function filterModelsByType(models: OpenRouterModel[], type: 'image' | 'text'): OpenRouterModel[] {
    return models.filter((model) => {
        const outputModalities = model.architecture?.output_modalities || []
        if (type === 'image') {
            return outputModalities.includes('image')
        }
        return outputModalities.includes('text') && !outputModalities.includes('image')
    })
}

/**
 * Get default model for a given type from database
 */
export async function getDefaultModel(type: 'image' | 'text'): Promise<string | null> {
    const p = prisma as any;
    const delegate = p.aiModel || p.AiModel || p.aIModel;
    if (!delegate) return null;

    const model = await delegate.findFirst({
        where: {
            type,
            isDefault: true,
            isActive: true,
        },
    })
    return model?.modelId || null
}

/**
 * Get all active models of a given type
 */
export async function getActiveModels(type: 'image' | 'text' | 'video') {
    const p = prisma as any;
    const delegate = p.aiModel || p.AiModel || p.aIModel;
    if (!delegate) return [];

    return delegate.findMany({
        where: {
            type,
            isActive: true,
        },
        orderBy: {
            isDefault: 'desc',
        },
    })
}

/**
 * useImageModels Hook — Fetch Image Models
 * 
 * Fetches the image models available to storyboard pickers. Models run on
 * the user's own provider key (pure BYOK) — there is no credit pricing.
 */

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useProviderReadiness } from '@/hooks/useProviderReadiness';

export interface ImageModel {
  id: string;
  modelId: string;
  name: string;
  description: string | null;
  provider: string;
  type?: string;
  /** Still returned by the API; unused — credits are retired (pure BYOK). */
  creditCost: number | null;
  isDefault: boolean;
}

export function useImageModels() {
  const [fetched, setModels] = useState<ImageModel[]>([]);
  const { sortByReadiness } = useProviderReadiness();
  // Configured providers first; default-then-name order kept within each group.
  const models = useMemo(() => sortByReadiness(fetched, 'image'), [fetched, sortByReadiness]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Fetch image models
  const fetchModels = useCallback(async () => {
    try {
      setIsLoading(true);
      const res = await fetch('/api/models?type=image');
      const data = await res.json();
      
      if (data.models) {
        // Default model first, then by name
        const sorted = [...data.models].sort((a: ImageModel, b: ImageModel) => {
          if (a.isDefault && !b.isDefault) return -1;
          if (!a.isDefault && b.isDefault) return 1;
          return (a.name || '').localeCompare(b.name || '');
        });
        setModels(sorted);
      } else if (data.error) {
        setError(data.error);
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Initial fetch
  useEffect(() => {
    fetchModels();
  }, [fetchModels]);

  // Get model by ID
  const getModel = useCallback((modelId: string) => {
    return models.find(m => m.modelId === modelId || m.id === modelId);
  }, [models]);

  // Get default model
  const getDefaultModel = useCallback(() => {
    return models.find(m => m.isDefault) || models[0];
  }, [models]);

  // Format model name for display (shorten if needed)
  const formatModelName = useCallback((model: ImageModel) => {
    // If name is the same as modelId, extract just the model name part
    if (model.name === model.modelId) {
      const parts = model.modelId.split('/');
      return parts[parts.length - 1];
    }
    // Truncate long names
    return model.name.length > 40 ? model.name.slice(0, 37) + '...' : model.name;
  }, []);

  return {
    models,
    isLoading,
    error,
    getModel,
    getDefaultModel,
    formatModelName,
    refresh: fetchModels,
  };
}

export default useImageModels;

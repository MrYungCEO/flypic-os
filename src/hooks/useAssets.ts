'use client';

import { useState, useCallback, useEffect, useMemo } from 'react';
import type {
  Asset,
  AssetImage,
  AssetType,
  AssetCategory,
  CreateAssetInput,
  UpdateAssetInput,
  AddAssetImageInput,
} from '@/types/assets';

// ═══════════════════════════════════════════════════════════════
// TYPES
// ═══════════════════════════════════════════════════════════════

interface UseAssetsState {
  assets: Asset[];
  selectedAsset: Asset | null;
  category: AssetCategory;
  searchQuery: string;
  isLoading: boolean;
  isCreating: boolean;
  isUpdating: boolean;
  isDeleting: boolean;
  isUploadingImage: boolean;
  error: string | null;
}

interface UseAssetsReturn extends UseAssetsState {
  // Filtered views
  filteredAssets: Asset[];
  characters: Asset[];
  locations: Asset[];
  props: Asset[];
  pinnedAssets: Asset[];
  
  // CRUD Operations
  fetchAssets: () => Promise<void>;
  createAsset: (input: CreateAssetInput) => Promise<Asset | null>;
  updateAsset: (input: UpdateAssetInput) => Promise<Asset | null>;
  deleteAsset: (id: string) => Promise<boolean>;
  togglePin: (id: string) => Promise<boolean>;
  
  // Image Operations
  addImage: (input: AddAssetImageInput) => Promise<AssetImage | null>;
  deleteImage: (assetId: string, imageId: string) => Promise<boolean>;
  setPrimaryImage: (assetId: string, imageId: string) => Promise<boolean>;
  
  // Selection & Filtering
  selectAsset: (asset: Asset | null) => void;
  setCategory: (category: AssetCategory) => void;
  setSearchQuery: (query: string) => void;
  getAssetById: (id: string) => Asset | undefined;
  
  // Filtering helpers
  filterByTag: (tag: string) => Asset[];
  filterByType: (type: AssetType) => Asset[];
  
  // Utilities
  clearError: () => void;
  refresh: () => Promise<void>;
}

// ═══════════════════════════════════════════════════════════════
// API FUNCTIONS
// ═══════════════════════════════════════════════════════════════

const API_BASE = '/api/assets';

async function apiRequest<T>(
  endpoint: string,
  options?: RequestInit
): Promise<{ success: boolean; data?: T; error?: string }> {
  try {
    const res = await fetch(`${API_BASE}${endpoint}`, {
      headers: {
        'Content-Type': 'application/json',
        ...options?.headers,
      },
      ...options,
    });
    
    const json = await res.json();
    
    if (!res.ok) {
      return { success: false, error: json.error || `HTTP ${res.status}` };
    }
    
    return { success: true, data: json };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}

// ═══════════════════════════════════════════════════════════════
// HOOK
// ═══════════════════════════════════════════════════════════════

export function useAssets(): UseAssetsReturn {
  const [state, setState] = useState<UseAssetsState>({
    assets: [],
    selectedAsset: null,
    category: 'all',
    searchQuery: '',
    isLoading: false,
    isCreating: false,
    isUpdating: false,
    isDeleting: false,
    isUploadingImage: false,
    error: null,
  });

  // ─── Computed / Filtered Views ───
  const characters = useMemo(
    () => state.assets.filter(a => a.type === 'character'),
    [state.assets]
  );

  const locations = useMemo(
    () => state.assets.filter(a => a.type === 'location'),
    [state.assets]
  );

  const props = useMemo(
    () => state.assets.filter(a => a.type === 'prop'),
    [state.assets]
  );

  const pinnedAssets = useMemo(
    () => state.assets.filter(a => a.isPinned),
    [state.assets]
  );

  const filteredAssets = useMemo(() => {
    let result = state.assets;

    // Filter by category
    switch (state.category) {
      case 'pinned':
        result = result.filter(a => a.isPinned);
        break;
      case 'characters':
        result = result.filter(a => a.type === 'character');
        break;
      case 'locations':
        result = result.filter(a => a.type === 'location');
        break;
      case 'props':
        result = result.filter(a => a.type === 'prop');
        break;
    }

    // Filter by search query
    if (state.searchQuery.trim()) {
      const q = state.searchQuery.toLowerCase();
      result = result.filter(a =>
        a.name.toLowerCase().includes(q) ||
        a.description.toLowerCase().includes(q) ||
        a.tags.some(t => t.toLowerCase().includes(q))
      );
    }

    return result;
  }, [state.assets, state.category, state.searchQuery]);

  // ─── Fetch All Assets ───
  const fetchAssets = useCallback(async () => {
    setState(s => ({ ...s, isLoading: true, error: null }));
    
    const result = await apiRequest<{ assets: Asset[] }>('');
    
    if (result.success && result.data) {
      setState(s => ({
        ...s,
        assets: result.data!.assets || [],
        isLoading: false,
      }));
    } else {
      setState(s => ({
        ...s,
        isLoading: false,
        error: result.error || 'Failed to fetch assets',
      }));
    }
  }, []);

  // ─── Create Asset ───
  const createAsset = useCallback(async (input: CreateAssetInput): Promise<Asset | null> => {
    setState(s => ({ ...s, isCreating: true, error: null }));
    
    const formData = new FormData();
    formData.append('action', 'create');
    formData.append('type', input.type);
    formData.append('name', input.name);
    formData.append('description', input.description);
    if (input.tags) formData.append('tags', JSON.stringify(input.tags));
    if (input.color) formData.append('color', input.color);
    if (input.isPinned) formData.append('isPinned', 'true');
    if (input.imageUrl) formData.append('imageUrl', input.imageUrl);
    if (input.imageFile) formData.append('image', input.imageFile);
    
    // Type-specific fields
    if (input.appearance) formData.append('appearance', input.appearance);
    if (input.personality) formData.append('personality', input.personality);
    if (input.outfit) formData.append('outfit', input.outfit);
    if (input.pose) formData.append('pose', input.pose);
    if (input.environment) formData.append('environment', input.environment);
    if (input.lighting) formData.append('lighting', input.lighting);
    if (input.timeOfDay) formData.append('timeOfDay', input.timeOfDay);
    if (input.weather) formData.append('weather', input.weather);
    if (input.details) formData.append('details', input.details);
    if (input.material) formData.append('material', input.material);
    if (input.size) formData.append('size', input.size);
    if (input.style) formData.append('style', input.style);
    
    try {
      const res = await fetch(API_BASE, {
        method: 'POST',
        body: formData,
      });
      
      const json = await res.json();
      
      if (!res.ok) {
        setState(s => ({ ...s, isCreating: false, error: json.error }));
        return null;
      }
      
      const newAsset = json.asset as Asset;
      setState(s => ({
        ...s,
        assets: [newAsset, ...s.assets],
        selectedAsset: newAsset,
        isCreating: false,
      }));
      
      return newAsset;
    } catch (err) {
      setState(s => ({
        ...s,
        isCreating: false,
        error: err instanceof Error ? err.message : 'Create failed',
      }));
      return null;
    }
  }, []);

  // ─── Update Asset ───
  const updateAsset = useCallback(async (input: UpdateAssetInput): Promise<Asset | null> => {
    setState(s => ({ ...s, isUpdating: true, error: null }));
    
    const result = await apiRequest<{ asset: Asset }>('', {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
    
    if (result.success && result.data) {
      const updated = result.data.asset;
      setState(s => ({
        ...s,
        assets: s.assets.map(a => a.id === updated.id ? updated : a),
        selectedAsset: s.selectedAsset?.id === updated.id ? updated : s.selectedAsset,
        isUpdating: false,
      }));
      return updated;
    } else {
      setState(s => ({ ...s, isUpdating: false, error: result.error || 'Update failed' }));
      return null;
    }
  }, []);

  // ─── Delete Asset ───
  const deleteAsset = useCallback(async (id: string): Promise<boolean> => {
    setState(s => ({ ...s, isDeleting: true, error: null }));
    
    const result = await apiRequest<void>(`?id=${id}`, { method: 'DELETE' });
    
    if (result.success) {
      setState(s => ({
        ...s,
        assets: s.assets.filter(a => a.id !== id),
        selectedAsset: s.selectedAsset?.id === id ? null : s.selectedAsset,
        isDeleting: false,
      }));
      return true;
    } else {
      setState(s => ({ ...s, isDeleting: false, error: result.error || 'Delete failed' }));
      return false;
    }
  }, []);

  // ─── Toggle Pin ───
  const togglePin = useCallback(async (id: string): Promise<boolean> => {
    const result = await apiRequest<{ asset: Asset }>('', {
      method: 'POST',
      body: JSON.stringify({ action: 'toggle_pin', assetId: id }),
    });
    
    if (result.success && result.data) {
      const updated = result.data.asset;
      setState(s => ({
        ...s,
        assets: s.assets.map(a => a.id === updated.id ? updated : a),
        selectedAsset: s.selectedAsset?.id === updated.id ? updated : s.selectedAsset,
      }));
      return true;
    }
    return false;
  }, []);

  // ─── Add Image ───
  const addImage = useCallback(async (input: AddAssetImageInput): Promise<AssetImage | null> => {
    setState(s => ({ ...s, isUploadingImage: true, error: null }));
    
    const formData = new FormData();
    formData.append('action', 'add_image');
    formData.append('assetId', input.assetId);
    if (input.imageUrl) formData.append('imageUrl', input.imageUrl);
    if (input.imageFile) formData.append('image', input.imageFile);
    if (input.label) formData.append('label', input.label);
    if (input.isPrimary) formData.append('isPrimaryImage', 'true');
    
    try {
      const res = await fetch(API_BASE, {
        method: 'POST',
        body: formData,
      });
      
      const json = await res.json();
      
      if (!res.ok) {
        setState(s => ({ ...s, isUploadingImage: false, error: json.error }));
        return null;
      }
      
      const newImage = json.image as AssetImage;
      const updatedAsset = json.asset as Asset;
      
      setState(s => ({
        ...s,
        assets: s.assets.map(a => a.id === input.assetId ? updatedAsset : a),
        selectedAsset: s.selectedAsset?.id === input.assetId ? updatedAsset : s.selectedAsset,
        isUploadingImage: false,
      }));
      
      return newImage;
    } catch (err) {
      setState(s => ({
        ...s,
        isUploadingImage: false,
        error: err instanceof Error ? err.message : 'Upload failed',
      }));
      return null;
    }
  }, []);

  // ─── Delete Image ───
  const deleteImage = useCallback(async (assetId: string, imageId: string): Promise<boolean> => {
    const result = await apiRequest<{ asset: Asset }>(`?id=${assetId}&imageId=${imageId}`, {
      method: 'DELETE',
    });
    
    if (result.success && result.data) {
      const updated = result.data.asset;
      setState(s => ({
        ...s,
        assets: s.assets.map(a => a.id === assetId ? updated : a),
        selectedAsset: s.selectedAsset?.id === assetId ? updated : s.selectedAsset,
      }));
      return true;
    }
    return false;
  }, []);

  // ─── Set Primary Image ───
  const setPrimaryImage = useCallback(async (assetId: string, imageId: string): Promise<boolean> => {
    const result = await apiRequest<{ asset: Asset }>('', {
      method: 'PATCH',
      body: JSON.stringify({ id: assetId, primaryImageId: imageId }),
    });
    
    if (result.success && result.data) {
      const updated = result.data.asset;
      setState(s => ({
        ...s,
        assets: s.assets.map(a => a.id === updated.id ? updated : a),
        selectedAsset: s.selectedAsset?.id === updated.id ? updated : s.selectedAsset,
      }));
      return true;
    }
    return false;
  }, []);

  // ─── Selection & Filtering ───
  const selectAsset = useCallback((asset: Asset | null) => {
    setState(s => ({ ...s, selectedAsset: asset }));
  }, []);

  const setCategory = useCallback((category: AssetCategory) => {
    setState(s => ({ ...s, category }));
  }, []);

  const setSearchQuery = useCallback((searchQuery: string) => {
    setState(s => ({ ...s, searchQuery }));
  }, []);

  const getAssetById = useCallback((id: string): Asset | undefined => {
    return state.assets.find(a => a.id === id);
  }, [state.assets]);

  const filterByTag = useCallback((tag: string): Asset[] => {
    return state.assets.filter(a => a.tags.includes(tag.toLowerCase()));
  }, [state.assets]);

  const filterByType = useCallback((type: AssetType): Asset[] => {
    return state.assets.filter(a => a.type === type);
  }, [state.assets]);

  // ─── Utilities ───
  const clearError = useCallback(() => {
    setState(s => ({ ...s, error: null }));
  }, []);

  const refresh = useCallback(async () => {
    await fetchAssets();
  }, [fetchAssets]);

  // ─── Auto-fetch on mount ───
  useEffect(() => {
    fetchAssets();
  }, [fetchAssets]);

  return {
    ...state,
    filteredAssets,
    characters,
    locations,
    props,
    pinnedAssets,
    fetchAssets,
    createAsset,
    updateAsset,
    deleteAsset,
    togglePin,
    addImage,
    deleteImage,
    setPrimaryImage,
    selectAsset,
    setCategory,
    setSearchQuery,
    getAssetById,
    filterByTag,
    filterByType,
    clearError,
    refresh,
  };
}

export default useAssets;

'use client';

import { useState, useCallback, useEffect } from 'react';
import type {
  Character,
  CharacterImage,
  CreateCharacterInput,
  UpdateCharacterInput,
  AddCharacterImageInput,
} from '@/types/characters';

// ═══════════════════════════════════════════════════════════════
// TYPES
// ═══════════════════════════════════════════════════════════════

interface UseCharactersState {
  characters: Character[];
  selectedCharacter: Character | null;
  isLoading: boolean;
  isCreating: boolean;
  isUpdating: boolean;
  isDeleting: boolean;
  isUploadingImage: boolean;
  error: string | null;
}

interface UseCharactersReturn extends UseCharactersState {
  // CRUD Operations
  fetchCharacters: () => Promise<void>;
  createCharacter: (input: CreateCharacterInput) => Promise<Character | null>;
  updateCharacter: (input: UpdateCharacterInput) => Promise<Character | null>;
  deleteCharacter: (id: string) => Promise<boolean>;
  
  // Image Operations
  addImage: (input: AddCharacterImageInput) => Promise<CharacterImage | null>;
  deleteImage: (characterId: string, imageId: string) => Promise<boolean>;
  setPrimaryImage: (characterId: string, imageId: string) => Promise<boolean>;
  
  // Selection
  selectCharacter: (character: Character | null) => void;
  getCharacterById: (id: string) => Character | undefined;
  
  // Filtering
  filterByTag: (tag: string) => Character[];
  searchCharacters: (query: string) => Character[];
  
  // Utilities
  clearError: () => void;
  refresh: () => Promise<void>;
}

// ═══════════════════════════════════════════════════════════════
// API FUNCTIONS
// ═══════════════════════════════════════════════════════════════

const API_BASE = '/api/characters';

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

export function useCharacters(): UseCharactersReturn {
  const [state, setState] = useState<UseCharactersState>({
    characters: [],
    selectedCharacter: null,
    isLoading: false,
    isCreating: false,
    isUpdating: false,
    isDeleting: false,
    isUploadingImage: false,
    error: null,
  });

  // ─── Fetch All Characters ───
  const fetchCharacters = useCallback(async () => {
    setState(s => ({ ...s, isLoading: true, error: null }));
    
    const result = await apiRequest<{ characters: Character[] }>('');
    
    if (result.success && result.data) {
      setState(s => ({
        ...s,
        characters: result.data!.characters || [],
        isLoading: false,
      }));
    } else {
      setState(s => ({
        ...s,
        isLoading: false,
        error: result.error || 'Failed to fetch characters',
      }));
    }
  }, []);

  // ─── Create Character ───
  const createCharacter = useCallback(async (input: CreateCharacterInput): Promise<Character | null> => {
    setState(s => ({ ...s, isCreating: true, error: null }));
    
    const formData = new FormData();
    formData.append('name', input.name);
    formData.append('description', input.description);
    formData.append('appearance', input.appearance);
    if (input.personality) formData.append('personality', input.personality);
    if (input.tags) formData.append('tags', JSON.stringify(input.tags));
    if (input.color) formData.append('color', input.color);
    if (input.imageUrl) formData.append('imageUrl', input.imageUrl);
    if (input.imageFile) formData.append('image', input.imageFile);
    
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
      
      const newCharacter = json.character as Character;
      setState(s => ({
        ...s,
        characters: [newCharacter, ...s.characters],
        selectedCharacter: newCharacter,
        isCreating: false,
      }));
      
      return newCharacter;
    } catch (err) {
      setState(s => ({
        ...s,
        isCreating: false,
        error: err instanceof Error ? err.message : 'Create failed',
      }));
      return null;
    }
  }, []);

  // ─── Update Character ───
  const updateCharacter = useCallback(async (input: UpdateCharacterInput): Promise<Character | null> => {
    setState(s => ({ ...s, isUpdating: true, error: null }));
    
    const result = await apiRequest<{ character: Character }>('', {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
    
    if (result.success && result.data) {
      const updated = result.data.character;
      setState(s => ({
        ...s,
        characters: s.characters.map(c => c.id === updated.id ? updated : c),
        selectedCharacter: s.selectedCharacter?.id === updated.id ? updated : s.selectedCharacter,
        isUpdating: false,
      }));
      return updated;
    } else {
      setState(s => ({ ...s, isUpdating: false, error: result.error || 'Update failed' }));
      return null;
    }
  }, []);

  // ─── Delete Character ───
  const deleteCharacter = useCallback(async (id: string): Promise<boolean> => {
    setState(s => ({ ...s, isDeleting: true, error: null }));
    
    const result = await apiRequest<void>(`?id=${id}`, { method: 'DELETE' });
    
    if (result.success) {
      setState(s => ({
        ...s,
        characters: s.characters.filter(c => c.id !== id),
        selectedCharacter: s.selectedCharacter?.id === id ? null : s.selectedCharacter,
        isDeleting: false,
      }));
      return true;
    } else {
      setState(s => ({ ...s, isDeleting: false, error: result.error || 'Delete failed' }));
      return false;
    }
  }, []);

  // ─── Add Image to Character ───
  const addImage = useCallback(async (input: AddCharacterImageInput): Promise<CharacterImage | null> => {
    setState(s => ({ ...s, isUploadingImage: true, error: null }));
    
    const formData = new FormData();
    formData.append('characterId', input.characterId);
    formData.append('action', 'addImage');
    if (input.imageUrl) formData.append('imageUrl', input.imageUrl);
    if (input.imageFile) formData.append('image', input.imageFile);
    if (input.label) formData.append('label', input.label);
    if (input.isPrimary) formData.append('isPrimary', 'true');
    
    try {
      const res = await fetch(`${API_BASE}/image`, {
        method: 'POST',
        body: formData,
      });
      
      const json = await res.json();
      
      if (!res.ok) {
        setState(s => ({ ...s, isUploadingImage: false, error: json.error }));
        return null;
      }
      
      const newImage = json.image as CharacterImage;
      
      // Update character in state
      setState(s => ({
        ...s,
        characters: s.characters.map(c => {
          if (c.id === input.characterId) {
            return { ...c, images: [...c.images, newImage] };
          }
          return c;
        }),
        selectedCharacter: s.selectedCharacter?.id === input.characterId
          ? { ...s.selectedCharacter, images: [...s.selectedCharacter.images, newImage] }
          : s.selectedCharacter,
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

  // ─── Delete Image from Character ───
  const deleteImage = useCallback(async (characterId: string, imageId: string): Promise<boolean> => {
    const result = await apiRequest<void>(`/image?characterId=${characterId}&imageId=${imageId}`, {
      method: 'DELETE',
    });
    
    if (result.success) {
      setState(s => ({
        ...s,
        characters: s.characters.map(c => {
          if (c.id === characterId) {
            return { ...c, images: c.images.filter(img => img.id !== imageId) };
          }
          return c;
        }),
        selectedCharacter: s.selectedCharacter?.id === characterId
          ? { ...s.selectedCharacter, images: s.selectedCharacter.images.filter(img => img.id !== imageId) }
          : s.selectedCharacter,
      }));
      return true;
    }
    return false;
  }, []);

  // ─── Set Primary Image ───
  const setPrimaryImage = useCallback(async (characterId: string, imageId: string): Promise<boolean> => {
    const result = await apiRequest<{ character: Character }>('', {
      method: 'PATCH',
      body: JSON.stringify({ id: characterId, primaryImageId: imageId }),
    });
    
    if (result.success && result.data) {
      const updated = result.data.character;
      setState(s => ({
        ...s,
        characters: s.characters.map(c => c.id === updated.id ? updated : c),
        selectedCharacter: s.selectedCharacter?.id === updated.id ? updated : s.selectedCharacter,
      }));
      return true;
    }
    return false;
  }, []);

  // ─── Selection ───
  const selectCharacter = useCallback((character: Character | null) => {
    setState(s => ({ ...s, selectedCharacter: character }));
  }, []);

  const getCharacterById = useCallback((id: string): Character | undefined => {
    return state.characters.find(c => c.id === id);
  }, [state.characters]);

  // ─── Filtering ───
  const filterByTag = useCallback((tag: string): Character[] => {
    return state.characters.filter(c => c.tags.includes(tag.toLowerCase()));
  }, [state.characters]);

  const searchCharacters = useCallback((query: string): Character[] => {
    const q = query.toLowerCase();
    return state.characters.filter(c =>
      c.name.toLowerCase().includes(q) ||
      c.description.toLowerCase().includes(q) ||
      c.tags.some(t => t.includes(q))
    );
  }, [state.characters]);

  // ─── Utilities ───
  const clearError = useCallback(() => {
    setState(s => ({ ...s, error: null }));
  }, []);

  const refresh = useCallback(async () => {
    await fetchCharacters();
  }, [fetchCharacters]);

  // ─── Auto-fetch on mount ───
  useEffect(() => {
    fetchCharacters();
  }, [fetchCharacters]);

  return {
    ...state,
    fetchCharacters,
    createCharacter,
    updateCharacter,
    deleteCharacter,
    addImage,
    deleteImage,
    setPrimaryImage,
    selectCharacter,
    getCharacterById,
    filterByTag,
    searchCharacters,
    clearError,
    refresh,
  };
}

export default useCharacters;

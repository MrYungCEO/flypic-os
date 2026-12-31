/**
 * useTTSModels Hook — Fetch TTS models + voices and run voiceover jobs
 * 
 * Voiceovers run on the user's own ElevenLabs key (pure BYOK). There is no
 * credit pricing; a missing key comes back as `provider_setup_required` and
 * opens the guided setup modal.
 */

import { useState, useEffect, useCallback } from 'react';
import { handleProviderSetupError } from '@/hooks/useProviderReadiness';

export interface TTSModel {
  id: string;
  name: string;
  description: string;
  /** Legacy pricing fields the API may still return — never shown (credits are retired). */
  apiCostPer1K?: number;
  creditsPer1K?: number;
  profitMarkup?: number;
}

export interface TTSVoice {
  id: string;
  name: string;
  category: string;
  previewUrl?: string;
  description?: string;
}

export interface TTSConfig {
  configured: boolean;
}

/** Text-length preview. Name kept for compatibility — it carries no price. */
export interface CostPreview {
  characterCount: number;
  model: string;
}

export function useTTSModels() {
  const [models, setModels] = useState<TTSModel[]>([]);
  const [voices, setVoices] = useState<TTSVoice[]>([]);
  const [config, setConfig] = useState<TTSConfig | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  
  // Track selected voice actor (persisted in localStorage)
  const [selectedVoiceId, setSelectedVoiceIdState] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('flypic_tts_voice_id') || '';
    }
    return '';
  });

  // Persist voice selection
  const setSelectedVoiceId = useCallback((voiceId: string) => {
    setSelectedVoiceIdState(voiceId);
    if (typeof window !== 'undefined') {
      localStorage.setItem('flypic_tts_voice_id', voiceId);
    }
  }, []);

  // Fetch models
  const fetchModels = useCallback(async () => {
    try {
      const res = await fetch('/api/storyboard/tts?action=models');
      const data = await res.json();
      
      if (data.success && data.models) {
        setModels(data.models);
      } else if (data.error) {
        setError(data.error);
      }
    } catch (e: any) {
      setError(e.message);
    }
  }, []);

  // Fetch available voices
  const fetchVoices = useCallback(async () => {
    try {
      const res = await fetch('/api/storyboard/tts?action=voices');
      const data = await res.json();
      
      if (data.success && data.voices) {
        setVoices(data.voices);
      }
    } catch (e: any) {
      console.error('Failed to fetch voices:', e);
    }
  }, []);

  // Fetch TTS config (availability)
  const fetchConfig = useCallback(async () => {
    try {
      const res = await fetch('/api/storyboard/tts?action=config');
      const data = await res.json();
      
      if (data.success) {
        setConfig({
          configured: data.configured,
        });
      }
    } catch (e: any) {
      console.error('Failed to fetch config:', e);
    }
  }, []);

  // Preview text length (name kept for compatibility; no price)
  const previewCost = useCallback(async (
    text: string,
    modelId: string = 'eleven_flash_v2_5'
  ): Promise<CostPreview | null> => {
    try {
      const res = await fetch('/api/storyboard/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'preview',
          text,
          modelId,
        }),
      });
      
      const data = await res.json();
      
      if (data.success) {
        return {
          characterCount: data.characterCount,
          model: data.model,
        };
      }
      
      return null;
    } catch (e) {
      console.error('Failed to preview cost:', e);
      return null;
    }
  }, []);

  // Preview batch size (name kept for compatibility; no price)
  const previewBatchCost = useCallback(async (
    scenes: Array<{ id: string; voiceover: string }>,
    modelId: string = 'eleven_flash_v2_5'
  ) => {
    try {
      const res = await fetch('/api/storyboard/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'preview_batch',
          scenes,
          modelId,
        }),
      });
      
      const data = await res.json();
      
      if (data.success) {
        return {
          totalCharacters: data.totalCharacters,
          sceneCount: data.sceneCount,
        };
      }
      
      return null;
    } catch (e) {
      console.error('Failed to preview batch cost:', e);
      return null;
    }
  }, []);

  // Generate voiceover for single scene
  const generateVoiceover = useCallback(async (
    text: string,
    voiceId: string,
    modelId: string = 'eleven_flash_v2_5',
    sceneId?: string
  ) => {
    const res = await fetch('/api/storyboard/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'generate',
        text,
        voiceId,
        modelId,
        sceneId,
      }),
    });
    
    const data = await res.json();
    
    if (!data.success) {
      handleProviderSetupError(data, 'Voiceover');
      throw new Error(data.error || 'Generation failed');
    }
    
    return {
      audioUrl: data.audioUrl,
      characterCount: data.characterCount,
    };
  }, []);

  // Generate voiceovers for all scenes
  const generateBatchVoiceovers = useCallback(async (
    scenes: Array<{ id: string; voiceover: string }>,
    voiceId: string,
    modelId: string = 'eleven_flash_v2_5'
  ) => {
    const res = await fetch('/api/storyboard/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'generate_batch',
        scenes,
        voiceId,
        modelId,
      }),
    });
    
    const data = await res.json();
    
    if (!data.success) {
      handleProviderSetupError(data, 'Voiceover');
      throw new Error(data.error || 'Batch generation failed');
    }
    
    return {
      results: data.results,
      summary: data.summary,
    };
  }, []);

  // Initial fetch
  useEffect(() => {
    setIsLoading(true);
    Promise.all([fetchModels(), fetchVoices(), fetchConfig()])
      .finally(() => setIsLoading(false));
  }, [fetchModels, fetchVoices, fetchConfig]);

  // Get model by ID
  const getModel = useCallback((modelId: string) => {
    return models.find(m => m.id === modelId);
  }, [models]);

  // Set default voice when voices load
  useEffect(() => {
    if (voices.length > 0 && !selectedVoiceId) {
      setSelectedVoiceId(voices[0].id);
    }
  }, [voices, selectedVoiceId, setSelectedVoiceId]);

  // Get voice by ID
  const getVoice = useCallback((voiceId: string) => {
    return voices.find(v => v.id === voiceId);
  }, [voices]);

  return {
    // Data
    models,
    voices,
    config,
    isLoading,
    error,
    
    // Voice selection
    selectedVoiceId,
    setSelectedVoiceId,
    getVoice,
    
    // Getters
    getModel,
    
    // Actions
    previewCost,
    previewBatchCost,
    generateVoiceover,
    generateBatchVoiceovers,
    
    // Refresh
    refresh: useCallback(() => {
      fetchModels();
      fetchVoices();
      fetchConfig();
    }, [fetchModels, fetchVoices, fetchConfig]),
  };
}

export default useTTSModels;

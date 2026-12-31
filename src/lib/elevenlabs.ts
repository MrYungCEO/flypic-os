/**
 * ElevenLabs TTS Service with Credit Integration
 * 
 * Uses admin-configured API key and calculates credits based on:
 * - Character count
 * - Model selection
 * - Admin-configured profit markup (default 100%)
 */

import { prisma } from '@/lib/db';
import { resolveProviderKey, type KeySource } from '@/lib/byok/resolve';
import { PROVIDER_SETUP_CODE, providerSetupMessage } from '@/lib/byok/policy';

// ElevenLabs API base costs per 1K characters
export const ELEVENLABS_MODELS = {
  'eleven_flash_v2_5': {
    name: 'Eleven Flash v2.5',
    apiCostPer1KChars: 0.08,
    description: 'Fastest, cheapest - great for testing',
  },
  'eleven_turbo_v2_5': {
    name: 'Eleven Turbo v2.5',
    apiCostPer1KChars: 0.15,
    description: 'Balanced speed and quality',
  },
  'eleven_multilingual_v2': {
    name: 'Eleven Multilingual v2',
    apiCostPer1KChars: 0.30,
    description: 'Best quality, multi-language support',
  },
  'eleven_monolingual_v1': {
    name: 'Eleven Monolingual v1',
    apiCostPer1KChars: 0.30,
    description: 'English optimized',
  },
} as const;

export type ElevenLabsModel = keyof typeof ELEVENLABS_MODELS;

interface TTSRequest {
  text: string;
  voiceId: string;
  modelId?: ElevenLabsModel;
  userId: string;
}

interface TTSResponse {
  success: boolean;
  audioUrl?: string;
  audioBlob?: Blob;
  creditsCharged: number;
  characterCount: number;
  error?: string;
  /** 'provider_setup_required' when the user has no ElevenLabs key */
  code?: string;
  provider?: string;
  /** Whose ElevenLabs key ran this (always 'byok') */
  keySource?: KeySource;
}

interface CreditCalculation {
  characterCount: number;
  apiCost: number;
  creditsRequired: number;
  modelId: ElevenLabsModel;
}

/**
 * Get ElevenLabs settings. The API key is the user's own (BYOK) when they
 * have one; otherwise the platform key — env `ELEVENLABS_API_KEY`, then the
 * admin-configured Config row of the same name.
 */
export async function getElevenLabsSettings(userId?: string | null) {
  const [resolved, markup, creditValue] = await Promise.all([
    resolveProviderKey(userId, 'elevenlabs'),
    prisma.config.findUnique({ where: { key: 'ELEVENLABS_PROFIT_MARKUP' } }),
    prisma.config.findUnique({ where: { key: 'CREDIT_VALUE_USD' } }),
  ]);

  return {
    apiKey: resolved.key,
    keySource: resolved.source,
    profitMarkup: parseFloat(markup?.value || '100'), // Default 100%
    creditValueUsd: parseFloat(creditValue?.value || '0.10'),
  };
}

/**
 * Calculate credits required for TTS generation
 */
export function calculateTTSCredits(
  text: string,
  modelId: ElevenLabsModel,
  profitMarkup: number,
  creditValueUsd: number
): CreditCalculation {
  const characterCount = text.length;
  const model = ELEVENLABS_MODELS[modelId];
  
  // API cost for this text
  const apiCost = (characterCount / 1000) * model.apiCostPer1KChars;
  
  // Apply markup (e.g., 100% = double the cost)
  const costWithMarkup = apiCost * (1 + profitMarkup / 100);
  
  // Convert to credits
  const creditsRequired = Math.ceil((costWithMarkup / creditValueUsd) * 10) / 10;
  
  return {
    characterCount,
    apiCost,
    creditsRequired: Math.max(0.1, creditsRequired), // Minimum 0.1 credits
    modelId,
  };
}

/**
 * Check if user has enough credits for TTS
 */
export async function checkUserCredits(
  userId: string,
  requiredCredits: number
): Promise<{ hasEnough: boolean; currentCredits: number }> {
  // Pure BYOK: there is no balance to check.
  void userId; void requiredCredits;
  return { hasEnough: true, currentCredits: 0 };
}

/**
 * Deduct credits from user after successful generation
 */
export async function deductCredits(
  userId: string,
  credits: number,
  reason: string
): Promise<{ success: boolean; newBalance: number }> {
  // Pure BYOK: nothing is charged; User.credits is never written.
  void userId; void credits; void reason;
  return { success: true, newBalance: 0 };
}

/**
 * Generate TTS audio using ElevenLabs API
 */
export async function generateTTS(request: TTSRequest): Promise<TTSResponse> {
  const { text, voiceId, modelId = 'eleven_flash_v2_5', userId } = request;

  // Resolve the key (user's own first, then platform)
  const settings = await getElevenLabsSettings(userId);
  const byok = settings.keySource === 'byok';
  
  // Pure BYOK: voiceovers run on the user's own ElevenLabs key or not at all.
  if (!byok || !settings.apiKey) {
    return {
      success: false,
      error: providerSetupMessage('elevenlabs'),
      code: PROVIDER_SETUP_CODE,
      provider: 'elevenlabs',
      creditsCharged: 0,
      characterCount: 0,
    };
  }

  // Calculate credits required
  const creditCalc = calculateTTSCredits(
    text,
    modelId,
    settings.profitMarkup,
    settings.creditValueUsd
  );


  try {
    // Call ElevenLabs API
    const response = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`,
      {
        method: 'POST',
        headers: {
          'xi-api-key': settings.apiKey,
          'Content-Type': 'application/json',
          'Accept': 'audio/mpeg',
        },
        body: JSON.stringify({
          text,
          model_id: modelId,
          voice_settings: {
            stability: 0.5,
            similarity_boost: 0.75,
          },
        }),
      }
    );

    if (!response.ok) {
      const errorText = await response.text();
      return {
        success: false,
        error: `ElevenLabs API error: ${response.status} - ${errorText}`,
        creditsCharged: 0,
        characterCount: creditCalc.characterCount,
      };
    }

    // Get audio blob
    const audioBlob = await response.blob();
    
    // Deduct credits after successful generation (platform key only)
    if (!byok) {
      await deductCredits(
        userId,
        creditCalc.creditsRequired,
        `TTS: ${creditCalc.characterCount} chars with ${modelId}`
      );
    }

    return {
      success: true,
      audioBlob,
      creditsCharged: byok ? 0 : creditCalc.creditsRequired,
      characterCount: creditCalc.characterCount,
      keySource: settings.keySource,
    };
  } catch (error: any) {
    console.error('[ElevenLabs] TTS generation failed:', error);
    return {
      success: false,
      error: error.message || 'TTS generation failed',
      creditsCharged: 0,
      characterCount: creditCalc.characterCount,
    };
  }
}

/**
 * Get available voices from ElevenLabs
 */
export async function getVoices(userId?: string | null) {
  const settings = await getElevenLabsSettings(userId);
  
  if (!settings.apiKey) {
    return { success: false, error: 'API key not configured', voices: [] };
  }

  try {
    const response = await fetch('https://api.elevenlabs.io/v1/voices', {
      headers: { 'xi-api-key': settings.apiKey },
    });

    if (!response.ok) {
      return { success: false, error: `API error: ${response.status}`, voices: [] };
    }

    const data = await response.json();
    return {
      success: true,
      voices: data.voices?.map((v: any) => ({
        id: v.voice_id,
        name: v.name,
        category: v.category || 'custom',
        previewUrl: v.preview_url,
        description: v.description,
      })) || [],
    };
  } catch (error: any) {
    return { success: false, error: error.message, voices: [] };
  }
}

/**
 * Preview credit cost for TTS without generating
 */
export async function previewTTSCost(text: string, modelId: ElevenLabsModel = 'eleven_flash_v2_5') {
  const settings = await getElevenLabsSettings();
  const calc = calculateTTSCredits(text, modelId, settings.profitMarkup, settings.creditValueUsd);
  
  return {
    characterCount: calc.characterCount,
    creditsRequired: calc.creditsRequired,
    estimatedCostUsd: calc.creditsRequired * settings.creditValueUsd,
    model: ELEVENLABS_MODELS[modelId].name,
  };
}

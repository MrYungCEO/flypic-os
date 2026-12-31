/**
 * Storyboard TTS API Route — Scene Voiceover Generation
 * Uses centralized ElevenLabs API key with profit-based credit charging
 */

import { providerSetupResponse } from '@/lib/byok/guard';
import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';
import { 
  generateTTS, 
  previewTTSCost, 
  getVoices, 
  getElevenLabsSettings,
  ElevenLabsModel, 
  ELEVENLABS_MODELS,
  calculateTTSCredits
} from '@/lib/elevenlabs';
import { put, isStorageConfigured } from '@/lib/storage';

export const maxDuration = 120;

// ═══════════════════════════════════════════════════════════════
// Get TTS Models with Dynamic Credit Pricing
// ═══════════════════════════════════════════════════════════════

async function getModelsWithPricing() {
  const settings = await getElevenLabsSettings();
  
  return Object.entries(ELEVENLABS_MODELS).map(([id, info]) => {
    // Calculate credit cost for 1000 characters with markup
    const calc = calculateTTSCredits(
      'x'.repeat(1000), // 1K chars sample
      id as ElevenLabsModel,
      settings.profitMarkup,
      settings.creditValueUsd
    );
    
    return {
      id,
      name: info.name,
      description: info.description,
      apiCostPer1K: info.apiCostPer1KChars,
      creditsPer1K: calc.creditsRequired,
      profitMarkup: settings.profitMarkup,
    };
  });
}

// ═══════════════════════════════════════════════════════════════
// Generate Voiceover for a Scene
// ═══════════════════════════════════════════════════════════════

async function generateSceneVoiceover(
  userId: string,
  text: string,
  voiceId: string,
  modelId: ElevenLabsModel,
  sceneId: string
): Promise<{ audioUrl: string; creditsCharged: number; characterCount: number }> {
  const result = await generateTTS({
    text,
    voiceId,
    modelId,
    userId,
  });

  if (!result.success) {
    throw new Error(result.error || 'TTS generation failed');
  }

  if (!result.audioBlob) {
    throw new Error('No audio generated');
  }

  // Upload to Vercel Blob for persistent storage
  let audioUrl: string;
  
  if (isStorageConfigured()) {
    const filename = `storyboard-vo-${sceneId}-${Date.now()}.mp3`;
    const blob = await put(filename, result.audioBlob, { 
      access: 'public',
      contentType: 'audio/mpeg'
    });
    audioUrl = blob.url;
  } else {
    // Fallback to base64 data URL
    const arrayBuffer = await result.audioBlob.arrayBuffer();
    const base64 = Buffer.from(arrayBuffer).toString('base64');
    audioUrl = `data:audio/mpeg;base64,${base64}`;
  }

  return {
    audioUrl,
    creditsCharged: result.creditsCharged,
    characterCount: result.characterCount,
  };
}

// ═══════════════════════════════════════════════════════════════
// Batch Generate Voiceovers for Multiple Scenes
// ═══════════════════════════════════════════════════════════════

async function generateBatchVoiceovers(
  userId: string,
  scenes: Array<{ id: string; voiceover: string }>,
  voiceId: string,
  modelId: ElevenLabsModel
): Promise<Array<{ sceneId: string; audioUrl?: string; error?: string; creditsCharged: number }>> {
  const results = [];
  
  for (const scene of scenes) {
    if (!scene.voiceover) {
      results.push({ sceneId: scene.id, creditsCharged: 0, error: 'No voiceover text' });
      continue;
    }

    try {
      const result = await generateSceneVoiceover(
        userId,
        scene.voiceover,
        voiceId,
        modelId,
        scene.id
      );
      results.push({
        sceneId: scene.id,
        audioUrl: result.audioUrl,
        creditsCharged: result.creditsCharged,
      });
    } catch (error: any) {
      results.push({
        sceneId: scene.id,
        error: error.message,
        creditsCharged: 0,
      });
    }

    // Small delay between requests to avoid rate limiting
    await new Promise(r => setTimeout(r, 300));
  }

  return results;
}

// ═══════════════════════════════════════════════════════════════
// Main API Handler
// ═══════════════════════════════════════════════════════════════

export async function POST(request: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { action } = body;

    switch (action) {
      // Get models with dynamic pricing based on admin markup
      case 'models': {
        const models = await getModelsWithPricing();
        return NextResponse.json({ success: true, models });
      }

      // Get available voices
      case 'voices': {
        const result = await getVoices(userId);
        return NextResponse.json(result);
      }

      // Preview cost for text without generating
      case 'preview': {
        const { text, modelId } = body;
        if (!text) {
          return NextResponse.json({ error: 'Text required' }, { status: 400 });
        }
        const preview = await previewTTSCost(text, modelId || 'eleven_flash_v2_5');
        return NextResponse.json({ success: true, ...preview });
      }

      // Preview batch cost for multiple scenes
      case 'preview_batch': {
        const { scenes, modelId } = body;
        if (!scenes || !Array.isArray(scenes)) {
          return NextResponse.json({ error: 'Scenes array required' }, { status: 400 });
        }

        const settings = await getElevenLabsSettings();
        let totalCredits = 0;
        let totalCharacters = 0;

        for (const scene of scenes) {
          if (scene.voiceover) {
            const calc = calculateTTSCredits(
              scene.voiceover,
              (modelId || 'eleven_flash_v2_5') as ElevenLabsModel,
              settings.profitMarkup,
              settings.creditValueUsd
            );
            totalCredits += calc.creditsRequired;
            totalCharacters += calc.characterCount;
          }
        }

        return NextResponse.json({
          success: true,
          totalCredits,
          totalCharacters,
          sceneCount: scenes.filter((s: any) => s.voiceover).length,
          modelId: modelId || 'eleven_flash_v2_5',
        });
      }

      // Generate single scene voiceover
      case 'generate': {
        const { text, voiceId, modelId, sceneId } = body;
        
        if (!text || !voiceId) {
          return NextResponse.json({ error: 'text and voiceId required' }, { status: 400 });
        }

        const result = await generateSceneVoiceover(
          userId,
          text,
          voiceId,
          (modelId || 'eleven_flash_v2_5') as ElevenLabsModel,
          sceneId || `scene-${Date.now()}`
        );

        return NextResponse.json({ success: true, ...result });
      }

      // Generate voiceovers for all scenes in batch
      case 'generate_batch': {
        const { scenes, voiceId, modelId } = body;
        
        if (!scenes || !Array.isArray(scenes) || !voiceId) {
          return NextResponse.json(
            { error: 'scenes array and voiceId required' },
            { status: 400 }
          );
        }

        const dbUser = await prisma.user.findUnique({ where: { id: userId } });
        if (!dbUser) {
          return NextResponse.json({ error: 'User not found' }, { status: 404 });
        }

        // Pure BYOK: voiceovers run on the user's own ElevenLabs key or not at all.
        const settings = await getElevenLabsSettings(userId);
        if (settings.keySource !== 'byok') return providerSetupResponse('elevenlabs');

        const results = await generateBatchVoiceovers(
          userId,
          scenes,
          voiceId,
          (modelId || 'eleven_flash_v2_5') as ElevenLabsModel
        );

        const totalCharged = results.reduce((sum, r) => sum + r.creditsCharged, 0);
        const successful = results.filter(r => r.audioUrl).length;
        const failed = results.filter(r => r.error).length;

        return NextResponse.json({
          success: true,
          results,
          summary: {
            totalCharged,
            successful,
            failed,
            total: results.length,
          },
        });
      }

      default:
        return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
    }
  } catch (error: any) {
    console.error('[Storyboard TTS API] Error:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function GET(request: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const action = searchParams.get('action');

    if (action === 'models') {
      const models = await getModelsWithPricing();
      return NextResponse.json({ success: true, models });
    }

    if (action === 'voices') {
      const result = await getVoices(userId);
      return NextResponse.json(result);
    }

    if (action === 'config') {
      const settings = await getElevenLabsSettings();
      return NextResponse.json({
        success: true,
        configured: !!settings.apiKey,
        profitMarkup: settings.profitMarkup,
        creditValueUsd: settings.creditValueUsd,
      });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (error: any) {
    console.error('[Storyboard TTS GET] Error:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}

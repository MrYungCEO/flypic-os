/**
 * TTS API Route — ElevenLabs with Credit Deduction
 */

import { NextRequest, NextResponse } from 'next/server';
import { auth, currentUser } from '@clerk/nextjs/server';
import { generateTTS, previewTTSCost, getVoices, ElevenLabsModel, ELEVENLABS_MODELS } from '@/lib/elevenlabs';

export async function POST(request: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { action, text, voiceId, modelId } = body;

    // Preview cost without generating
    if (action === 'preview') {
      if (!text) {
        return NextResponse.json({ error: 'Text required' }, { status: 400 });
      }
      
      const preview = await previewTTSCost(text, modelId || 'eleven_flash_v2_5');
      return NextResponse.json(preview);
    }

    // Get available voices
    if (action === 'voices') {
      const result = await getVoices(userId);
      return NextResponse.json(result);
    }

    // Get available models
    if (action === 'models') {
      const models = Object.entries(ELEVENLABS_MODELS).map(([id, info]) => ({
        id,
        name: info.name,
        description: info.description,
        costPer1KChars: info.apiCostPer1KChars,
      }));
      return NextResponse.json({ models });
    }

    // Generate TTS
    if (!text || !voiceId) {
      return NextResponse.json(
        { error: 'text and voiceId are required' },
        { status: 400 }
      );
    }

    const result = await generateTTS({
      text,
      voiceId,
      modelId: (modelId as ElevenLabsModel) || 'eleven_flash_v2_5',
      userId,
    });

    if (!result.success) {
      return NextResponse.json(
        { error: result.error, code: result.code, provider: result.provider, characterCount: result.characterCount },
        { status: result.code ? 428 : 400 }
      );
    }

    // Return audio as base64 or URL
    if (result.audioBlob) {
      const arrayBuffer = await result.audioBlob.arrayBuffer();
      const base64 = Buffer.from(arrayBuffer).toString('base64');
      
      return NextResponse.json({
        success: true,
        audio: `data:audio/mpeg;base64,${base64}`,
        creditsCharged: result.creditsCharged,
        characterCount: result.characterCount,
      });
    }

    return NextResponse.json(result);
  } catch (error: any) {
    console.error('[TTS API] Error:', error);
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

    if (action === 'voices') {
      const result = await getVoices(userId);
      return NextResponse.json(result);
    }

    if (action === 'models') {
      const models = Object.entries(ELEVENLABS_MODELS).map(([id, info]) => ({
        id,
        name: info.name,
        description: info.description,
        costPer1KChars: info.apiCostPer1KChars,
      }));
      return NextResponse.json({ models });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (error: any) {
    console.error('[TTS API GET] Error:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}

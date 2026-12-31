import { NextResponse } from 'next/server';
import { resolveProviderKey } from '@/lib/byok/resolve';
import { auth } from '@clerk/nextjs/server';

export async function POST(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const formData = await req.formData();
    const file = formData.get('file') as Blob;

    if (!file || file.size < 100) {
      return NextResponse.json({ error: 'No audio file provided' }, { status: 400 });
    }

    const { key: apiKey } = await resolveProviderKey(userId, 'openrouter');
    if (!apiKey) {
      return NextResponse.json({ error: 'API key not configured' }, { status: 500 });
    }

    // Use OpenRouter's Whisper endpoint
    const whisperForm = new FormData();
    whisperForm.append('file', file, 'recording.wav');
    whisperForm.append('model', 'openai/whisper-large-v3');

    const response = await fetch('https://openrouter.ai/api/v1/audio/transcriptions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
      },
      body: whisperForm,
    });

    if (!response.ok) {
      // Fallback: try OpenAI directly if key available
      const openaiKey = process.env.OPENAI_API_KEY;
      if (openaiKey) {
        const oaiForm = new FormData();
        oaiForm.append('file', file, 'recording.wav');
        oaiForm.append('model', 'whisper-1');

        const oaiRes = await fetch('https://api.openai.com/v1/audio/transcriptions', {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${openaiKey}` },
          body: oaiForm,
        });

        if (oaiRes.ok) {
          const data = await oaiRes.json();
          return NextResponse.json({ text: data.text });
        }
      }

      const errText = await response.text().catch(() => 'Unknown error');
      console.error('[Transcribe] Failed:', errText);
      return NextResponse.json({ error: 'Transcription failed' }, { status: 500 });
    }

    const data = await response.json();
    return NextResponse.json({ text: data.text });
  } catch (error) {
    console.error('[Transcribe] Error:', error);
    return NextResponse.json({ error: 'Transcription failed' }, { status: 500 });
  }
}

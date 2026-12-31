# Storyboard TTS Update — ElevenLabs Integration with Credit System

## Overview

Updated the FlyPic storyboard UI to use internal ElevenLabs model options with centralized API key management and profitable credit charging based on voice model costs.

## Files Created/Modified

### New Files

1. **`src/app/api/storyboard/tts/route.ts`** — Dedicated TTS API route for storyboard
   - Fetches models with dynamic credit pricing (includes admin markup)
   - Gets available voices from ElevenLabs
   - Previews costs before generation
   - Generates single scene voiceovers
   - Batch generates voiceovers for all scenes
   - Uploads audio to Vercel Blob for persistence

2. **`src/hooks/useTTSModels.ts`** — React hook for TTS state management
   - Fetches TTS models with real-time credit pricing
   - Fetches available voices
   - Tracks selected voice (persisted in localStorage)
   - Preview cost calculations
   - Voice generation actions
   - Batch generation support

### Modified Files

1. **`src/components/storyboard/SettingsPanel.tsx`** — Complete rewrite of TTS settings
   - Dynamic model loading with credit costs
   - Voice selector with search and preview
   - Real-time voiceover cost estimates
   - API connection status indicator
   - Profit markup display

2. **`src/components/storyboard/StoryboardStudioRevamped.tsx`** — Integrated TTS generation
   - Real voiceover generation using the hook
   - Progress tracking during batch generation
   - Credit deduction on successful generation
   - Error handling and user feedback

3. **`src/types/storyboard.ts`** — Updated TTS defaults
   - Changed default TTS provider to `elevenlabs`
   - Added `DEFAULT_TTS_MODEL` constant
   - Updated default form values

## How It Works

### Credit Calculation

Credits are calculated based on:
1. **API Base Cost** — Per 1K characters for each model
2. **Admin Markup** — Configurable profit percentage (default 100%)
3. **Credit Value** — USD per credit (default $0.10)

Formula:
```
API Cost = (chars / 1000) × model.apiCostPer1KChars
Cost With Markup = API Cost × (1 + markup / 100)
Credits Required = Cost With Markup / creditValueUsd
```

### Model Costs (Base API)

| Model | Cost per 1K chars | Description |
|-------|------------------|-------------|
| Flash v2.5 | $0.08 | Fastest, cheapest |
| Turbo v2.5 | $0.15 | Balanced |
| Multilingual v2 | $0.30 | Best quality |

With 100% markup and $0.10 credit value:
- Flash: ~1.6 credits/1K chars
- Turbo: ~3 credits/1K chars  
- Multilingual: ~6 credits/1K chars

### Admin Configuration

The system reads from `Config` table in Prisma:
- `ELEVENLABS_API_KEY` — Centralized API key
- `ELEVENLABS_PROFIT_MARKUP` — Markup percentage (default 100)
- `CREDIT_VALUE_USD` — USD per credit (default 0.10)

## API Endpoints

### `POST /api/storyboard/tts`

Actions:
- `models` — Get models with dynamic pricing
- `voices` — Get available ElevenLabs voices
- `preview` — Preview cost for text
- `preview_batch` — Preview batch cost for scenes
- `generate` — Generate single voiceover
- `generate_batch` — Batch generate for all scenes

### `GET /api/storyboard/tts`

Query params:
- `action=models` — Get models
- `action=voices` — Get voices
- `action=config` — Get configuration status

## UI Features

### Settings Panel

1. **TTS Provider Selection** — ElevenLabs or Edge TTS
2. **Model Selection** — Shows credit cost per 1K chars
3. **Voice Selection** — Searchable, with audio preview
4. **Cost Estimate** — Real-time estimate for all scenes
5. **API Status** — Shows if ElevenLabs is configured

### Scene Grid

- "Generate Voiceovers" button for batch generation
- Progress tracking during generation
- Audio URLs stored in scene data

## Testing

1. Set ElevenLabs API key in admin config
2. Create a storyboard project
3. Generate script and split into scenes
4. Go to Settings tab, select model and voice
5. Generate voiceovers — credits will be deducted

## Dependencies

Uses existing:
- `@/lib/elevenlabs` — Core ElevenLabs service
- `@/lib/db` — Prisma client
- `@clerk/nextjs` — Authentication
- `@vercel/blob` — Audio storage

## Notes

- Voice selection is persisted in localStorage per browser
- Model selection is stored in project.ttsVoice
- Batch generation checks total credits before starting
- Failed scenes are reported but don't stop batch

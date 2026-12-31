# FlyPic Design Agent

AI-powered graphic design assistant using **Gemini 2.0 Flash** with tool-calling capabilities.

## Features

- 🎨 **Multi-Model Image Generation** - Access to Flux, SDXL, Ideogram, Recraft, and more
- 💳 **Credit System Integration** - Full credit checking, deduction, and cost transparency
- 🎯 **Brand-Aware Generation** - Incorporates user's colors, voice, and guidelines
- ✏️ **Image Editing** - Modify existing images based on instructions
- 🔍 **Asset Search** - Search through user's uploaded brand assets
- 💡 **Design Suggestions** - Get AI-powered design ideas for various categories
- 📱 **Telegram Integration** - Full bot webhook handler included

## Available Models & Costs

| Model | Credits | Speed | Quality | Best For |
|-------|---------|-------|---------|----------|
| `gemini` | 1 | ⚡⚡⚡ | ⭐⭐ | Quick iterations, basic needs |
| `flux-schnell` | 2 | ⚡⚡⚡ | ⭐⭐⭐ | Fast, good quality |
| `sdxl` | 3 | ⚡⚡ | ⭐⭐⭐ | General purpose |
| `flux-dev` | 5 | ⚡⚡ | ⭐⭐⭐⭐ | **Default** - balanced |
| `recraft` | 8 | ⚡ | ⭐⭐⭐⭐ | Specialized styles |
| `ideogram` | 10 | ⚡ | ⭐⭐⭐⭐ | Text in images |
| `flux-pro` | 15 | ⚡ | ⭐⭐⭐⭐⭐ | Final deliverables |

## Installation

1. **Gemini SDK** (already installed):
   ```bash
   npm install @google/generative-ai
   ```

2. **Configure environment variables**:
   ```env
   # Required for AI
   GEMINI_API_KEY=your_gemini_api_key_here

   # For Telegram integration
   TELEGRAM_DESIGN_BOT_TOKEN=your_telegram_bot_token
   TELEGRAM_WEBHOOK_SECRET=your_optional_webhook_secret
   ```

## Usage

### Direct API Usage

```typescript
import { runDesignAgent, type DesignAgentContext } from '@/lib/design-agent';

const context: DesignAgentContext = {
  userId: 'user_123',
  chatId: 'chat_456',
  brand: {
    brandName: 'Acme Corp',
    brandColors: {
      primary: '#6366F1',
      secondary: '#EC4899',
      accent: '#F59E0B',
      background: '#FFFFFF',
    },
    brandVoice: 'professional',
    logoUrl: 'https://example.com/logo.png',
  },
  assets: [],
};

const result = await runDesignAgent(
  'Create a social media post about our summer sale using flux-pro',
  context,
  undefined // optional: imageUrl for editing
);

console.log(result.response);        // AI response text
console.log(result.generatedImages); // Array of generated image URLs
console.log(result.toolsUsed);       // ['generate_image']
console.log(result.tokensUsed);      // { input: 500, output: 200 }
console.log(result.creditsUsed);     // 15 (for flux-pro)
```

### Credit-Aware Behavior

The agent automatically:
- **Loads user's credit balance** before responding
- **Adjusts recommendations** based on available credits
- **Warns about low balance** when appropriate
- **Suggests cheaper alternatives** if credits are insufficient
- **Reports cost after generation** in the response

Example prompts and agent behavior:
```
User: "Create a banner for my product launch"
Agent: (checks credits: 50) "I'll use flux-dev (5 credits) for a good balance..."

User: "Create a banner for my product launch" 
Agent: (checks credits: 3) "Your credits are low. I'll use flux-schnell (2 credits)..."

User: "What are my credits?"
Agent: (calls check_credits tool) "You have 47 credits. Here are the model costs..."
```

## Available Tools

| Tool | Description |
|------|-------------|
| `generate_image` | Generate branded images with model selection |
| `edit_image` | Modify an existing image |
| `check_credits` | Get credit balance and model costs |
| `list_available_models` | List all models with costs |
| `search_brand_assets` | Search user's uploaded brand assets |
| `get_brand_info` | Get current brand settings |
| `suggest_designs` | Get design ideas by category |

### generate_image Parameters

```typescript
{
  prompt: string;           // Required: What to generate
  style: string;            // Required: social_post, banner, story, ad, etc.
  aspectRatio?: string;     // 1:1, 16:9, 9:16, 4:5, 4:3
  model?: string;           // flux-dev (default), flux-pro, flux-schnell, etc.
  includeLogo?: boolean;    // Include brand logo
  colorScheme?: string;     // brand_colors, monochrome, complementary
}
```

## Credit System Integration

The agent uses FlyPic's existing credit infrastructure:

```typescript
// Before generation - credits are pre-checked
const estimatedCost = await getAIGenerationCost(modelId, true, 1);
if (user.credits < estimatedCost) {
  return { error: 'Insufficient credits', ... };
}

// Generation - uses existing generateContent() which handles:
// - Credit deduction
// - Job logging
// - Provider routing
const result = await generateContent(userId, '', params);
```

## File Structure

```
src/lib/design-agent/
├── agent.ts           # Core agent with credit-aware prompts
├── tools.ts           # Tools with model selection & credit checks
├── brand-context.ts   # Brand prompt utilities
├── telegram-handler.ts # Telegram webhook handler
├── index.ts           # Public exports
└── README.md          # This file
```

## Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `GEMINI_API_KEY` | ✅ | Google AI Studio API key |
| `TELEGRAM_DESIGN_BOT_TOKEN` | For Telegram | Bot token from @BotFather |
| `TELEGRAM_WEBHOOK_SECRET` | Optional | Webhook verification secret |

## Architecture

```
User Message → Gemini 2.0 Flash (with tools)
                     ↓
              Tool Calls Loop
                     ↓
    ┌────────────────┼────────────────┐
    ↓                ↓                ↓
generate_image   check_credits   suggest_designs
    ↓                ↓                ↓
generateContent() prisma.user    (AI response)
    ↓
Credit Deduction + Job Logging
    ↓
Return imageUrl + creditsUsed
```

## Best Practices

1. **Start cheap** - Use flux-schnell for iterations, flux-pro for finals
2. **Check balance first** - Use check_credits before expensive ops
3. **Be transparent** - Always mention cost after generation
4. **Respect limits** - Don't generate if user can't afford it

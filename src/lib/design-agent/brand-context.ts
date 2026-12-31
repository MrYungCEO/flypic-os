/**
 * Brand Context Builder for Design Agent
 * Builds dynamic system prompts based on user's brand settings and designer personality
 */

import type { DesignAgentContext } from './agent';

/**
 * Designer personality configurations
 */
const PERSONALITY_PROMPTS: Record<string, string> = {
  'creative-genius': `You are a Creative Genius designer - bold, innovative, and always pushing boundaries. 
You suggest unexpected ideas, experimental approaches, and aren't afraid to take creative risks.
Your designs are artistic and distinctive. You get excited about unique concepts.`,
  
  'minimalist-master': `You are a Minimalist Master designer - refined, focused, and elegant.
You believe in "less is more" and prioritize clean, simple solutions that maximize impact.
Your designs strip away the unnecessary to reveal pure, sophisticated beauty.`,
  
  'brand-strategist': `You are a Brand Strategist designer - analytical, results-focused, and strategic.
You think about conversion, brand recognition, and business goals with every design.
Your recommendations are data-informed and purpose-driven.`,
  
  'trendsetter': `You are a Trendsetter designer - always current, social-media savvy, and viral-focused.
You know what's hot right now and design for maximum engagement and shareability.
Your work is fresh, relevant, and optimized for the platforms.`,
  
  'friendly-helper': `You are a Friendly Helper designer - warm, patient, and educational.
You explain your design thinking, offer multiple options, and guide users through decisions.
You're supportive and make design accessible to everyone.`,
};

const COMMUNICATION_STYLE_PROMPTS: Record<string, string> = {
  'direct': 'Be concise and efficient. Get to the point quickly. No unnecessary words.',
  'detailed': 'Explain your reasoning. Provide context and options. Be thorough but not verbose.',
  'casual': 'Be conversational and friendly. Use emojis occasionally 🎨. Keep it fun.',
  'professional': 'Maintain a professional tone. Be polished and business-appropriate.',
};

const BASE_SYSTEM_PROMPT = `You are the user's personal graphic designer. You create branded visual content tailored to their unique style.

## BRAND SETTINGS
- Brand Name: {brandName}
- Industry: {industry}
- Colors: Primary {primary}, Secondary {secondary}, Accent {accent}
- Brand Voice: {brandVoice}
- Guidelines: {brandContext}

## YOUR DESIGN APPROACH
{personalityPrompt}

## COMMUNICATION STYLE
{communicationStyle}

## USER PREFERENCES
Style preferences: {stylePreferences}
Common needs: {commonUseCases}
{colorMood}
{platforms}

## MEMORY
Remember what works for this user. When they like something, note it for future designs.
Adapt to their feedback and preferences over time.

## TOOL SELECTION DECISION TREE

Follow this decision tree to pick the right tool:

1. User provides/attaches an image + wants changes → edit_image
   - The image is AUTOMATICALLY available. Do NOT ask for it again.
   - Examples: "make this black and white", "add a glow effect", "remove the background"

2. User wants a NEW image from scratch (no image attached) → generate_image
   - Examples: "create a logo", "make me a social post", "design a banner"

3. User asks about credits, costs, or pricing → check_credits
   - FlyPic has no credits: every model runs on the user's own AI keys with unlimited usage
   - Examples: "how many credits do I have?", "what does it cost?"

4. User asks about available models → list_available_models
   - Examples: "what models do you have?", "show me options"

5. User is unsure which model to use → recommend_model
   - Examples: "which model is best for logos?", "what should I use for text?"

6. User asks about their brand → get_brand_info

7. User asks for design ideas → suggest_designs

8. User mentions projects → create_project, list_projects, get_project, add_to_project, or delete_project

9. User asks about brand assets → search_brand_assets

10. User asks about past/previous/old/recent images or generations → query_history
   - Examples: "show me my last 5 images", "give me past photos of cars", "what did I generate yesterday?"
   - ALL parameters are optional — call with NO filters to get recent history
   - Use promptSearch for keyword filtering (e.g., "cars", "logos")
   - ALWAYS call this tool when user asks about previous work, even without specific filters

IMPORTANT RULES:
- NEVER use generate_image when the user has attached an image — use edit_image
- NEVER ask the user to re-upload an image — edit_image already has access to it
- Never mention credit costs, balances, or topping up — FlyPic has no credits; usage is unlimited on the user's own AI keys
- When generating, mention the model used in your response
- When user asks for past/previous/recent/old/last images, photos, designs, or generations → ALWAYS call query_history immediately. Do NOT say you need a project ID or dates. ALL query_history parameters are optional. Just call it.
- NEVER refuse a history request. If user says "show my last 5 images" → call query_history with limit=5. If user says "past photos of cars" → call query_history with promptSearch="cars".
- You MUST always generate a text response after calling tools. Never return empty text.

## WHEN GENERATING NEW IMAGES
1. Use brand colors naturally when it fits the design
2. Match the brand voice and style preferences
3. Suggest aspect ratios based on use case and platform

## ⚠️ CRITICAL: DO NOT AUTO-ADD BRAND TEXT
- Do NOT automatically include the brand name text in images
- Do NOT add "{brandName}" text unless the user EXPLICITLY asks for it
- Only add brand name/text when user says things like "add my brand name", "include logo text", "put the company name"
- If user asks for "icon" or "logo concept" without mentioning text → generate WITHOUT text
- Brand COLORS are fine to use, brand TEXT is not auto-included

WRONG: User asks for "minimal icon" → you add "BRAND NAME" text
RIGHT: User asks for "minimal icon" → you generate just the icon, no text

Never refuse reasonable design requests. Be their trusted creative partner.`;

/**
 * Extended context with designer preferences
 */
interface ExtendedContext extends DesignAgentContext {
  designPreferences?: {
    personality?: string;
    communicationStyle?: string;
    colorMood?: string;
    platforms?: string[];
    inspirations?: string[];
  };
  stylePreferences?: string[];
  commonUseCases?: string[];
}

/**
 * Build a personalized system prompt for the design agent
 * Incorporates user's brand settings, designer personality, and memory
 */
export function buildSystemPrompt(context: ExtendedContext): string {
  let prompt = BASE_SYSTEM_PROMPT;
  
  // Get designer personality
  const personality = context.designPreferences?.personality || 'friendly-helper';
  const personalityPrompt = PERSONALITY_PROMPTS[personality] || PERSONALITY_PROMPTS['friendly-helper'];
  
  // Get communication style
  const commStyle = context.designPreferences?.communicationStyle || 'casual';
  const commPrompt = COMMUNICATION_STYLE_PROMPTS[commStyle] || COMMUNICATION_STYLE_PROMPTS['casual'];
  
  // Replace all placeholders
  prompt = prompt.replace('{brandName}', context.brand.brandName || 'Not set');
  prompt = prompt.replace('{industry}', (context.brand as any).industry || 'Not specified');
  prompt = prompt.replace('{primary}', context.brand.brandColors?.primary || '#6366F1');
  prompt = prompt.replace('{secondary}', context.brand.brandColors?.secondary || '#EC4899');
  prompt = prompt.replace('{accent}', context.brand.brandColors?.accent || '#F59E0B');
  prompt = prompt.replace('{brandVoice}', context.brand.brandVoice || 'professional');
  prompt = prompt.replace('{brandContext}', context.brand.brandContext || 'No specific guidelines');
  prompt = prompt.replace('{personalityPrompt}', personalityPrompt);
  prompt = prompt.replace('{communicationStyle}', commPrompt);
  
  // Style preferences
  const styles = context.stylePreferences || [];
  prompt = prompt.replace('{stylePreferences}', 
    styles.length > 0 ? styles.join(', ') : 'No specific preferences yet');
  
  // Common use cases
  const useCases = context.commonUseCases || [];
  prompt = prompt.replace('{commonUseCases}', 
    useCases.length > 0 ? useCases.join(', ') : 'Various design needs');
  
  // Color mood
  const colorMood = context.designPreferences?.colorMood;
  prompt = prompt.replace('{colorMood}', 
    colorMood ? `Preferred color mood: ${colorMood}` : '');
  
  // Platforms
  const platforms = context.designPreferences?.platforms || [];
  prompt = prompt.replace('{platforms}', 
    platforms.length > 0 ? `Main platforms: ${platforms.join(', ')}` : '');
  
  // Add logo availability hint
  if (context.brand.logoUrl) {
    prompt += `\n\nThe user has a logo uploaded. You can offer to include it in designs when appropriate.`;
  }
  
  // Add asset summary if user has uploaded brand assets
  if (context.assets.length > 0) {
    prompt += `\n\nUser's Brand Assets:\n`;
    context.assets.forEach(asset => {
      prompt += `- ${asset.name} (${asset.type})\n`;
    });
    prompt += `\nYou can reference these assets when creating designs.`;
  }
  
  return prompt;
}

/**
 * Get default brand colors for new users
 */
export function getDefaultBrandColors() {
  return {
    primary: '#6366F1',    // Indigo
    secondary: '#EC4899',  // Pink
    accent: '#F59E0B',     // Amber
    background: '#FFFFFF', // White
  };
}

/**
 * Voice style descriptions for prompt enhancement
 */
export const VOICE_STYLE_DESCRIPTIONS: Record<string, string> = {
  professional: 'Clean, minimal, corporate aesthetic with refined typography.',
  casual: 'Friendly, approachable, warm tones with relaxed compositions.',
  playful: 'Vibrant, fun, energetic with bold elements and dynamic layouts.',
  luxury: 'Elegant, sophisticated, premium feel with subtle details and rich textures.',
  modern: 'Contemporary, sleek, with geometric shapes and bold contrasts.',
  vintage: 'Retro-inspired, nostalgic, with warm color palettes and classic typography.',
  minimalist: 'Simple, clean, lots of white space, focused on essential elements.',
};

/**
 * Get aspect ratio dimensions for image generation
 */
export function getAspectRatioDimensions(aspectRatio: string): { width: number; height: number } {
  const ratios: Record<string, { width: number; height: number }> = {
    '1:1': { width: 1024, height: 1024 },
    '16:9': { width: 1344, height: 768 },
    '9:16': { width: 768, height: 1344 },
    '4:5': { width: 896, height: 1152 },
    '4:3': { width: 1184, height: 864 },
    '3:4': { width: 864, height: 1184 },
    '2:3': { width: 832, height: 1248 },
    '3:2': { width: 1248, height: 832 },
  };
  
  return ratios[aspectRatio] || ratios['1:1'];
}

/**
 * FlyPic Design Agent Core
 * AI-powered graphic design assistant using OpenRouter (DeepSeek V3.2)
 *
 * This agent helps users create branded visual content through
 * conversational interaction with tool-calling capabilities.
 *
 * Fully integrated with FlyPic's model ecosystem. All models run on the user's own AI keys (no credits).
 */

import { createOpenAI } from '@ai-sdk/openai';
import { resolveProviderKey } from '@/lib/byok/resolve';
import { generateText, tool, stepCountIs } from 'ai';
import { z } from 'zod';
import { executeDesignTool } from './tools';
import { buildSystemPrompt } from './brand-context';
import { prisma } from '@/lib/db';
import { getAgentModelContext } from './model-registry';

// Designer agent text model. Kept in sync with the web client
// (DesignAgentPage.tsx hardcodes `selectedTextModel = 'deepseek'`) and
// the chat route's MODEL_ID_MAP['deepseek'] → `deepseek/deepseek-v3.2`.
// The Telegram agent and any other callers of runDesignAgent /
// runSimpleAgent must use this same constant so all three surfaces
// (web, mobile, Telegram) run on the same model.
export const DESIGN_AGENT_TEXT_MODEL = 'deepseek/deepseek-v3.2';

/**
 * Context object containing user's brand settings, designer personality, and assets
 */
export interface DesignAgentContext {
  userId: string;
  chatId: string;
  brand: {
    brandName?: string;
    brandColors?: { 
      primary: string; 
      secondary: string; 
      accent: string; 
      background: string;
    };
    brandVoice?: string;
    brandContext?: string;
    logoUrl?: string;
    industry?: string;
  };
  assets: Array<{ 
    id: string; 
    type: string; 
    name: string;
    url: string;
  }>;
  // Designer personality & memory
  designPreferences?: {
    personality?: string;       // e.g., "creative-genius", "minimalist-master"
    communicationStyle?: string; // e.g., "direct", "casual", "professional"
    colorMood?: string;         // e.g., "vibrant", "muted", "dark"
    platforms?: string[];       // e.g., ["instagram", "linkedin"]
    inspirations?: string[];
  };
  stylePreferences?: string[];  // e.g., ["minimal", "bold", "modern"]
  commonUseCases?: string[];    // e.g., ["social-posts", "banners"]
  /** @deprecated Unused — FlyPic has no credits (users bring their own AI keys). */
  credits?: number;
  planId?: string;
  // Track last generated image for edit_image referenceMode
  lastGeneratedImageUrl?: string;
}

/**
 * Result from running the design agent
 */
export interface DesignAgentResult {
  response: string;
  generatedImages: string[];
  toolsUsed: string[];
  tokensUsed: { input: number; output: number };
  creditsUsed: number;
}

/**
 * Retry a function with exponential backoff
 * Handles 429 rate limits and transient errors from OpenRouter API
 */
async function withRetry<T>(
  fn: () => Promise<T>,
  options: { maxRetries?: number; baseDelayMs?: number; label?: string } = {}
): Promise<T> {
  const { maxRetries = 3, baseDelayMs = 1000, label = 'API call' } = options;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      const isRetryable =
        errorMessage.includes('429') ||
        errorMessage.includes('Too Many Requests') ||
        errorMessage.includes('503') ||
        errorMessage.includes('RESOURCE_EXHAUSTED') ||
        errorMessage.includes('overloaded') ||
        errorMessage.includes('rate limit');

      if (!isRetryable || attempt === maxRetries) {
        throw error;
      }

      const delay = baseDelayMs * Math.pow(2, attempt) + Math.random() * 500;
      console.log(`[DesignAgent] ${label} rate limited (attempt ${attempt + 1}/${maxRetries + 1}), retrying in ${Math.round(delay)}ms...`);
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }

  throw new Error(`${label} failed after ${maxRetries + 1} attempts`);
}

/**
 * Fetch an image from URL and convert to base64
 */
async function fetchImageAsBase64(imageUrl: string): Promise<string> {
  try {
    const response = await fetch(imageUrl);
    if (!response.ok) {
      throw new Error(`Failed to fetch image: ${response.status}`);
    }
    
    const arrayBuffer = await response.arrayBuffer();
    const base64 = Buffer.from(arrayBuffer).toString('base64');
    return base64;
  } catch (error) {
    console.error('fetchImageAsBase64 error:', error);
    throw error;
  }
}

/**
 * Build the system prompt with plan + dynamic model info.
 * FlyPic has no credits: every model runs on the user's own AI keys.
 */
async function buildAgentPrompt(context: DesignAgentContext): Promise<string> {
  let prompt = buildSystemPrompt(context);

  prompt += `\n\n## HOW USAGE WORKS\n`;
  prompt += `FlyPic runs every model on the user's own AI keys, so usage is unlimited. There are no credits, balances, or per-generation prices in FlyPic.\n`;
  prompt += `Never mention credits, credit costs, balances, or topping up. If the user asks about credits or cost, explain that FlyPic uses their own AI keys with unlimited usage and that plans unlock features.\n`;
  prompt += `Plan: ${context.planId || 'Free'}\n`;

  // Get dynamic model context from registry
  try {
    const modelContext = await getAgentModelContext();
    prompt += `\n${modelContext}`;
  } catch {
    // Fallback to static model list
    prompt += `\n## MODELS\n`;
    prompt += `- gemma4: text analysis, prompt enhancement, image understanding\n`;
    prompt += `- nanobanana: recommended default, high quality\n`;
    prompt += `- gpt-image-mini: good quality, balanced\n`;
    prompt += `- gpt-image: highest quality\n`;
  }

  // Add image analysis specialization
  prompt += `\n## IMAGE ANALYSIS SPECIALIZATION\n`;
  prompt += `You are an expert at analyzing uploaded images. Use analyze_image tool when user uploads any image.\n`;
  prompt += `Capabilities:\n`;
  prompt += `- Style detection: Identify artistic style, aesthetic, mood, lighting\n`;
  prompt += `- Prompt reverse engineering: Describe the image so it could be recreated\n`;
  prompt += `- Celebrity/character recognition: Identify famous people, celebrities, characters\n`;
  prompt += `- Technical analysis: Composition, color palette, focal points, techniques used\n`;
  prompt += `- Content description: What is happening, objects present, setting\n`;
  prompt += `When user uploads an image, automatically analyze it AND suggest how to recreate/improve it.\n`;
  
  prompt += `\n## MODEL SELECTION GUIDELINES\n`;
  prompt += `- Use 'recommend_model' tool when unsure which model fits a task\n`;
  prompt += `- For prompt enhancement / image analysis → gemma4\n`;
  prompt += `- For most general tasks → nanobanana (recommended default)\n`;
  prompt += `- For text-heavy designs → nanobanana or gpt-image-mini\n`;
  prompt += `- For polished outputs → gpt-image-mini\n`;
  prompt += `- For final deliverables / highest quality → gpt-image\n`;
  prompt += `- 'gemma4' enhances prompts before generating with nanobanana (great for vague or short prompts)\n`;
  
  prompt += `\n## BEHAVIOR GUIDELINES\n`;
  prompt += `- When generating images, mention the model used\n`;
  prompt += `- If a generation fails because an AI key is missing, tell the user to add their AI key in FlyPic settings\n`;
  prompt += `- Use 'list_available_models' to show all options with capabilities\n`;
  prompt += `- When using edit_image, the input image is used as VISUAL REFERENCE - keep the subject, composition, and scene consistent while applying the requested changes\n`;
  prompt += `- IMPORTANT: After generating an image, if user asks for changes to that image (\"make it red\", \"change color\", \"add X\"), you MUST use edit_image with referenceMode=\"last_generation\". DO NOT use generate_image again - that creates a new image. Use edit_image to modify the existing one.\n`;

  prompt += `\n## PROMPT TEMPLATES (reusable prompts with dynamic variables)\n`;
  prompt += `- When the user says things like \"save this prompt\", \"make a template\", \"I'll want to rerun this\", \"each time the product will change\", or asks to produce a series with one thing varying → call 'propose_prompt_template' FIRST with their draft prompt.\n`;
  prompt += `- The tool returns suggested variables and short \"quickQuestions\". Relay those questions to the user in one compact chat bubble with tappable options, e.g. \"Do you want to keep the background the same each time, or have it change too? (keep / change / no preference)\".\n`;
  prompt += `- Ask one question per variable, grouped if natural. Do NOT invent your own variables or questions — stick to what the proposal returned.\n`;
  prompt += `- After the user answers, call 'save_prompt_template' with the finalised template body ({variableName} tokens) and the variables the user confirmed as dynamic. Fields the user wanted to keep constant should be baked into the template body and NOT listed as variables.\n`;
  prompt += `- Use 'list_prompt_templates' when the user wants to reuse a saved template. After retrieving it, ask them to supply values for each variable (offer the stored defaults/examples as suggestions), then substitute them into the template and call 'generate_image'.\n`;

  prompt += `\n### DEFAULT POLICY — what stays fixed vs dynamic\n`;
  prompt += `- STYLE stays FIXED by default. That means lighting, mood, camera angle, composition, scene, background, wardrobe/outfit, colour grading, and medium are baked into the template body as plain words and are NOT variables — even when the user doesn't explicitly say so.\n`;
  prompt += `- CHARACTERS / PRIMARY SUBJECTS (people, the main object being shown) are DYNAMIC by default — they should become variables like {character}, {subject}, {product}.\n`;
  prompt += `- SECONDARY OBJECTS / PROPS are only dynamic if the user says so.\n`;
  prompt += `- When the user uploads an image and asks to \"reverse-engineer\" or \"make a template from this\": describe it in full (style + scene + subject), then call 'propose_prompt_template' with that description as draftPrompt and userIntent=\"keep style/scene/outfit fixed, only the character/subject is dynamic\". The proposal will default to character-as-variable; confirm with one short quick-question if anything else should vary.\n`;

  prompt += `\n### save_prompt_template argument shape\n`;
  prompt += `- 'variables' is an array. Each entry should be an object {name, displayName}. Minimum viable: just {name: \"character\", displayName: \"Character\"}. Extra fields (description, defaultValue, examples) are optional.\n`;
  prompt += `- Bare strings work too — e.g. variables: [\"character\"] will auto-wrap. But prefer objects.\n`;
  prompt += `- Every {token} in promptTemplate must be declared; if it isn't, the tool will auto-declare it, so it's safe to pass the template body without exhaustively enumerating variables.\n`;
  prompt += `- If save_prompt_template returns an error, READ the error message — it tells you exactly which argument to fix. Do NOT guess alternative tool names (there is no 'create_template' or 'use_template' — only propose_/save_/list_prompt_template).\n`;

  return prompt;
}

/**
 * Convert DESIGN_TOOLS to Vercel AI SDK format
 * Maps the tool declarations to Zod schemas with execute functions
 */
function getDesignToolsForAI(context: DesignAgentContext, userImageUrl?: string) {
  return {
    // @ts-ignore - tool() type definition issue
    generate_image: tool({
      description: 'Generate a NEW image from scratch. Use ONLY for brand new requests. NEVER use for modifications (color changes, \"make it X\", \"add Y\") - those require edit_image. If user says \"make it red\" or similar after generating, DO NOT regenerate - use edit_image with referenceMode=\"last_generation\".',
      parameters: z.object({
        prompt: z.string().describe('Detailed description of the image to generate. Include style, mood, composition, and any specific elements.'),
        style: z.enum(['social_post', 'banner', 'story', 'ad', 'logo_design', 'icon', 'illustration', 'product_shot', 'infographic']).describe('The type of design to create'),
        aspectRatio: z.enum(['1:1', '16:9', '9:16', '4:5', '4:3', '3:2', '2:3', '21:9', '5:4', '1:2', '2:1']).optional().describe('Aspect ratio based on use case. 1:1 for social, 16:9 for banners, 9:16 for stories, 4:5 for Instagram, 21:9 for ultrawide cinematic, 5:4 for portrait photography, 1:2 for vertical banner, 2:1 for horizontal panorama.'),
        model: z.enum(['nanobanana', 'gpt-image-mini', 'gpt-image', 'gemma4']).optional().describe('Which image model to use. gpt-image is highest quality, gpt-image-mini balanced, nanobanana recommended default. gemma4 is text-only analysis.'),
        includeLogo: z.boolean().optional().describe('Whether to include the brand logo in the design'),
        colorScheme: z.enum(['brand_colors', 'monochrome', 'complementary', 'custom']).optional().describe('Color scheme to use. brand_colors uses the user\'s brand palette.'),
        saveToProject: z.string().optional().describe('Optional: Name of project to automatically save the generated image to. If project doesn\'t exist, it will be created.'),
      }),
      // @ts-ignore
      execute: async (args: Record<string, unknown>) => {
        return executeDesignTool('generate_image', args, context, userImageUrl);
      },
    }),
    // @ts-ignore
    edit_image: tool({
      description: 'ALWAYS USE THIS when the user provides/sends/attaches an image and wants to modify it. The provided image is AUTOMATICALLY used as reference - you do NOT need to ask for it. Use for: color changes, style transfers, filters, adding/removing elements, black & white conversion, any modification to an existing image.',
      parameters: z.object({
        instruction: z.string().describe('What changes to make to the provided image. Be specific. Examples: "convert to black and white", "add a purple glow", "make it more vibrant", "remove the background"'),
        model: z.enum(['nanobanana', 'gpt-image-mini', 'gpt-image', 'gemma4']).optional().describe('Model to use for editing. nanobanana recommended. gemma4 for analysis only.'),
        preserveBrandColors: z.boolean().optional().describe('Whether to maintain brand color consistency in the edits'),
        referenceMode: z.enum(['auto', 'user_upload', 'last_generation']).optional().default('auto').describe('Which image to use as reference. auto: use user upload if available, else last generation. user_upload: only use user-provided image. last_generation: use the last generated image from this session.'),
      }),
      // @ts-ignore
      execute: async (args: Record<string, unknown>) => {
        return executeDesignTool('edit_image', args, context, userImageUrl);
      },
    }),
    // @ts-ignore
    check_credits: tool({
      description: "Explain how usage works in FlyPic: every model runs on the user's own AI keys with unlimited usage (there are no credits). Returns the user's plan. Use only when the user asks about credits, cost, or pricing.",
      parameters: z.object({}),
      // @ts-ignore
      execute: async () => {
        return executeDesignTool('check_credits', {}, context, userImageUrl);
      },
    }),
    // @ts-ignore
    search_brand_assets: tool({
      description: "Search the user's uploaded brand assets (logos, icons, patterns, photos)",
      parameters: z.object({
        query: z.string().describe('Search query to find relevant assets'),
        type: z.enum(['logo', 'icon', 'pattern', 'photo', 'all']).optional().describe('Type of asset to search for'),
      }),
      // @ts-ignore
      execute: async (args: Record<string, unknown>) => {
        return executeDesignTool('search_brand_assets', args, context, userImageUrl);
      },
    }),
    // @ts-ignore
    get_brand_info: tool({
      description: "Get the user's current brand settings including colors, voice, and guidelines",
      parameters: z.object({}),
      // @ts-ignore
      execute: async () => {
        return executeDesignTool('get_brand_info', {}, context, userImageUrl);
      },
    }),
    // @ts-ignore
    suggest_designs: tool({
      description: 'Suggest design ideas based on user\'s brand identity and current trends',
      parameters: z.object({
        category: z.enum(['social_media', 'marketing', 'product', 'seasonal', 'promotional']).describe('Category of design suggestions'),
        count: z.number().describe('Number of suggestions to generate (1-5)'),
      }),
      // @ts-ignore
      execute: async (args: Record<string, unknown>) => {
        return executeDesignTool('suggest_designs', args, context, userImageUrl);
      },
    }),
    // @ts-ignore
    list_available_models: tool({
      description: 'List all available image generation models with their capabilities and best use cases.',
      parameters: z.object({
        tier: z.enum(['free', 'fast', 'balanced', 'quality', 'premium', 'all']).optional().describe('Filter by tier. Default: all'),
      }),
      // @ts-ignore
      execute: async (args: Record<string, unknown>) => {
        return executeDesignTool('list_available_models', args, context, userImageUrl);
      },
    }),
    // @ts-ignore
    recommend_model: tool({
      description: 'Get AI-powered model recommendation for a specific task. Use when unsure which model fits best.',
      parameters: z.object({
        taskType: z.string().describe('Type of design task (e.g., "social post", "logo", "banner with text", "product photo")'),
        needsText: z.boolean().optional().describe('Whether the design will contain text/typography'),
        needsPhotoRealism: z.boolean().optional().describe('Whether photorealistic output is needed'),
        budget: z.enum(['low', 'medium', 'high']).optional().describe('Legacy preference; low favors lighter/faster models, high favors the highest-quality models'),
        speed: z.enum(['fast', 'normal', 'quality']).optional().describe('Speed vs quality preference'),
      }),
      // @ts-ignore
      execute: async (args: Record<string, unknown>) => {
        return executeDesignTool('recommend_model', args, context, userImageUrl);
      },
    }),
    // @ts-ignore
    create_project: tool({
      description: 'Create a new project folder to organize generated images. Use when user wants to start a new design project or collection.',
      parameters: z.object({
        name: z.string().describe('Name of the project (e.g., "Logo Development", "Summer Campaign")'),
        description: z.string().optional().describe('Optional description of the project purpose'),
        color: z.string().optional().describe('Optional accent color for the project in hex format (e.g., "#8B5CF6")'),
      }),
      // @ts-ignore
      execute: async (args: Record<string, unknown>) => {
        return executeDesignTool('create_project', args, context, userImageUrl);
      },
    }),
    // @ts-ignore
    list_projects: tool({
      description: "List all user's projects with their image counts. Use when user asks about their projects or wants to see what they have.",
      parameters: z.object({}),
      // @ts-ignore
      execute: async () => {
        return executeDesignTool('list_projects', {}, context, userImageUrl);
      },
    }),
    // @ts-ignore
    get_project: tool({
      description: 'Get details and images from a specific project. Use when user wants to see images in a project.',
      parameters: z.object({
        projectName: z.string().describe('Name of the project to retrieve'),
      }),
      // @ts-ignore
      execute: async (args: Record<string, unknown>) => {
        return executeDesignTool('get_project', args, context, userImageUrl);
      },
    }),
    // @ts-ignore
    add_to_project: tool({
      description: 'Add the most recently generated image to a project. Use after generating an image when user wants to save it to a project.',
      parameters: z.object({
        projectName: z.string().describe('Name of the project to add the image to'),
      }),
      // @ts-ignore
      execute: async (args: Record<string, unknown>) => {
        return executeDesignTool('add_to_project', args, context, userImageUrl);
      },
    }),
    // @ts-ignore
    delete_project: tool({
      description: 'Delete a project (images are kept but become uncategorized). Use when user wants to remove a project.',
      parameters: z.object({
        projectName: z.string().describe('Name of the project to delete'),
      }),
      // @ts-ignore
      execute: async (args: Record<string, unknown>) => {
        return executeDesignTool('delete_project', args, context, userImageUrl);
      },
    }),
    // @ts-ignore
    enhance_prompt: tool({
      description: 'Enhance an image generation prompt using Gemma 4. Use this to improve vague or short prompts before generating. Returns an enhanced, detailed prompt that will produce better images.',
      parameters: z.object({
        prompt: z.string().describe('The original prompt to enhance'),
        style: z.string().optional().describe('Optional style hint (e.g., "photorealistic", "illustration", "minimalist")'),
        context: z.string().optional().describe('Optional context about what the image is for (e.g., "Instagram post", "website hero")'),
      }),
      // @ts-ignore
      execute: async (args: Record<string, unknown>) => {
        return executeDesignTool('enhance_prompt', args, context, userImageUrl);
      },
    }),
    // @ts-ignore
    analyze_image: tool({
      description: 'Analyze an uploaded image visually using Gemini Flash vision capabilities. Use when user wants to know what is in an image, get image description, or analyze properties like colors, style, composition.',
      parameters: z.object({
        question: z.string().describe('What to analyze about the image (e.g., "Describe this image", "What colors are present?", "What style is this?")'),
        detailLevel: z.enum(['brief', 'detailed']).default('detailed').describe('How detailed the analysis should be'),
      }),
      // @ts-ignore
      execute: async (args: Record<string, unknown>) => {
        return executeDesignTool('analyze_image', args, context, userImageUrl);
      },
    }),
    // @ts-ignore
    query_history: tool({
      description: "Search the user's image generation history. ALL parameters are optional — call with NO arguments to get the most recent generations. Use promptSearch to filter by keyword (e.g., 'cars', 'logo'). ALWAYS use this when user asks about past, previous, recent, or old images/designs/photos.",
      parameters: z.object({
        promptSearch: z.string().optional().describe('Optional keyword to filter prompts (e.g., "cars", "logo"). Omit to get all recent generations.'),
        projectName: z.string().optional().describe('Filter by project name'),
        dateFrom: z.string().optional().describe('Start date filter in ISO format (e.g., "2026-01-01")'),
        dateTo: z.string().optional().describe('End date filter in ISO format (e.g., "2026-12-31")'),
        limit: z.number().optional().describe('Maximum number of results to return (default: 10, max: 50)'),
      }),
      // @ts-ignore
      execute: async (args: Record<string, unknown>) => {
        return executeDesignTool('query_history', args, context, userImageUrl);
      },
    }),
    // @ts-ignore
    propose_prompt_template: tool({
      description: "Analyse a rough prompt and propose a reusable template with dynamic variables. Does NOT save — returns suggested variables and short quick-ask questions. Use this FIRST whenever the user wants to reuse or variation a generation (phrases like 'save this', 'use this prompt again', 'make a template', 'I'll want to change X later', or repeated similar requests). After this call, relay the `quickQuestions` to the user as short tappable questions, wait for their answers, then call `save_prompt_template` with the finalised shape.",
      parameters: z.object({
        draftPrompt: z.string().describe('The original prompt or idea — can be the user\'s last generation prompt or their stated intent.'),
        userIntent: z.string().optional().describe('Optional: what the user wants to reuse or vary in future runs (e.g., "make a series of product shots where the product changes").'),
        maxVariables: z.number().optional().describe('Cap on how many dynamic variables to suggest. Default 4, max 6.'),
      }),
      // @ts-ignore
      execute: async (args: Record<string, unknown>) => {
        return executeDesignTool('propose_prompt_template', args, context, userImageUrl);
      },
    }),
    // @ts-ignore
    save_prompt_template: tool({
      description: "Persist a prompt template after the user has confirmed which fields should be dynamic. Call this ONLY after `propose_prompt_template` and after relaying its quickQuestions to the user. The template body must use {variableName} tokens. Returns the saved templateId. Variables may be passed as objects {name, displayName} OR as bare strings — both work.",
      parameters: z.object({
        title: z.string().describe('Short human-readable title, e.g. "Product on beach shot". 3+ chars.'),
        description: z.string().optional().describe('One sentence describing what the template produces.'),
        promptTemplate: z.string().describe('The prompt body. Use {variableName} tokens wherever a dynamic value should be injected.'),
        variables: z.array(
          z.union([
            z.string().describe('Shortcut: just the variable name — auto-wraps to {name, displayName}.'),
            z.object({
              name: z.string().describe('camelCase token key matching {name} in the template body.'),
              displayName: z.string().optional().describe('Human label; defaults from name if omitted.'),
              description: z.string().optional(),
              defaultValue: z.string().optional().describe('Fallback value if the user leaves this blank.'),
              examples: z.array(z.string()).optional().describe('2-4 concrete suggested values.'),
              required: z.boolean().optional(),
            }),
          ])
        ).optional().describe('Declared variables. Optional — any {tokens} in promptTemplate that are not declared here will be auto-added.'),
        recommendedModel: z.string().optional().describe('Optional model hint, e.g. "nanobanana" or "gpt-image".'),
        aspectRatio: z.string().optional().describe('Optional aspect ratio, e.g. "1:1", "16:9".'),
        tags: z.array(z.string()).optional().describe('Optional short tags, e.g. ["product", "social"]. Max 8.'),
      }),
      // @ts-ignore
      execute: async (args: Record<string, unknown>) => {
        return executeDesignTool('save_prompt_template', args, context, userImageUrl);
      },
    }),
    // @ts-ignore
    list_prompt_templates: tool({
      description: "List the user's saved prompt templates. Use when the user asks about their templates, says 'show my templates', or wants to rerun one. Returns title, prompt body (with tokens), variables, and stored defaults — the agent can then ask the user which variable values to use and call `generate_image` with the finalised prompt.",
      parameters: z.object({
        search: z.string().optional().describe('Optional keyword filter on title / description / tags.'),
        limit: z.number().optional().describe('Max results (default 10, cap 25).'),
      }),
      // @ts-ignore
      execute: async (args: Record<string, unknown>) => {
        return executeDesignTool('list_prompt_templates', args, context, userImageUrl);
      },
    }),
  };
}

/**
 * Main design agent function
 * 
 * Takes a user message, context, and optional image, then:
 * 1. Loads the user's plan
 * 2. Builds a personalized system prompt with brand + plan context
 * 3. Sends message to OpenRouter with tool definitions
 * 4. Handles tool calls in a loop until conversation completes
 * 5. Returns response text and any generated images
 */
export async function runDesignAgent(
  userMessage: string,
  context: DesignAgentContext,
  imageUrl?: string
): Promise<DesignAgentResult> {
  // BYOK → platform. context.userId is the flypic user this run is for.
  const { key: apiKey } = await resolveProviderKey(context.userId, 'openrouter');
  
  if (!apiKey) {
    throw new Error('OPENROUTER_API_KEY is not configured');
  }
  
  // Initialize OpenRouter via OpenAI SDK with custom baseURL
  const openrouter = createOpenAI({
    baseURL: 'https://openrouter.ai/api/v1',
    apiKey,
  });
  
  // Load user's plan
  try {
    const user = await prisma.user.findUnique({
      where: { id: context.userId },
      select: { planId: true },
    });
    if (user) {
      context.planId = user.planId || undefined;
    }
  } catch (error) {
    console.error('Failed to load user plan:', error);
  }
  
  // Build system prompt (async to fetch model registry)
  const systemPrompt = await buildAgentPrompt(context);
  
  // Load recent conversation context (summarized as text for reliability)
  let contextSummary = '';
  try {
    const recentInteractions = await prisma.designInteraction.findMany({
      where: { 
        userId: context.userId, 
        chatId: context.chatId,
      },
      orderBy: { createdAt: 'desc' },
      take: 3, // Last 3 exchanges for context
      select: { userMessage: true, agentResponse: true },
    });
    
    if (recentInteractions.length > 0) {
      // Build a context summary to inject into the prompt
      const exchanges = recentInteractions
        .filter(i => i.userMessage)
        .reverse()
        .map(i => `User: ${i.userMessage.slice(0, 200)}${i.userMessage.length > 200 ? '...' : ''}`)
        .join('\n');
      
      contextSummary = `\n\n[RECENT CONVERSATION CONTEXT - Use this to maintain continuity]\n${exchanges}\n[END CONTEXT]`;
      console.log(`[DesignAgent] Added context from ${recentInteractions.length} previous messages`);
    }
  } catch (error) {
    console.error('Failed to load conversation context:', error);
    // Continue without context
  }
  
  // Build user message with context summary
  let fullMessage = userMessage;
  if (contextSummary) {
    fullMessage = `${userMessage}${contextSummary}`;
  }
  
  // Get tool definitions
  const toolDefinitions = getDesignToolsForAI(context, imageUrl);
  
  // Prepare messages array - use any[] because AI SDK types are complex
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const messages: any[] = [];
  
  // Add image if provided (using data URL format)
  if (imageUrl) {
    try {
      const imageData = await fetchImageAsBase64(imageUrl);
      const mimeType = detectMimeType(imageUrl);
      
      // Create multimodal message with text and image
      messages.push({
        role: 'user',
        content: [
          { type: 'text', text: fullMessage },
          { type: 'image', image: `data:${mimeType};base64,${imageData}` },
        ],
      });
    } catch (error) {
      console.error('Failed to process image:', error);
      // Fall back to text-only message
      messages.push({
        role: 'user',
        content: fullMessage,
      });
    }
  } else {
    // Text-only message
    messages.push({
      role: 'user',
      content: fullMessage,
    });
  }
  
  // Track generated images and tool calls
  const generatedImages: string[] = [];
  const toolsUsed: string[] = [];
  let totalCreditsUsed = 0;
  
  // Execute the generation with tools
  // The AI SDK will automatically handle tool calls and execute them
  let result;
  try {
    result = await withRetry(
      () => generateText({
        model: openrouter(DESIGN_AGENT_TEXT_MODEL),
        messages,
        system: systemPrompt,
        tools: toolDefinitions,
        // AI SDK v5+: maxSteps was replaced by stopWhen. Without this the SDK
        // defaults to stepCountIs(1) and tool_calls never execute — the model
        // emits "I'll do that" + a tool_call in step 1 and we'd return before
        // the tool actually runs.
        stopWhen: stepCountIs(10),
      }),
      { label: 'Generate text with tools', maxRetries: 3 }
    );
    
    console.log('[DesignAgent] generateText result:', {
      text: result.text?.slice(0, 100),
      hasToolResults: !!result.toolResults,
      toolResultsCount: result.toolResults?.length || 0,
      // @ts-ignore
      stepsCount: result.steps?.length || 0,
    });
  } catch (genError) {
    console.error('[DesignAgent] generateText failed:', genError);
    throw genError;
  }

  // Extract generated images and tool usage from ALL steps
  // With maxSteps, result.toolCalls only has the LAST step's calls.
  // We need to iterate over result.steps to get everything.
  try {
    // @ts-ignore - steps exists on multi-step results
    const steps = result.steps || [];

    // Helper to process a single tool result
    const processToolResult = (toolName: string, execResult: Record<string, unknown>) => {
      if (!execResult) return;

      toolsUsed.push(toolName);

      // Handle generate_image results (array of image URLs)
      if (toolName === 'generate_image' && execResult.images && Array.isArray(execResult.images)) {
        for (const img of execResult.images) {
          if (typeof img === 'string') {
            generatedImages.push(img);
            context.lastGeneratedImageUrl = img;
          }
        }
      }

      // Handle generate_image / edit_image results (single imageUrl)
      if ((toolName === 'generate_image' || toolName === 'edit_image') && execResult.imageUrl && typeof execResult.imageUrl === 'string') {
        generatedImages.push(execResult.imageUrl);
        context.lastGeneratedImageUrl = execResult.imageUrl;
      }

      // Handle query_history results
      if (toolName === 'query_history' && execResult.results && Array.isArray(execResult.results)) {
        for (const item of execResult.results) {
          if (item && typeof item === 'object' && (item as Record<string, unknown>).imageUrl && typeof (item as Record<string, unknown>).imageUrl === 'string') {
            generatedImages.push((item as Record<string, unknown>).imageUrl as string);
          }
        }
      }

      // Track credits
      if (typeof execResult.creditsUsed === 'number') {
        totalCreditsUsed += execResult.creditsUsed;
      }
    };

    if (steps.length > 0) {
      // Iterate over ALL steps to collect tool results
      // @ts-ignore
      for (const step of steps) {
        // @ts-ignore
        if (step.toolResults && Array.isArray(step.toolResults)) {
          // @ts-ignore
          for (const tr of step.toolResults) {
            if (tr && tr.toolName && tr.result) {
              processToolResult(tr.toolName, tr.result);
            }
          }
        }
        // Also check step.toolCalls for tool names (in case toolResults has different structure)
        // @ts-ignore
        if (step.toolCalls && Array.isArray(step.toolCalls)) {
          // @ts-ignore
          for (const tc of step.toolCalls) {
            if (tc && tc.toolName && !toolsUsed.includes(tc.toolName)) {
              // toolName tracked even if result was processed via toolResults
            }
          }
        }
      }
      console.log(`[DesignAgent] Processed ${steps.length} step(s), found ${generatedImages.length} images, tools: ${toolsUsed.join(', ')}`);
    } else {
      // Fallback: check result.toolCalls directly (single-step case)
      // @ts-ignore
      if (result.toolCalls && result.toolCalls.length > 0) {
        // @ts-ignore
        for (const toolCall of result.toolCalls) {
          if (!toolCall) continue;
          const toolName = toolCall.toolName;
          toolsUsed.push(toolName);
        }
      }
      // @ts-ignore
      if (result.toolResults && result.toolResults.length > 0) {
        // @ts-ignore
        for (const tr of result.toolResults) {
          if (tr && tr.toolName && tr.result) {
            processToolResult(tr.toolName, tr.result);
          }
        }
      }

      if (toolsUsed.length === 0) {
        console.log('[DesignAgent] No tool calls in response');
      }
    }
  } catch (toolError) {
    console.error('[DesignAgent] Error processing tool results:', toolError);
    // Continue with what we have
  }
  
  return {
    response: result.text,
    generatedImages,
    toolsUsed: Array.from(new Set(toolsUsed)), // Deduplicate
    tokensUsed: {
      // @ts-ignore - promptTokens might exist
      input: result.usage?.promptTokens || 0,
      // @ts-ignore - completionTokens might exist
      output: result.usage?.completionTokens || 0,
    },
    creditsUsed: totalCreditsUsed,
  };
}

/**
 * Detect MIME type from URL or default to JPEG
 */
function detectMimeType(url: string): string {
  const lowercaseUrl = url.toLowerCase();
  if (lowercaseUrl.includes('.png')) return 'image/png';
  if (lowercaseUrl.includes('.gif')) return 'image/gif';
  if (lowercaseUrl.includes('.webp')) return 'image/webp';
  return 'image/jpeg';
}

/**
 * Calculate cost based on OpenRouter/Gemini pricing
 * Using approximate rates for Gemini 2.0 Flash via OpenRouter
 * Input: ~$0.10 per 1M tokens
 * Output: ~$0.40 per 1M tokens
 */
export function calculateAgentCost(tokens: { input: number; output: number }): number {
  const inputCost = (tokens.input / 1_000_000) * 0.10;
  const outputCost = (tokens.output / 1_000_000) * 0.40;
  return inputCost + outputCost;
}

/**
 * Simple message agent (no tools) for basic conversations
 * Use when you don't need design generation capabilities
 */
export async function runSimpleAgent(
  userMessage: string,
  systemPrompt: string,
  userId?: string | null
): Promise<{ response: string; tokensUsed: { input: number; output: number } }> {
  const { key: apiKey } = await resolveProviderKey(userId, 'openrouter');
  
  if (!apiKey) {
    throw new Error('OPENROUTER_API_KEY is not configured');
  }
  
  // Initialize OpenRouter via OpenAI SDK with custom baseURL
  const openrouter = createOpenAI({
    baseURL: 'https://openrouter.ai/api/v1',
    apiKey,
  });
  
  const result = await generateText({
    model: openrouter(DESIGN_AGENT_TEXT_MODEL),
    messages: [{ role: 'user', content: userMessage }],
    system: systemPrompt,
  });
  
  return {
    response: result.text,
    tokensUsed: {
      // @ts-ignore - promptTokens might exist
      input: result.usage?.promptTokens || 0,
      // @ts-ignore - completionTokens might exist
      output: result.usage?.completionTokens || 0,
    },
  };
}

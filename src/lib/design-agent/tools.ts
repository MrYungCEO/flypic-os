/**
 * Design Agent Tool Definitions and Executors
 * Tools available for the Gemini-powered design agent
 * 
 * Integrates with FlyPic's full model ecosystem. All models run on the user's own
 * AI keys (unlimited usage) — there are no credits.
 */

import type { DesignAgentContext } from './agent';
import { generateContent } from '@/lib/ai-generation';
import { prisma } from '@/lib/db';
import { chargeForGeneration } from '@/lib/credits/credit-service';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { PLAN_FEATURES, featureLabel, getUserPlan } from '@/lib/plans/features';
import { VOICE_STYLE_DESCRIPTIONS } from './brand-context';
import { 
  modelRegistry, 
  resolveModelId, 
  getModelCost as getRegistryModelCost,
  recommendModelForTask,
  getAgentModelContext,
  getAllImageModels,
  type ModelInfo 
} from './model-registry';
import { generateWithNanoBanana, nanoBananaEdit } from '@/lib/nano-banana-pro';
import { resolveProviderKey } from '@/lib/byok/resolve';

/**
 * Call Gemma 4 via OpenRouter for prompt enhancement
 */
async function callGemma4(systemPrompt: string, userPrompt: string, maxTokens = 512, userId?: string | null): Promise<string> {
  // BYOK → platform
  const { key: apiKey } = await resolveProviderKey(userId, 'openrouter');
  if (!apiKey) throw new Error('OPENROUTER_API_KEY not configured');

  const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: 'google/gemma-4-31b-it',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      max_tokens: maxTokens,
      temperature: 0.7,
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => 'Unknown error');
    throw new Error(`Gemma 4 API error (${response.status}): ${errText}`);
  }

  const data = await response.json();
  return data.choices?.[0]?.message?.content?.trim() || '';
}

/**
 * Tool function declarations for Gemini
 * These define what tools the AI can call
 */
export const DESIGN_TOOLS = [
  {
    name: 'generate_image',
    description: 'Generate a NEW image from scratch. ONLY use when NO image is provided. For creating social posts, banners, ads, logos, promotional graphics from text description. DO NOT USE if user sent/attached/replied to an image - use edit_image instead.',
    parameters: {
      type: 'object',
      properties: {
        prompt: {
          type: 'string',
          description: 'Detailed description of the image to generate. Include style, mood, composition, and any specific elements.',
        },
        style: {
          type: 'string',
          enum: ['social_post', 'banner', 'story', 'ad', 'logo_design', 'icon', 'illustration', 'product_shot', 'infographic'],
          description: 'The type of design to create',
        },
        aspectRatio: {
          type: 'string',
          enum: ['1:1', '16:9', '9:16', '4:5', '4:3', '3:2', '2:3', '21:9', '5:4', '1:2', '2:1'],
          description: 'Aspect ratio based on use case. 1:1 for social, 16:9 for banners, 9:16 for stories, 4:5 for Instagram, 21:9 for ultrawide cinematic, 5:4 for portrait photography, 1:2 for vertical banner, 2:1 for horizontal panorama.',
        },
        model: {
          type: 'string',
          enum: ['nanobanana', 'gpt-image-mini', 'gpt-image'],
          description: 'Which model to use. nanobanana - recommended default. gpt-image-mini - balanced. gpt-image - highest quality.',
        },
        includeLogo: {
          type: 'boolean',
          description: 'Whether to include the brand logo in the design',
        },
        colorScheme: {
          type: 'string',
          enum: ['brand_colors', 'monochrome', 'complementary', 'custom'],
          description: 'Color scheme to use. brand_colors uses the user\'s brand palette.',
        },
        saveToProject: {
          type: 'string',
          description: 'Optional: Name of project to automatically save the generated image to. If project doesn\'t exist, it will be created.',
        },
      },
      required: ['prompt', 'style'],
    },
  },
  {
    name: 'edit_image',
    description: 'REQUIRES an image to work. ONLY use when user has provided/uploaded an image OR references a previously generated image (e.g., " Edit the last image" or " make changes to the yacht photo"). CANNOT work without an image. Use for: color changes, style transfers, filters, adding/removing elements, black & white conversion, aspect ratio changes.',
    parameters: {
      type: 'object',
      properties: {
        instruction: {
          type: 'string',
          description: 'What changes to make to the image. Be specific.',
        },
        aspectRatio: {
          type: 'string',
          enum: ['1:1', '16:9', '9:16', '4:3', '3:4', '4:5', '3:2', '2:3', '21:9', '5:4', '1:2', '2:1'],
          description: 'When user specifies aspect ratio like "make it 9:16"',
        },
        model: {
          type: 'string',
          enum: ['nanobanana', 'gpt-image-mini', 'gpt-image'],
          description: 'Model for editing. Default: nanobanana (fastest, best). Use gpt-image-mini/gpt-image only if user specifically requests.',
        },
        preserveBrandColors: {
          type: 'boolean',
          description: 'Maintain brand color consistency',
        },
        referenceMode: {
          type: 'string',
          enum: ['auto', 'user_upload', 'last_generation'],
          description: 'Which image to edit: auto (user upload or last generation), user_upload (only uploaded), last_generation (only last generated)',
        },
      },
      required: ['instruction'],
    },
  },
  {
    name: 'check_credits',
    description: 'Explain how usage works in FlyPic: every model runs on the user\'s own AI keys with unlimited usage (there are no credits). Returns the user\'s plan. Use only when the user asks about credits, cost, or pricing.',
    parameters: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'search_brand_assets',
    description: 'Search the user\'s uploaded brand assets (logos, icons, patterns, photos)',
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Search query to find relevant assets',
        },
        type: {
          type: 'string',
          enum: ['logo', 'icon', 'pattern', 'photo', 'all'],
          description: 'Type of asset to search for',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'get_brand_info',
    description: 'Get the user\'s current brand settings including colors, voice, and guidelines',
    parameters: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'suggest_designs',
    description: 'Suggest design ideas based on user\'s brand identity and current trends',
    parameters: {
      type: 'object',
      properties: {
        category: {
          type: 'string',
          enum: ['social_media', 'marketing', 'product', 'seasonal', 'promotional'],
          description: 'Category of design suggestions',
        },
        count: {
          type: 'number',
          description: 'Number of suggestions to generate (1-5)',
        },
      },
      required: ['category'],
    },
  },
  {
    name: 'list_available_models',
    description: 'List all available image generation models with their capabilities and best use cases.',
    parameters: {
      type: 'object',
      properties: {
        tier: {
          type: 'string',
          enum: ['free', 'fast', 'balanced', 'quality', 'premium', 'all'],
          description: 'Filter by tier. Default: all',
        },
      },
    },
  },
  {
    name: 'recommend_model',
    description: 'Get AI-powered model recommendation for a specific task. Use when unsure which model fits best.',
    parameters: {
      type: 'object',
      properties: {
        taskType: {
          type: 'string',
          description: 'Type of design task (e.g., "social post", "logo", "banner with text", "product photo")',
        },
        needsText: {
          type: 'boolean',
          description: 'Whether the design will contain text/typography',
        },
        needsPhotoRealism: {
          type: 'boolean', 
          description: 'Whether photorealistic output is needed',
        },
        budget: {
          type: 'string',
          enum: ['low', 'medium', 'high'],
          description: 'Legacy preference; low favors lighter/faster models, high favors the highest-quality models',
        },
        speed: {
          type: 'string',
          enum: ['fast', 'normal', 'quality'],
          description: 'Speed vs quality preference',
        },
      },
      required: ['taskType'],
    },
  },
  // Project Management Tools
  {
    name: 'create_project',
    description: 'Create a new project folder to organize generated images. Use when user wants to start a new design project or collection.',
    parameters: {
      type: 'object',
      properties: {
        name: {
          type: 'string',
          description: 'Name of the project (e.g., "Logo Development", "Summer Campaign")',
        },
        description: {
          type: 'string',
          description: 'Optional description of the project purpose',
        },
        color: {
          type: 'string',
          description: 'Optional accent color for the project in hex format (e.g., "#8B5CF6")',
        },
      },
      required: ['name'],
    },
  },
  {
    name: 'list_projects',
    description: 'List all user\'s projects with their image counts. Use when user asks about their projects or wants to see what they have.',
    parameters: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'get_project',
    description: 'Get details and images from a specific project. Use when user wants to see images in a project.',
    parameters: {
      type: 'object',
      properties: {
        projectName: {
          type: 'string',
          description: 'Name of the project to retrieve',
        },
      },
      required: ['projectName'],
    },
  },
  {
    name: 'add_to_project',
    description: 'Add the most recently generated image to a project. Use after generating an image when user wants to save it to a project.',
    parameters: {
      type: 'object',
      properties: {
        projectName: {
          type: 'string',
          description: 'Name of the project to add the image to',
        },
      },
      required: ['projectName'],
    },
  },
  {
    name: 'delete_project',
    description: 'Delete a project (images are kept but become uncategorized). Use when user wants to remove a project.',
    parameters: {
      type: 'object',
      properties: {
        projectName: {
          type: 'string',
          description: 'Name of the project to delete',
        },
      },
      required: ['projectName'],
    },
  },
  {
    name: 'enhance_prompt',
    description: 'Enhance an image generation prompt using Gemma 4. Use this to improve vague or short prompts before generating. Returns an enhanced, detailed prompt that will produce better images.',
    parameters: {
      type: 'object',
      properties: {
        prompt: {
          type: 'string',
          description: 'The original prompt to enhance',
        },
        style: {
          type: 'string',
          description: 'Optional style hint (e.g., "photorealistic", "illustration", "minimalist")',
        },
        context: {
          type: 'string',
          description: 'Optional context about what the image is for (e.g., "Instagram post", "website hero")',
        },
      },
      required: ['prompt'],
    },
  },
  {
    name: 'analyze_image',
    description: 'Analyze an uploaded image visually using Gemini Flash vision capabilities. Use when user wants to know what is in an image, get image description, or analyze properties like colors, style, composition.',
    parameters: {
      type: 'object',
      properties: {
        question: {
          type: 'string',
          description: 'What to analyze about the image (e.g., "Describe this image", "What colors are present?", "What style is this?")',
        },
        detailLevel: {
          type: 'string',
          enum: ['brief', 'detailed'],
          default: 'detailed',
          description: 'How detailed the analysis should be',
        },
      },
      required: ['question'],
    },
  },
  {
    name: 'query_history',
    description: 'Search the user\'s image generation history. Find past generations by prompt keywords, date range, or project. Use when user asks about previous designs or wants to find old images.',
    parameters: {
      type: 'object',
      properties: {
        promptSearch: {
          type: 'string',
          description: 'Search term to match against generation prompts (partial match)',
        },
        projectName: {
          type: 'string',
          description: 'Filter by project name',
        },
        dateFrom: {
          type: 'string',
          description: 'Start date filter in ISO format (e.g., "2026-01-01")',
        },
        dateTo: {
          type: 'string',
          description: 'End date filter in ISO format (e.g., "2026-12-31")',
        },
        limit: {
          type: 'number',
          description: 'Maximum number of results to return (default: 10, max: 50)',
        },
      },
    },
  },
];

/**
 * Model ID mappings to OpenRouter model identifiers
 * Updated 2026-04: FLUX models no longer on OpenRouter, using Gemini + GPT image models
 */
const MODEL_MAPPINGS: Record<string, string> = {
  // Image models
  'nanobanana': 'google/gemini-3-pro-image-preview',
  // GPT Image models
  'gpt-image': 'openai/gpt-5-image',
  'gpt-image-mini': 'openai/gpt-5-image-mini',
  // Text model (prompt enhancement only)
  'gemma4': 'google/gemma-4-31b-it',
};

/**
 * Legacy relative model weights (not prices — usage is unlimited on the user's own AI keys)
 */
const DEFAULT_MODEL_COSTS: Record<string, number> = {
  'nanobanana': 2,
  'gemini': 2,
  'gemini-flash': 1,
  'gemini-2.5': 2,
  'gpt-image-mini': 3,
  'gpt-image': 10,
  // Ollama / Gemma 4
  'gemma4': 0,
  // Legacy aliases
  'flux-schnell': 1,
  'flux-dev': 2,
  'flux-pro': 10,
  'sdxl': 2,
  'ideogram': 2,
  'recraft': 2,
};

/**
 * Auto-save a generated image to a project (create if doesn't exist)
 */
async function autoSaveToProject(
  userId: string,
  generationId: string,
  imageUrl: string,
  projectName: string
): Promise<{ projectId: string; projectName: string } | undefined> {
  try {
    // Find or create project
    let project = await prisma.project.findFirst({
      where: {
        userId,
        name: { equals: projectName.trim(), mode: 'insensitive' },
      },
    });
    
    if (!project) {
      // Create new project
      project = await prisma.project.create({
        data: {
          userId,
          name: projectName.trim(),
          color: '#8B5CF6', // Default purple
        },
      });
      console.log(`[DesignAgent] Created new project "${project.name}" for auto-save`);
    }
    
    // Link generation to project
    await prisma.generation.update({
      where: { id: generationId },
      data: { projectId: project.id },
    });
    
    // Set as cover if project doesn't have one
    if (!project.coverImage) {
      await prisma.project.update({
        where: { id: project.id },
        data: { coverImage: imageUrl },
      });
    }
    
    console.log(`[DesignAgent] Saved image to project "${project.name}"`);
    return { projectId: project.id, projectName: project.name };
  } catch (error) {
    console.error('[DesignAgent] Auto-save to project failed:', error);
    return undefined;
  }
}

interface ToolResult {
  success: boolean;
  imageUrl?: string;
  error?: string;
  creditsUsed?: number;
  [key: string]: unknown;
}

/**
 * Execute a design tool by name
 */
export async function executeDesignTool(
  toolName: string,
  args: Record<string, unknown>,
  context: DesignAgentContext,
  userImageUrl?: string
): Promise<ToolResult> {
  switch (toolName) {
    case 'generate_image':
      return await generateBrandedImage(args, context);
    
    case 'edit_image':
      return await editImage(args, context, userImageUrl);
    
    case 'check_credits':
      return await checkCredits(context);
    
    case 'search_brand_assets':
      return await searchAssets(args, context);
    
    case 'get_brand_info':
      return { 
        success: true,
        brand: context.brand,
        hasLogo: !!context.brand.logoUrl,
        assetCount: context.assets.length,
      };
    
    case 'suggest_designs':
      return await suggestDesigns(args, context);
    
    case 'list_available_models':
      return await listAvailableModels(args);
    
    case 'recommend_model':
      return await recommendModel(args);
    
    // Project management tools
    case 'create_project':
      return await createProject(args, context);
    
    case 'list_projects':
      return await listProjects(context);
    
    case 'get_project':
      return await getProject(args, context);
    
    case 'add_to_project':
      return await addToProject(args, context);
    
    case 'delete_project':
      return await deleteProject(args, context);

    case 'enhance_prompt':
      return await enhancePromptWithGemma4(args, context.userId);

    case 'analyze_image':
      return await analyzeImage(args, context, userImageUrl);

    case 'query_history':
      return await queryHistory(args, context);

    case 'propose_prompt_template':
      return await proposePromptTemplate(args, context.userId);

    case 'save_prompt_template':
      return await savePromptTemplate(args, context);

    case 'list_prompt_templates':
      return await listPromptTemplates(args, context);

    default:
      return { success: false, error: `Unknown tool: ${toolName}` };
  }
}

// ─── Prompt template tools ────────────────────────────────────────────
//
// Two-phase flow so the agent asks the user *before* committing anything:
//
//   1. propose_prompt_template — reads the user's draft intent, asks Gemma 4
//      to split it into "template body" + "variables" + a short list of
//      quick-question suggestions. Nothing is saved. The agent is expected
//      to turn the `quickQuestions` into short chat questions and wait for
//      the user's reply.
//   2. save_prompt_template — once the user has confirmed what should vary
//      and what should stay fixed, this persists a PromptTemplate row.
//   3. list_prompt_templates — lets the agent retrieve a user's saved
//      templates (needed so templates can actually be reused later).

interface TemplateVariable {
  name: string;            // token key, e.g. "subject" — matches {subject} in the template
  displayName: string;     // human label shown in the quick-ask, e.g. "Product"
  description?: string;
  defaultValue?: string;
  examples?: string[];
  required?: boolean;
}

interface ProposalQuickQuestion {
  variableName: string;
  question: string;        // short yes/no or pick-one question
  suggestions: string[];   // tappable chip suggestions
}

async function proposePromptTemplate(args: Record<string, unknown>, userId?: string): Promise<ToolResult> {
  try {
    const draftPrompt = String(args.draftPrompt || '').trim();
    const userIntent = args.userIntent ? String(args.userIntent).trim() : '';
    const maxVariables = Math.min(6, Math.max(1, Number(args.maxVariables) || 4));

    if (draftPrompt.length < 5) {
      return { success: false, error: 'draftPrompt must be a real prompt (5+ chars)' };
    }

    const system = `You analyse an image-generation prompt and decompose it into a reusable template with variables.

Return ONLY valid minified JSON — no markdown, no commentary — matching this exact shape:

{
  "title": "short human title, 3-6 words",
  "description": "one sentence, 10-18 words",
  "template": "the original prompt with {variableName} tokens substituted in place of the parts that should be dynamic",
  "variables": [
    {
      "name": "camelCaseKey",
      "displayName": "Human readable label",
      "description": "what the variable controls",
      "defaultValue": "sensible default lifted from the original prompt",
      "examples": ["3 concrete alternative values"],
      "required": true
    }
  ],
  "quickQuestions": [
    {
      "variableName": "same as one in variables[]",
      "question": "short tappable-style question asking if the user wants to change this or keep it",
      "suggestions": ["2-4 short chip suggestions including the default"]
    }
  ]
}

Rules:
- Pick at most ${maxVariables} variables.
- DEFAULT POLICY (very important): the aesthetic STYLE stays constant — lighting, mood, composition, camera angle, medium, scene, background, wardrobe/outfit, colour grading should all be baked into the template body as plain words and MUST NOT become variables unless the user explicitly asked to vary them. The DYNAMIC parts are the SUBJECTS: characters / people / primary objects that would logically change from run to run. Variables should almost always be for the who/what, not the how/where.
- NEVER include the brand name, logo, or signature style as a variable unless the user explicitly asked to vary them.
- Variable names: lowercase camelCase, ASCII only, no spaces.
- Every variable must appear in the template as {variableName}.
- quickQuestions must cover every variable.
- Keep questions short — imagine they'll fit in a chat bubble with 2-4 tappable chips.`;

    const userMsg = `Original prompt draft:\n"""\n${draftPrompt}\n"""\n\nUser intent (optional): ${userIntent || '(not provided)'}\n\nReturn the JSON now.`;

    const raw = await callGemma4(system, userMsg, 1200, userId);

    // Strip any accidental code fences and take the first JSON object
    const cleaned = raw
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace < 0 || lastBrace < firstBrace) {
      return { success: false, error: 'AI did not return a JSON proposal. Try a more descriptive draft.' };
    }

    let parsed: any;
    try {
      parsed = JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
    } catch {
      return { success: false, error: 'AI returned malformed JSON. Retry in a second.' };
    }

    const variables: TemplateVariable[] = Array.isArray(parsed?.variables)
      ? parsed.variables
          .filter((v: any) => v && typeof v.name === 'string')
          .slice(0, maxVariables)
          .map((v: any) => ({
            name: String(v.name).replace(/[^a-zA-Z0-9_]/g, '').slice(0, 40) || 'var',
            displayName: String(v.displayName || v.name).slice(0, 60),
            description: v.description ? String(v.description).slice(0, 200) : undefined,
            defaultValue: v.defaultValue ? String(v.defaultValue).slice(0, 200) : undefined,
            examples: Array.isArray(v.examples)
              ? v.examples.slice(0, 6).map((x: any) => String(x).slice(0, 80))
              : undefined,
            required: v.required !== false,
          }))
      : [];

    const variableNames = new Set(variables.map((v) => v.name));
    const quickQuestions: ProposalQuickQuestion[] = Array.isArray(parsed?.quickQuestions)
      ? parsed.quickQuestions
          .filter((q: any) => q && variableNames.has(q.variableName))
          .map((q: any) => ({
            variableName: String(q.variableName),
            question: String(q.question || '').slice(0, 200),
            suggestions: Array.isArray(q.suggestions)
              ? q.suggestions.slice(0, 6).map((s: any) => String(s).slice(0, 80))
              : [],
          }))
      : [];

    return {
      success: true,
      title: String(parsed?.title || 'New prompt template').slice(0, 80),
      description: String(parsed?.description || '').slice(0, 200),
      template: String(parsed?.template || draftPrompt).slice(0, 4000),
      variables,
      quickQuestions,
      // Agent-facing instruction — included as a hint so the model knows what to do next.
      nextStep:
        'Ask the user the quickQuestions one by one (or in a single compact message with tappable options). Once they confirm which variables to keep vs change, call save_prompt_template with the finalized title, template, and variables.',
    };
  } catch (error: any) {
    console.error('[DesignAgent] propose_prompt_template failed:', error);
    return { success: false, error: error?.message || 'Failed to propose template' };
  }
}

async function savePromptTemplate(
  args: Record<string, unknown>,
  context: DesignAgentContext
): Promise<ToolResult> {
  try {
    const title = String(args.title || '').trim().slice(0, 120);
    const description = args.description ? String(args.description).slice(0, 400) : null;
    const promptTemplate = String(args.promptTemplate || '').trim();
    const recommendedModel = args.recommendedModel ? String(args.recommendedModel).slice(0, 80) : null;
    const aspectRatio = args.aspectRatio ? String(args.aspectRatio).slice(0, 10) : null;
    const tags = Array.isArray(args.tags)
      ? (args.tags as unknown[]).map((t) => String(t).slice(0, 40)).filter((t) => t.length > 0).slice(0, 8)
      : [];
    const category = args.category ? String(args.category).slice(0, 40) : 'design-agent';

    if (title.length < 3) return { success: false, error: 'title must be at least 3 characters — pass a short human title (e.g. "Cinematic product on beach")' };
    if (promptTemplate.length < 5) return { success: false, error: 'promptTemplate is too short — pass the full prompt body with {variableName} tokens in place of dynamic parts' };

    // Normalise variables — accept three shapes Gemini tends to emit:
    //   1. Full object: { name, displayName, ... }
    //   2. Bare string:  "character"                (we auto-wrap)
    //   3. {variableName} literal: "{character}"    (strip braces, auto-wrap)
    const rawVars = Array.isArray(args.variables) ? (args.variables as any[]) : [];
    const toTitleCase = (s: string) =>
      s.replace(/([A-Z])/g, ' $1').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim()
        .split(' ').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');

    const variables: TemplateVariable[] = rawVars
      .map((v) => {
        if (typeof v === 'string') {
          const clean = v.replace(/^\{|\}$/g, '').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 40) || 'var';
          return { name: clean, displayName: toTitleCase(clean), required: true };
        }
        if (v && typeof v === 'object' && (typeof v.name === 'string' || typeof v.variableName === 'string')) {
          const rawName = (v.name || v.variableName) as string;
          return {
            name: String(rawName).replace(/^\{|\}$/g, '').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 40) || 'var',
            displayName: String(v.displayName || v.label || v.name || v.variableName).slice(0, 60),
            description: v.description ? String(v.description).slice(0, 200) : undefined,
            defaultValue: v.defaultValue != null ? String(v.defaultValue).slice(0, 200) : (v.default != null ? String(v.default).slice(0, 200) : undefined),
            examples: Array.isArray(v.examples)
              ? v.examples.slice(0, 6).map((x: any) => String(x).slice(0, 80))
              : Array.isArray(v.suggestions)
                ? v.suggestions.slice(0, 6).map((x: any) => String(x).slice(0, 80))
                : undefined,
            required: v.required !== false,
          };
        }
        return null;
      })
      .filter((v): v is TemplateVariable => v !== null)
      .slice(0, 12);

    // Every referenced token in the template body must resolve to a declared variable.
    const tokensInBody = Array.from(promptTemplate.matchAll(/\{([a-zA-Z0-9_]+)\}/g)).map((m) => m[1]);
    const declaredNames = new Set(variables.map((v) => v.name));
    const undeclared = Array.from(new Set(tokensInBody.filter((t) => !declaredNames.has(t))));

    // Be helpful, not strict: if the body has {tokens} but variables is empty,
    // auto-declare them from the tokens rather than rejecting.
    if (undeclared.length > 0) {
      if (variables.length === 0 || variables.every((v) => !tokensInBody.includes(v.name))) {
        for (const tokenName of undeclared) {
          variables.push({
            name: tokenName,
            displayName: toTitleCase(tokenName),
            required: true,
          });
          declaredNames.add(tokenName);
        }
      } else {
        return {
          success: false,
          error: `Template references tokens that aren't declared as variables: ${undeclared.join(', ')}. Either add them to the "variables" array (as {name, displayName} objects, or just pass the names as strings), or remove the {${undeclared[0]}} tokens from promptTemplate.`,
        };
      }
    }

    // If the user declared variables that aren't referenced, warn but don't reject —
    // they might be planning to use them later.
    const orphanVariables = variables.map((v) => v.name).filter((n) => !tokensInBody.includes(n));

    // Rate limit — one user shouldn't spam the table via agent abuse.
    const hourAgo = new Date(Date.now() - 60 * 60 * 1000);
    const recent = await prisma.promptTemplate.count({
      where: { userId: context.userId, createdAt: { gte: hourAgo } },
    });
    if (recent >= 10) {
      return { success: false, error: 'Slow down — you\'ve saved 10 templates in the last hour.' };
    }

    const saved = await prisma.promptTemplate.create({
      data: {
        userId: context.userId,
        title,
        description,
        prompt: promptTemplate,
        variables: variables as unknown as object,
        category,
        tags,
        aspectRatio,
        recommendedModel,
      },
      select: { id: true, title: true, createdAt: true },
    });

    return {
      success: true,
      templateId: saved.id,
      title: saved.title,
      variables,
      variableCount: variables.length,
      tokensInBody: Array.from(new Set(tokensInBody)),
      orphanVariables: orphanVariables.length > 0 ? orphanVariables : undefined,
      createdAt: saved.createdAt.toISOString(),
      message: `Saved "${saved.title}" with ${variables.length} variable${variables.length === 1 ? '' : 's'}. The user can re-run it any time by filling in the dynamic fields.`,
    };
  } catch (error: any) {
    console.error('[DesignAgent] save_prompt_template failed:', error);
    return { success: false, error: error?.message || 'Failed to save template' };
  }
}

async function listPromptTemplates(
  args: Record<string, unknown>,
  context: DesignAgentContext
): Promise<ToolResult> {
  try {
    const search = args.search ? String(args.search).trim() : '';
    const limit = Math.min(25, Math.max(1, Number(args.limit) || 10));

    const where: any = { userId: context.userId };
    if (search) {
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
        { tags: { has: search } },
      ];
    }

    const templates = await prisma.promptTemplate.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: limit,
      select: {
        id: true,
        title: true,
        description: true,
        prompt: true,
        variables: true,
        tags: true,
        aspectRatio: true,
        recommendedModel: true,
        useCount: true,
        createdAt: true,
      },
    });

    return {
      success: true,
      count: templates.length,
      templates: templates.map((t) => ({
        id: t.id,
        title: t.title,
        description: t.description,
        prompt: t.prompt,
        variables: Array.isArray(t.variables) ? t.variables : [],
        tags: t.tags,
        aspectRatio: t.aspectRatio,
        recommendedModel: t.recommendedModel,
        useCount: t.useCount,
        createdAt: t.createdAt.toISOString(),
      })),
    };
  } catch (error: any) {
    console.error('[DesignAgent] list_prompt_templates failed:', error);
    return { success: false, error: error?.message || 'Failed to list templates' };
  }
}

/**
 * `check_credits` tool (name kept so stored conversations keep working).
 * FlyPic has no credits: every model runs on the user's own AI keys, so
 * usage is unlimited. Reports the plan and the features it unlocks.
 */
async function checkCredits(context: DesignAgentContext): Promise<ToolResult> {
  try {
    const user = await prisma.user.findUnique({
      where: { id: context.userId },
      select: { subscriptionStatus: true, role: true },
    });

    if (!user) {
      return { success: false, error: 'User not found' };
    }

    const plan = getUserPlan(user);

    return {
      success: true,
      usage: 'unlimited',
      plan,
      planFeatures: PLAN_FEATURES[plan].map(featureLabel),
      message:
        'FlyPic runs on your own AI keys, so usage is unlimited — there are no credits or balances. Your AI provider bills you directly for what you generate. Plans unlock features, not usage.',
      quickGuide: {
        promptHelp: 'gemma4 (prompt enhancement + image analysis)',
        recommended: 'nanobanana',
        bestQuality: 'gpt-image',
        bestText: 'nanobanana or gpt-image-mini (good text rendering)',
      },
    };
  } catch (error) {
    console.error('checkCredits error:', error);
    return { success: false, error: 'Failed to load plan information' };
  }
}

/**
 * List available models with their capabilities
 */
async function listAvailableModels(args: Record<string, unknown>): Promise<ToolResult> {
  const tierFilter = (args.tier as string) || 'all';
  
  try {
    let models = await getAllImageModels();
    
    // Filter by tier if specified
    if (tierFilter !== 'all') {
      models = models.filter(m => m.tier === tierFilter);
    }

    // Format for agent consumption
    const formattedModels = models.map(m => ({
      id: m.id,
      name: m.name,
      description: m.description,
      tier: m.tier,
      speedRating: m.speedRating,
      qualityRating: m.qualityRating,
      isDefault: m.isDefault,
      capabilities: {
        textRendering: m.capabilities.textRendering,
        photoRealism: m.capabilities.photoRealism,
        logos: m.capabilities.logos,
      },
      bestFor: m.bestFor,
      avoid: m.avoid,
    }));

    // Get context string for quick reference
    const contextString = await getAgentModelContext();

    return {
      success: true,
      models: formattedModels,
      summary: contextString,
      quickReference: {
        promptHelp: 'gemma4 (prompt enhancement & image analysis)',
        fastest: 'gemini-flash, nanobanana',
        bestQuality: 'gpt-image',
        bestText: 'nanobanana or gpt-image-mini (good text rendering)',
        recommended: 'nanobanana',
      },
    };
  } catch (error) {
    console.error('listAvailableModels error:', error);
    return { success: false, error: 'Failed to list models' };
  }
}

/**
 * Recommend best model for a specific task
 */
async function recommendModel(args: Record<string, unknown>): Promise<ToolResult> {
  try {
    const recommendations = await recommendModelForTask({
      type: args.taskType as string,
      needsText: args.needsText as boolean,
      needsPhotoRealism: args.needsPhotoRealism as boolean,
      budget: args.budget as 'low' | 'medium' | 'high',
      speed: args.speed as 'fast' | 'normal' | 'quality',
    });

    const top3 = recommendations.slice(0, 3);

    return {
      success: true,
      recommendations: top3.map((r, i) => ({
        rank: i + 1,
        model: r.model.id,
        name: r.model.name,
        score: r.score,
        reason: r.reason,
        tier: r.model.tier,
      })),
      bestChoice: top3[0] ? {
        model: top3[0].model.id,
        reason: top3[0].reason,
      } : null,
      tip: args.needsText
        ? 'For text-heavy designs, nanobanana and gpt-image-mini have good text rendering.'
        : args.budget === 'low'
        ? 'gemini-flash is fastest. nanobanana offers much better results.'
        : 'nanobanana offers the best balance of quality and speed for most tasks.',
    };
  } catch (error) {
    console.error('recommendModel error:', error);
    return { success: false, error: 'Failed to get recommendations' };
  }
}

/**
 * Generate a branded image using FlyPic's generation system
 */
async function generateBrandedImage(
  args: Record<string, unknown>,
  context: DesignAgentContext
): Promise<ToolResult> {
  const { 
    prompt, 
    style, 
    aspectRatio = '1:1', 
    model = 'nanobanana',
    includeLogo, 
    colorScheme = 'brand_colors',
    saveToProject 
  } = args as {
    prompt: string;
    style: string;
    aspectRatio?: string;
    model?: string;
    includeLogo?: boolean;
    colorScheme?: string;
    saveToProject?: string;
  };

  // Aspect ratio to resolution mapping
  const ASPECT_RATIO_RESOLUTIONS: Record<string, { width: number; height: number }> = {
    '1:1': { width: 1024, height: 1024 },
    '16:9': { width: 1024, height: 576 },
    '9:16': { width: 576, height: 1024 },
    '4:5': { width: 800, height: 1000 },
    '4:3': { width: 1024, height: 768 },
    '3:2': { width: 1024, height: 683 },
    '2:3': { width: 683, height: 1024 },
    '21:9': { width: 1024, height: 439 },
    '5:4': { width: 1000, height: 800 },
    '1:2': { width: 512, height: 1024 },
    '2:1': { width: 1024, height: 512 },
  };

  // Resolve model ID using the new registry
  const modelId = await resolveModelId(model);
  
  // No credit pre-check: every model runs on the user's own AI key (unlimited).
  // Text-to-image here runs through OpenRouter.
  void (await resolveProviderKey(context.userId, 'openrouter')).source;
  
  // Build enhanced prompt with brand context
  let enhancedPrompt = prompt;
  
  // Add style-specific enhancements
  const styleEnhancements: Record<string, string> = {
    social_post: 'Social media graphic, eye-catching, optimized for engagement.',
    banner: 'Wide banner format, impactful, clear messaging.',
    story: 'Vertical story format, mobile-optimized, engaging.',
    ad: 'Advertisement design, persuasive, call-to-action focused.',
    logo_design: 'Logo design, memorable, scalable, professional.',
    icon: 'Icon design, simple, recognizable, clean.',
    illustration: 'Custom illustration, artistic, unique style.',
    product_shot: 'Product photography style, clean background, professional lighting.',
    infographic: 'Information graphic, clear hierarchy, data visualization.',
  };
  
  if (style && styleEnhancements[style]) {
    enhancedPrompt += ` ${styleEnhancements[style]}`;
  }
  
  // Add brand colors if requested
  if (colorScheme === 'brand_colors' && context.brand.brandColors) {
    const { primary, secondary, accent } = context.brand.brandColors;
    enhancedPrompt += ` Use these brand colors harmoniously: primary ${primary}, secondary ${secondary}, accent ${accent}.`;
  } else if (colorScheme === 'monochrome') {
    const primary = context.brand.brandColors?.primary || '#6366F1';
    enhancedPrompt += ` Monochrome design using shades of ${primary}.`;
  }
  
  // Add brand voice styling (affects aesthetic, not text)
  if (context.brand.brandVoice && VOICE_STYLE_DESCRIPTIONS[context.brand.brandVoice]) {
    enhancedPrompt += ` Style: ${VOICE_STYLE_DESCRIPTIONS[context.brand.brandVoice]}`;
  }
  
  // NOTE: Do NOT auto-add brand name to prompt - it causes unwanted text in images
  // Brand name should only be included when user explicitly requests it
  
  try {
    // Check if using Gemma 4 (text-only, use for prompt enhancement then fallback to nanobanana)
    if (model === 'gemma4') {
      // Gemma 4 can't generate images directly - use it to enhance the prompt, then generate with nanobanana
      try {
        const enhanced = await callGemma4(
          'You are an expert image prompt engineer. Enhance the following image generation prompt to be more detailed and vivid. Return ONLY the enhanced prompt, no explanation.',
          enhancedPrompt,
          512,
          context.userId,
        );
        if (enhanced) {
          enhancedPrompt = enhanced;
          console.log('[DesignAgent] Gemma 4 enhanced prompt:', enhancedPrompt.slice(0, 100));
        }
      } catch (error) {
        console.error('[DesignAgent] Gemma 4 prompt enhancement failed, falling back:', error);
      }

      // Generate the image with nanobanana using the (possibly enhanced) prompt
      const result = await generateWithNanoBanana({
        prompt: enhancedPrompt,
        aspectRatio: aspectRatio as '1:1' | '3:4' | '4:3' | '9:16' | '16:9',
        resolution: '4K',
      }, context.userId);

      if (result.success && result.imageUrl) {
        const chargeResult = await chargeForGeneration(context.userId, {
          modelId: 'nanobanana',
          type: 'image',
          count: 1,
          context: {
            prompt: enhancedPrompt,
            style,
            aspectRatio,
            source: 'design_agent_gemma4',
          },
          keySource: result.keySource,
        });

        const generation = await prisma.generation.create({
          data: {
            userId: context.userId,
            prompt: enhancedPrompt,
            imageUrl: result.imageUrl,
            keySource: result.keySource,
          },
        });

        let projectInfo: { projectId: string; projectName: string } | undefined;
        if (saveToProject) {
          projectInfo = await autoSaveToProject(context.userId, generation.id, result.imageUrl, saveToProject);
        }

        return {
          success: true,
          imageUrl: result.imageUrl,
          prompt: enhancedPrompt,
          style,
          aspectRatio,
          modelUsed: 'gemma4 + nanobanana',
          creditsUsed: 0,
          savedToProject: projectInfo?.projectName,
          message: projectInfo
            ? `Prompt enhanced by Gemma 4, image generated with Nano Banana Pro and saved to "${projectInfo.projectName}".`
            : `Prompt enhanced by Gemma 4, image generated with Nano Banana Pro.`,
        };
      }

      return {
        success: false,
        error: result.error || 'Image generation failed (Gemma 4 + Nano Banana)',
      };
    }

    // Check if using Nano Banana Pro (nanobanana or gemini)
    const isNanoBanana = model === 'nanobanana' || model === 'gemini';

    if (isNanoBanana) {
      // Use dedicated Nano Banana Pro service
      const result = await generateWithNanoBanana({
        prompt: enhancedPrompt,
        aspectRatio: aspectRatio as '1:1' | '3:4' | '4:3' | '9:16' | '16:9',
        resolution: '4K',
      }, context.userId);
      
      if (result.success && result.imageUrl) {
        // Usage bookkeeping (no credits are charged — BYOK)
        const chargeResult = await chargeForGeneration(context.userId, {
          modelId: 'nanobanana',
          type: 'image',
          count: 1,
          context: {
            prompt: enhancedPrompt,
            style,
            aspectRatio,
            source: 'design_agent',
          },
          keySource: result.keySource,
        });

        if (!chargeResult.success) {
          // Generation succeeded but usage logging failed - log but don't fail
          console.error('[DesignAgent] Usage logging failed after generation:', chargeResult.error);
        }
        
        // Log generation
        const generation = await prisma.generation.create({
          data: {
            userId: context.userId,
            prompt: enhancedPrompt,
            imageUrl: result.imageUrl,
            keySource: result.keySource,
          },
        });
        
        // Auto-save to project if specified
        let projectInfo: { projectId: string; projectName: string } | undefined;
        if (saveToProject) {
          projectInfo = await autoSaveToProject(context.userId, generation.id, result.imageUrl, saveToProject);
        }
        
        return {
          success: true,
          imageUrl: result.imageUrl,
          prompt: enhancedPrompt,
          style,
          aspectRatio,
          modelUsed: 'nanobanana',
          creditsUsed: 0,
          savedToProject: projectInfo?.projectName,
          message: projectInfo 
            ? `Generated ${style} image using Nano Banana Pro and saved to "${projectInfo.projectName}".`
            : `Generated ${style} image using Nano Banana Pro.`,
        };
      }
      
      return {
        success: false,
        error: result.error || 'Nano Banana Pro generation failed',
      };
    }
    
    // Use FlyPic's existing generation infrastructure for other models
    // This handles job logging, everything
    const result = await generateContent(context.userId, '', {
      action: 'generate',
      prompt: enhancedPrompt,
      model: modelId,
      aspectRatio: aspectRatio as string,
    });
    
    if (result.success && result.imageUrl) {
      // Auto-save to project if specified
      let projectInfo: { projectId: string; projectName: string } | undefined;
      if (saveToProject) {
        // Create a generation record for tracking (if not already created by generateContent)
        const generation = await prisma.generation.findFirst({
          where: { userId: context.userId, imageUrl: result.imageUrl },
          orderBy: { createdAt: 'desc' },
        });
        
        if (generation) {
          projectInfo = await autoSaveToProject(context.userId, generation.id, result.imageUrl, saveToProject);
        }
      }
      
      return {
        success: true,
        imageUrl: result.imageUrl,
        prompt: enhancedPrompt,
        style,
        aspectRatio,
        modelUsed: model,
        creditsUsed: 0,
        savedToProject: projectInfo?.projectName,
        message: projectInfo
          ? `Generated ${style} image using ${model} and saved to "${projectInfo.projectName}".`
          : `Generated ${style} image using ${model}.`,
      };
    }
    
    return { 
      success: false, 
      error: result.error || 'Image generation failed' 
    };
  } catch (error) {
    console.error('generateBrandedImage error:', error);
    return { 
      success: false, 
      error: error instanceof Error ? error.message : 'Image generation failed' 
    };
  }
}

/**
 * Edit an existing image based on instructions
 */
async function editImage(
  args: Record<string, unknown>,
  context: DesignAgentContext,
  userImageUrl?: string
): Promise<ToolResult> {
  const { instruction, model = 'nanobanana', preserveBrandColors, referenceMode = 'auto', aspectRatio } = args as {
    instruction: string;
    model?: string;
    preserveBrandColors?: boolean;
    referenceMode?: 'auto' | 'user_upload' | 'last_generation';
    aspectRatio?: string;
  };

  // Resolve which image to use based on referenceMode
  let imageToEdit = userImageUrl;

  if (referenceMode === 'last_generation' && context.lastGeneratedImageUrl) {
    imageToEdit = context.lastGeneratedImageUrl;
  } else if (referenceMode === 'auto') {
    // Prefer user upload, fall back to last generation
    imageToEdit = userImageUrl || context.lastGeneratedImageUrl;
  } else if (referenceMode === 'user_upload') {
    imageToEdit = userImageUrl;
  }

  if (!imageToEdit) {
    return {
      success: false,
      error: 'No image provided to edit. Please send an image or generate one first.'
    };
  }

  const modelId = MODEL_MAPPINGS[model] || model;
  
  // No credit pre-check: every model runs on the user's own AI key (unlimited).
  // Nano Banana edits run on a Gemini key, everything else on OpenRouter.
  void (await resolveProviderKey(context.userId, model === 'nanobanana' ? 'nano_banana' : 'openrouter')).source;
  
  let editPrompt = instruction;
  
  // Add consistency guidance to keep the subject/scene stable
  editPrompt = `[Using the provided image as reference - keep the same subject, vehicle, person, or object, but apply these changes: ${instruction}]`;
  
  // Add brand color preservation instructions
  if (preserveBrandColors && context.brand.brandColors) {
    const { primary, secondary, accent } = context.brand.brandColors;
    editPrompt += ` Maintain brand color consistency using: ${primary}, ${secondary}, ${accent}.`;
  }
  
  try {
    // Check if using Nano Banana Pro
    const isNanoBanana = model === 'nanobanana';

    if (isNanoBanana) {
      // Use Nano Banana Pro for editing
      const result = await nanoBananaEdit(editPrompt, imageToEdit, context.userId, aspectRatio);
      
      if (result.success && result.imageUrl) {
        // Usage bookkeeping (no credits are charged — BYOK)
        const chargeResult = await chargeForGeneration(context.userId, {
          modelId: 'nanobanana',
          type: 'edit',
          count: 1,
          context: {
            instruction: editPrompt,
            source: 'design_agent',
            action: 'edit_image',
          },
          keySource: result.keySource,
        });

        if (!chargeResult.success) {
          console.error('[DesignAgent] Usage logging failed after edit:', chargeResult.error);
        }
        
        return {
          success: true,
          imageUrl: result.imageUrl,
          instruction: editPrompt,
          modelUsed: 'nanobanana',
          creditsUsed: 0,
          message: 'Image edited with Nano Banana Pro.',
        };
      }
      
      return {
        success: false,
        error: result.error || 'Nano Banana Pro editing failed',
      };
    }
    
    // Use standard generation for other models
    const result = await generateContent(context.userId, '', {
      action: 'edit',
      prompt: editPrompt,
      model: modelId,
      image: imageToEdit,
      aspectRatio,
    });
    
    if (result.success && result.imageUrl) {
      return {
        success: true,
        imageUrl: result.imageUrl,
        instruction: editPrompt,
        modelUsed: model,
        creditsUsed: 0,
        message: 'Image edited successfully.',
      };
    }
    
    return { 
      success: false, 
      error: result.error || 'Image editing failed' 
    };
  } catch (error) {
    console.error('editImage error:', error);
    return { 
      success: false, 
      error: error instanceof Error ? error.message : 'Image editing failed' 
    };
  }
}

/**
 * Search user's brand assets
 */
async function searchAssets(
  args: Record<string, unknown>,
  context: DesignAgentContext
): Promise<ToolResult> {
  const { query, type = 'all' } = args as {
    query: string;
    type?: string;
  };
  
  // Filter assets based on query and type
  const filteredAssets = context.assets.filter(asset => {
    const matchesType = type === 'all' || asset.type.toLowerCase() === type.toLowerCase();
    const matchesQuery = asset.name.toLowerCase().includes(query.toLowerCase()) ||
                        asset.type.toLowerCase().includes(query.toLowerCase());
    return matchesType && matchesQuery;
  });
  
  if (filteredAssets.length === 0) {
    return {
      success: true,
      assets: [],
      message: `No ${type === 'all' ? '' : type + ' '}assets found matching "${query}".`,
    };
  }
  
  return {
    success: true,
    assets: filteredAssets,
    message: `Found ${filteredAssets.length} asset(s) matching your search.`,
  };
}

/**
 * Suggest design ideas based on brand and trends
 */
async function suggestDesigns(
  args: Record<string, unknown>,
  context: DesignAgentContext
): Promise<ToolResult> {
  const { category, count = 3 } = args as {
    category: string;
    count?: number;
  };
  
  const suggestionCount = Math.min(Math.max(count, 1), 5);
  
  // Category-specific suggestion templates
  const suggestions: Record<string, string[]> = {
    social_media: [
      'Engaging quote post with brand colors and clean typography',
      'Product showcase carousel with lifestyle imagery',
      'Behind-the-scenes story content with authentic feel',
      'User testimonial graphic with customer photo',
      'Trending hashtag participation post',
    ],
    marketing: [
      'Email header banner with clear CTA',
      'Lead magnet cover design',
      'Promotional flyer with special offer',
      'Brand announcement graphic',
      'Newsletter visual with key highlights',
    ],
    product: [
      'Product hero shot with clean background',
      'Feature comparison infographic',
      'Unboxing preview visual',
      'Product specifications card',
      'Customer review showcase',
    ],
    seasonal: [
      'Holiday-themed promotional banner',
      'Seasonal sale announcement',
      'New season collection preview',
      'Special occasion greeting',
      'Limited-time offer countdown',
    ],
    promotional: [
      'Flash sale announcement graphic',
      'Discount code promotional post',
      'Bundle deal showcase',
      'Referral program visual',
      'Loyalty rewards announcement',
    ],
  };
  
  const categorySuggestions = suggestions[category] || suggestions.social_media;
  const selectedSuggestions = categorySuggestions.slice(0, suggestionCount);
  
  // Enhance suggestions with brand context
  const brandEnhanced = selectedSuggestions.map(suggestion => {
    let enhanced = suggestion;
    if (context.brand.brandName) {
      enhanced += ` for ${context.brand.brandName}`;
    }
    if (context.brand.brandVoice) {
      enhanced += ` in a ${context.brand.brandVoice} style`;
    }
    return enhanced;
  });
  
  return {
    success: true,
    category,
    suggestions: brandEnhanced,
    message: `Here are ${suggestionCount} design ideas for ${category}:`,
  };
}

/**
 * Create a new project for organizing images
 */
async function createProject(
  args: Record<string, unknown>,
  context: DesignAgentContext
): Promise<ToolResult> {
  const { name, description, color } = args as {
    name: string;
    description?: string;
    color?: string;
  };

  if (!name || name.trim().length === 0) {
    return { success: false, error: 'Project name is required' };
  }

  try {
    // Check if project with same name exists
    const existing = await prisma.project.findFirst({
      where: {
        userId: context.userId,
        name: { equals: name.trim(), mode: 'insensitive' },
      },
    });

    if (existing) {
      return { 
        success: false, 
        error: `A project named "${name}" already exists. Choose a different name or add to the existing project.`,
      };
    }

    const project = await prisma.project.create({
      data: {
        userId: context.userId,
        name: name.trim(),
        description: description?.trim(),
        color: color || '#8B5CF6',
      },
    });

    return {
      success: true,
      projectId: project.id,
      projectName: project.name,
      message: `Created new project "${project.name}". You can now generate images and add them to this project!`,
    };
  } catch (error) {
    console.error('createProject error:', error);
    return { success: false, error: 'Failed to create project' };
  }
}

/**
 * List all user's projects
 */
async function listProjects(context: DesignAgentContext): Promise<ToolResult> {
  try {
    const projects = await prisma.project.findMany({
      where: { userId: context.userId },
      orderBy: { updatedAt: 'desc' },
      include: {
        _count: { select: { generations: true } },
      },
    });

    if (projects.length === 0) {
      return {
        success: true,
        projects: [],
        message: 'You don\'t have any projects yet. Would you like me to create one?',
      };
    }

    const projectList = projects.map(p => ({
      id: p.id,
      name: p.name,
      description: p.description,
      imageCount: p._count.generations,
      color: p.color,
      createdAt: p.createdAt,
    }));

    return {
      success: true,
      projects: projectList,
      totalProjects: projects.length,
      message: `You have ${projects.length} project(s).`,
    };
  } catch (error) {
    console.error('listProjects error:', error);
    return { success: false, error: 'Failed to list projects' };
  }
}

/**
 * Get project details and images
 */
async function getProject(
  args: Record<string, unknown>,
  context: DesignAgentContext
): Promise<ToolResult> {
  const { projectName } = args as { projectName: string };

  try {
    const project = await prisma.project.findFirst({
      where: {
        userId: context.userId,
        name: { equals: projectName.trim(), mode: 'insensitive' },
      },
      include: {
        generations: {
          orderBy: { createdAt: 'desc' },
          take: 10,
          select: {
            id: true,
            prompt: true,
            imageUrl: true,
            createdAt: true,
          },
        },
        _count: { select: { generations: true } },
      },
    });

    if (!project) {
      return { 
        success: false, 
        error: `Project "${projectName}" not found. Use list_projects to see your projects.`,
      };
    }

    return {
      success: true,
      project: {
        id: project.id,
        name: project.name,
        description: project.description,
        color: project.color,
        totalImages: project._count.generations,
        recentImages: project.generations.map(g => ({
          id: g.id,
          prompt: g.prompt,
          imageUrl: g.imageUrl,
          createdAt: g.createdAt,
        })),
      },
      message: `Project "${project.name}" has ${project._count.generations} image(s).`,
    };
  } catch (error) {
    console.error('getProject error:', error);
    return { success: false, error: 'Failed to get project' };
  }
}

/**
 * Add most recent generation to a project
 */
async function addToProject(
  args: Record<string, unknown>,
  context: DesignAgentContext
): Promise<ToolResult> {
  const { projectName } = args as { projectName: string };

  try {
    // Find the project
    const project = await prisma.project.findFirst({
      where: {
        userId: context.userId,
        name: { equals: projectName.trim(), mode: 'insensitive' },
      },
    });

    if (!project) {
      return { 
        success: false, 
        error: `Project "${projectName}" not found. Create it first with create_project.`,
      };
    }

    // Find most recent generation without a project
    const recentGen = await prisma.generation.findFirst({
      where: {
        userId: context.userId,
        projectId: null,
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!recentGen) {
      return {
        success: false,
        error: 'No recent unassigned images found. Generate an image first, then add it to a project.',
      };
    }

    // Update generation with project ID
    await prisma.generation.update({
      where: { id: recentGen.id },
      data: { 
        projectId: project.id,
      },
    });

    // Update project cover if it doesn't have one
    if (!project.coverImage) {
      await prisma.project.update({
        where: { id: project.id },
        data: { coverImage: recentGen.imageUrl },
      });
    }

    return {
      success: true,
      message: `Added your latest image to "${project.name}"!`,
      projectId: project.id,
      generationId: recentGen.id,
    };
  } catch (error) {
    console.error('addToProject error:', error);
    return { success: false, error: 'Failed to add image to project' };
  }
}

/**
 * Delete a project (keeps images as uncategorized)
 */
async function deleteProject(
  args: Record<string, unknown>,
  context: DesignAgentContext
): Promise<ToolResult> {
  const { projectName } = args as { projectName: string };

  try {
    const project = await prisma.project.findFirst({
      where: {
        userId: context.userId,
        name: { equals: projectName.trim(), mode: 'insensitive' },
      },
      include: { _count: { select: { generations: true } } },
    });

    if (!project) {
      return { 
        success: false, 
        error: `Project "${projectName}" not found.`,
      };
    }

    // Unlink all generations from this project
    await prisma.generation.updateMany({
      where: { projectId: project.id },
      data: { projectId: null },
    });

    // Delete the project
    await prisma.project.delete({
      where: { id: project.id },
    });

    return {
      success: true,
      message: `Deleted project "${project.name}". ${project._count.generations} image(s) are now uncategorized.`,
    };
  } catch (error) {
    console.error('deleteProject error:', error);
    return { success: false, error: 'Failed to delete project' };
  }
}

/**
 * Enhance a prompt using Gemma 4 via OpenRouter
 * Useful for improving vague prompts before image generation
 */
async function enhancePromptWithGemma4(args: Record<string, unknown>, userId?: string): Promise<ToolResult> {
  const prompt = args.prompt as string;
  const style = args.style as string | undefined;
  const context = args.context as string | undefined;

  if (!prompt) {
    return { success: false, error: 'No prompt provided' };
  }

  try {
    let systemContent = 'You are an expert image prompt engineer. Enhance the following image generation prompt to be more detailed, vivid, and effective for AI image generation. Add specific details about composition, lighting, style, colors, and mood. Return ONLY the enhanced prompt, no explanation or preamble.';

    if (style) {
      systemContent += ` The desired style is: ${style}.`;
    }
    if (context) {
      systemContent += ` The image is for: ${context}.`;
    }

    const enhanced = await callGemma4(systemContent, prompt, 512, userId);

    if (!enhanced) {
      return { success: false, error: 'Gemma 4 returned empty response' };
    }

    return {
      success: true,
      originalPrompt: prompt,
      enhancedPrompt: enhanced,
      creditsUsed: 0,
      message: 'Prompt enhanced by Gemma 4. Use the enhanced prompt with generate_image for best results.',
    };
  } catch (error) {
    console.error('enhancePromptWithGemma4 error:', error);
    return {
      success: false,
      error: `Gemma 4 prompt enhancement failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
    };
  }
}

/**
 * Analyze an image using Gemini Flash vision capabilities
 */
async function analyzeImage(
  args: Record<string, unknown>,
  context: DesignAgentContext,
  userImageUrl?: string
): Promise<ToolResult> {
  const { question, detailLevel = 'detailed' } = args as {
    question: string;
    detailLevel?: string;
  };

  if (!userImageUrl && context.assets.length === 0) {
    return {
      success: false,
      error: 'No image provided for analysis. Please send an image first.',
    };
  }

  // Use user provided image or most recent asset
  const imageUrl = userImageUrl || context.assets[0]?.url;

  try {
    const genAI = new GoogleGenerativeAI((await resolveProviderKey(context.userId, 'gemini')).key ?? '');
    const model = genAI.getGenerativeModel({
      model: detailLevel === 'detailed' ? 'gemini-2.0-flash-exp' : 'gemini-1.5-flash',
    });

    // Fetch and convert image to base64
    const imageResponse = await fetch(imageUrl!);
    const imageBuffer = await imageResponse.arrayBuffer();
    const base64Image = Buffer.from(imageBuffer).toString('base64');
    const mimeType = imageResponse.headers.get('content-type') || 'image/jpeg';

    const result = await model.generateContent([
      {
        inlineData: {
          mimeType,
          data: base64Image,
        },
      },
      question,
    ]);

    const analysis = result.response.text();

    return {
      success: true,
      analysis,
      question,
      imageUrl,
      creditsUsed: 0,
      message: analysis,
    };
  } catch (error) {
    console.error('analyzeImage error:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Image analysis failed',
    };
  }
}

/**
 * Query user's image generation history with filters
 */
async function queryHistory(
  args: Record<string, unknown>,
  context: DesignAgentContext
): Promise<ToolResult> {
  const {
    promptSearch,
    projectName,
    dateFrom,
    dateTo,
    limit: resultLimit = 10,
  } = args as {
    promptSearch?: string;
    projectName?: string;
    dateFrom?: string;
    dateTo?: string;
    limit?: number;
  };

  const take = Math.min(Math.max(resultLimit, 1), 50);

  try {
    // Build Prisma where clause
    const where: Record<string, unknown> = { userId: context.userId };

    if (promptSearch) {
      where.prompt = { contains: promptSearch, mode: 'insensitive' };
    }

    if (dateFrom || dateTo) {
      const createdAt: Record<string, Date> = {};
      if (dateFrom) createdAt.gte = new Date(dateFrom);
      if (dateTo) createdAt.lte = new Date(dateTo);
      where.createdAt = createdAt;
    }

    if (projectName) {
      where.project = {
        name: { equals: projectName.trim(), mode: 'insensitive' },
      };
    }

    const generations = await prisma.generation.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take,
      select: {
        imageUrl: true,
        prompt: true,
        createdAt: true,
        project: { select: { name: true } },
      },
    });

    if (generations.length === 0) {
      return {
        success: true,
        results: [],
        message: 'No matching generations found.',
      };
    }

    const results = generations.map(g => ({
      imageUrl: g.imageUrl,
      prompt: g.prompt,
      projectName: g.project?.name || null,
      createdAt: g.createdAt,
    }));

    return {
      success: true,
      results,
      count: results.length,
      message: `Found ${results.length} generation(s) matching your query.`,
    };
  } catch (error) {
    console.error('queryHistory error:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to query history',
    };
  }
}

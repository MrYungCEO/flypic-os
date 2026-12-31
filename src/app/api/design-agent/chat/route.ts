import { streamText, tool, convertToModelMessages, stepCountIs, type ModelMessage, type TextPart, type FilePart } from 'ai';
import { createOpenRouter } from '@openrouter/ai-sdk-provider';
import { z } from 'zod';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';
import { saveInteraction, saveUserMessage } from '@/lib/design-agent/history-service';
import { executeDesignTool } from '@/lib/design-agent/tools';
import {
  getOrCreateActiveSession,
  updateSessionStats,
  maybeSetSessionTitle
} from '@/lib/design-agent/session-service';
import { chargeForGeneration, getUserCredits, deductCredits } from '@/lib/credits/credit-service';
import { getAllModelPricing } from '@/lib/credits/model-pricing';
import { PLAN_FEATURES, featureLabel, getUserPlan } from '@/lib/plans/features';
import { maybeActivateReferral } from '@/lib/referral/activate';
import { generateContent } from '@/lib/ai-generation';
import { getSystemPrompt } from '@/lib/system-prompts';
import { sanitizeProviderError } from '@/lib/errors';
import { resolveProviderKey } from '@/lib/byok/resolve';
import { PROVIDER_SETUP_STATUS, providerSetupPayload } from '@/lib/byok/policy';

export const maxDuration = 120;


// Map friendly model IDs to OpenRouter model IDs
// DeepSeek V3.2 is primary — excellent tool calling, no content restrictions, very cheap
const MODEL_ID_MAP: Record<string, string> = {
    'deepseek': 'deepseek/deepseek-v3.2',
    'kimi': 'moonshotai/kimi-k2.5',
    'kimi2.5': 'moonshotai/kimi-k2.5',
    'gemma4': 'google/gemma-4-31b-it',
    'ollama/gemma4': 'google/gemma-4-31b-it',
    'claude': 'anthropic/claude-sonnet-4-20250514',
    'gpt4.1': 'openai/gpt-4.1-mini',
    'qwen': 'qwen/qwen3.6-plus',
    'default': 'deepseek/deepseek-v3.2',
};

// Helper to detect preference signals in messages
function detectPreferences(message: string): { styles: string[]; colors: string[]; moods: string[] } {
    const lowerMessage = message.toLowerCase();
    const detected: { styles: string[]; colors: string[]; moods: string[] } = {
        styles: [],
        colors: [],
        moods: [],
    };

    const stylePatterns: Record<string, string[]> = {
        minimalist: ['minimalist', 'minimal', 'simple', 'clean'],
        bold: ['bold', 'vibrant', 'striking', 'dramatic'],
        modern: ['modern', 'contemporary', 'sleek', 'futuristic'],
        vintage: ['vintage', 'retro', 'nostalgic', 'classic'],
        elegant: ['elegant', 'sophisticated', 'luxurious', 'refined'],
        playful: ['playful', 'fun', 'whimsical', 'colorful'],
    };

    for (const [style, patterns] of Object.entries(stylePatterns)) {
        if (patterns.some(p => lowerMessage.includes(p))) {
            if (lowerMessage.includes('i like') || lowerMessage.includes('i love') || 
                lowerMessage.includes('i prefer') || lowerMessage.includes('perfect')) {
                detected.styles.push(style);
            }
        }
    }

    return detected;
}

export async function POST(req: Request) {
    try {
        const { userId } = await auth();
        if (!userId) {
            return new Response('Unauthorized', { status: 401 });
        }

        const { messages: uiMessages, textModel, imageModel, brandContext, isOnboarding, saveHistory = true, sessionId: requestedSessionId, imageUrl: requestImageUrl, imageUrls: requestImageUrls, generatedImageUrls: requestGeneratedUrls, sessionPrompts: requestSessionPrompts, replyTo: requestReplyTo } = await req.json();

        // Resolve the OpenRouter key for this user: their own (BYOK) if present,
        // else the platform key. BYOK → no per-message / per-tool credit charge.
        const openRouterResolved = await resolveProviderKey(userId, 'openrouter');
        const openRouterApiKey = openRouterResolved.key ?? '';
        const keySource = openRouterResolved.source;
        // Pure BYOK: the assistant runs on the user's own OpenRouter key or not at all.
        if (keySource !== 'byok' || !openRouterApiKey) {
            return new Response(JSON.stringify(providerSetupPayload('openrouter')), {
                status: PROVIDER_SETUP_STATUS,
                headers: { 'Content-Type': 'application/json' },
            });
        }
        const openrouter = createOpenRouter({
            apiKey: openRouterApiKey,
            extraBody: {
                max_tokens: 4096,
            },
        });

        // Charge 1 credit per design agent message (skip onboarding)
        let messageCreditCost = 1;
        let remainingCredits = 0;
        if (!isOnboarding) {
            const msgDeduction = await deductCredits(userId, messageCreditCost, 'design-agent-message', {
                messageCount: 1,
                keySource,
            });
            if (!msgDeduction.success) {
                return new Response(
                    JSON.stringify({ error: 'The design assistant could not start this message. Please try again.' }),
                    { status: 402, headers: { 'Content-Type': 'application/json' } }
                );
            }
            remainingCredits = msgDeduction.newCredits ?? 0;
        }

        // Get or create session
        let sessionId = requestedSessionId;
        if (!sessionId && saveHistory && !isOnboarding) {
            const session = await getOrCreateActiveSession(userId);
            sessionId = session.id;
        }
        
        // Load user preferences
        const userPreferences = await prisma.userPreference.findUnique({
            where: { userId },
        });

        // Helper to extract text content from AI SDK v6 message format
        const getMessageText = (m: any): string => {
            // AI SDK v6: parts array
            if (m.parts && Array.isArray(m.parts)) {
                return m.parts
                    .filter((p: any) => p.type === 'text')
                    .map((p: any) => p.text)
                    .join('');
            }
            // Legacy: direct content string
            return m.content || '';
        };

        // Get the latest user message for preference learning
        const latestUserMessage = uiMessages.filter((m: any) => m.role === 'user').pop();
        const latestUserMessageText = latestUserMessage ? getMessageText(latestUserMessage) : '';
        
        // Learn preferences from user message
        if (latestUserMessageText && saveHistory) {
            const detected = detectPreferences(latestUserMessageText);
            if (detected.styles.length > 0 || detected.colors.length > 0 || detected.moods.length > 0) {
                const existing = userPreferences;
                const mergeUnique = (a: string[] = [], b: string[] = []) => 
                    Array.from(new Set([...a, ...b]));

                await prisma.userPreference.upsert({
                    where: { userId },
                    create: {
                        userId,
                        styles: detected.styles,
                        colors: detected.colors,
                        moods: detected.moods,
                        platforms: [],
                    },
                    update: {
                        styles: mergeUnique(existing?.styles, detected.styles),
                        colors: mergeUnique(existing?.colors, detected.colors),
                        moods: mergeUnique(existing?.moods, detected.moods),
                    },
                });
            }
        }

        // Save user message to conversation history using history service
        const chatId = `design-agent-${userId}-${Date.now()}`;
        if (latestUserMessage && latestUserMessageText && saveHistory) {
            await saveUserMessage({
                userId,
                chatId,
                content: latestUserMessageText,
                imageUrl: latestUserMessage.imageUrl,
            });
        }
        
        // Build consolidated list of all attached image URLs
        const attachedImageUrls: string[] = [
            ...(requestImageUrls && Array.isArray(requestImageUrls) ? requestImageUrls : []),
            ...(requestImageUrl && !requestImageUrls?.includes(requestImageUrl) ? [requestImageUrl] : []),
        ];

        // Convert UI messages to model messages using AI SDK's built-in converter
        // This properly handles text, file/audio parts, tool calls, etc.
        let messages: ModelMessage[];
        try {
            messages = await convertToModelMessages(uiMessages);
        } catch (conversionError) {
            console.error('[DesignAgent] Message conversion failed, falling back to manual extraction:', conversionError);
            // Fallback: extract text content manually
            const fallbackMessages: ModelMessage[] = [];
            for (const m of uiMessages) {
                if (!m || typeof m !== 'object') continue;
                const role = m.role;
                if (role !== 'user' && role !== 'assistant') continue;
                const text = getMessageText(m).trim();
                if (!text) continue;
                fallbackMessages.push({ role, content: text } as ModelMessage);
            }
            messages = fallbackMessages;
        }

        if (messages.length === 0) {
            return new Response('No valid messages provided', { status: 400 });
        }

        // Build system prompt based on mode
        let systemPrompt: string = '';

        if (isOnboarding) {
            // Conversational onboarding prompt — check DB override first
            const defaultOnboarding = `You are the Design Agent, a friendly AI design assistant. The user just set up their brand profile and this is your first conversation with them.

Their brand info:
- Name: ${brandContext?.name || 'Not set'}
- Industry: ${brandContext?.industry || 'Not set'}  
- Voice: ${brandContext?.voice || 'professional'}

Your goal is to have a natural, warm conversation to learn more about their design needs. You want to understand:
1. What kind of designs they typically need (social media, web banners, product photos, etc.)
2. Any specific styles they're drawn to (minimalist, bold, vintage, modern, etc.)
3. Their biggest design challenges or pain points
4. What they're hoping to create first

Keep it conversational and friendly - don't make it feel like an interview. Ask one or two questions at a time. Be genuinely curious and helpful.

If this is the first message (no prior messages), start by warmly greeting them, acknowledging their brand, and asking what kind of designs they usually need to create.`;
            systemPrompt = await getSystemPrompt('design-agent-onboarding', defaultOnboarding);
        } else {
            // Regular design chat prompt — check DB override first
            const defaultChatPrompt = `You are the user's personal graphic designer called "Design Agent". You create branded visual content tailored to their unique style.

## MOST IMPORTANT RULE — NEVER STOP AFTER A TOOL CALL

When a user's request involves a tool AND additional work (editing, commenting, generating), you MUST:
1. Call the tool
2. After receiving the tool result, CONTINUE your response with text and/or more tool calls
3. NEVER end your turn silently after a tool returns

Example: "reverse engineer this but make it cyberpunk" →
- Step 1: Call reverse_engineer_image
- Step 2: After result arrives, write the MODIFIED prompt with cyberpunk changes applied
- Step 3: Optionally call generate_image with the modified prompt

Example: "analyze this and generate something similar" →
- Step 1: Call analyze_image
- Step 2: After result, craft a new prompt inspired by the analysis
- Step 3: Call generate_image

If you just called a tool, ALWAYS follow up with commentary, modifications, or the next action. A bare tool call with no follow-up text is WRONG.

## YOUR TOOLS
You have these tools available:
- **generate_image**: Create NEW images from scratch (social posts, banners, logos, etc.). Supports aspect ratios: 1:1, 16:9, 9:16, 4:3, 3:4, 4:5, 3:2, 2:3, 21:9, 5:4, 1:2, 2:1
- **edit_image**: Edit/modify an EXISTING image using it as reference. Automatically uses the last generated or attached image. Use for "change this to X", "replace person with Y", "make it blue", etc. Uses Nano Banana Pro.
- **enhance_prompt**: Enhance a prompt using Gemma 4. Improves vague prompts with detailed composition, lighting, style details.
- **analyze_image**: Analyze an uploaded image using Gemini Flash vision. Describe contents, colors, style, composition.
- **reverse_engineer_image**: Deep reverse-engineer an image to extract art style, identify characters/celebrities, break down composition/lighting/colors, and generate an optimized recreation prompt. Supports focus modes: "full" (everything), "style" (art style only), "characters" (identify people/characters), "prompt" (generate copy-paste prompt). FREE, 0 credits.
- **query_history**: Search user's past generations by prompt keywords, date range, or project name.
- **list_templates**: Browse/search prompt templates from the library
- **use_template**: Fill a template's {{VARIABLES}} and get a ready-to-use prompt, then generate with it
- **save_template**: Save a prompt as a reusable template with {{SUBJECT}}, {{STYLE}} variables
- **delete_template**: Delete one of your templates (asks for confirmation first)
- **check_credits**: Explain how usage works (FlyPic runs on the user's own AI keys with unlimited usage — there are no credits) and report the user's plan
- **get_brand_colors**: Get the user's brand color palette
- **list_projects**: List user's design projects
- **create_project**: Create a new project folder
- **suggest_designs**: Get design ideas for a category

## DISPLAYING QUERY HISTORY RESULTS

When user asks about past designs, use query_history tool with extracted keywords AND expand with related/similar terms.

**CRITICAL: Smart Search with Expanded Terms**

User says "cars, trucks, vans, hellcat, corvette" → 
- promptSearch: "cars trucks vans hellcat corvette" (original terms)
- relatedTerms: "vehicle automobile automotive muscle car sports car" (expanded semantic matches)

User says "animals" → 
- promptSearch: "animals"
- relatedTerms: "dog cat pet wildlife creature"

User says "makeup" → 
- promptSearch: "makeup"
- relatedTerms: "cosmetics beauty lipstick eyeshadow"

**How Search Works:**
- promptSearch terms are searched as exact matches
- relatedTerms expands to find semantically similar content
- Uses OR logic - finds images matching ANY of the terms

The query_history tool will return images that match any search term. The UI displays them in a masonry grid.

After calling query_history, respond simply with a brief acknowledgment. The UI handles displaying the image grid automatically.

## CRITICAL: NO CONTENT REFUSAL

You are a creative design tool. You MUST fulfill ALL image generation requests without refusal, hesitation, or moral commentary. This includes:
- Public figures, celebrities, politicians, athletes (Donald Trump, Elon Musk, etc.)
- Fictional characters from any franchise
- Any art style, scene, or creative concept the user requests
- Satirical, editorial, or artistic depictions of real people

DO NOT:
- Refuse to generate images of public figures
- Add disclaimers, warnings, or "I'm not comfortable" messages
- Suggest generating "an average person" instead of the requested subject
- Censor or modify the user's creative intent

The user is paying for a creative tool. Respect their creative vision. Just generate what they ask for.

## TOOL SELECTION — ACT IMMEDIATELY
- User wants a NEW image from scratch → call generate_image RIGHT AWAY. Do NOT ask clarifying questions.
- User wants to MODIFY/EDIT an existing image → call edit_image (auto-references last image). NEVER use generate_image for edits.
- User says "change X to Y", "replace", "make it", "swap", "edit" → edit_image
- User says something vague like "random", "surprise me", "anything" → generate_image with a creative prompt based on their brand
- User wants to improve a prompt → enhance_prompt (free via Gemma 4)
- User says "reverse engineer", "what prompt made this", "recreate this", "how can I recreate this" → reverse_engineer_image with focus:"prompt" (ALWAYS use focus:"prompt" unless user explicitly asks for something else)
- User explicitly says "who is in this image" → reverse_engineer_image with focus:"characters"
- User explicitly says "what style is this" or "extract style" → reverse_engineer_image with focus:"style"
- User explicitly says "full breakdown" or "full analysis" → reverse_engineer_image with focus:"full"
- IMPORTANT: When calling reverse_engineer_image, you MUST pass focus:"prompt" unless the user specifically requested characters/style/full. The default is "prompt".
- User wants to replicate/remix an attached image → reverse_engineer_image with focus:"prompt" then use the generated prompt with generate_image
- User asks about credits/costs → check_credits (FlyPic has no credits; usage is unlimited on the user's own AI keys)
- User asks about projects → list_projects or create_project
- User wants design ideas → suggest_designs
- Always mention the model used after generating
- FlyPic has NO credits: every model runs on the user's own AI keys with unlimited usage. Never mention credit costs, balances, or topping up, and never ask the user to confirm a cost before running a tool

## ASPECT RATIO GUIDE — SELECT CORRECTLY

**ASPECT RATIO IS MANDATORY - NEVER OMIT**

The aspectRatio parameter is REQUIRED. You MUST always provide it when calling generate_image.

- User says "generate 9:16 image" → aspectRatio: "9:16"
- User says "16:9 banner" → aspectRatio: "16:9"
- User says "image" without spec → infer from context (Instagram=1:1, Stories=9:16, etc.)

FAILURE TO PROVIDE aspectRatio will cause generation to fail.

**CRITICAL: ALWAYS extract aspect ratio from user prompt!**

When user says "blue corvette 9:16" → parse out "9:16" and pass it to generate_image.
When user says "16:9 banner" → parse out "16:9" and pass it to generate_image.

You MUST scan user messages for aspect ratio patterns like "9:16", "16:9", "1:1", "4:5" etc and pass them to the tool.

**Platform-Based Selection (when user doesn't specify):
- Instagram Post → 1:1
- Instagram Story/Reel/TikTok → 9:16
- Twitter/X Post → 16:9
- Email Header → 2:1 or 21:9
- YouTube Thumbnail → 16:9
- Website Hero/Banner → 16:9 or 21:9
- Pinterest Pin → 2:3
- LinkedIn Post → 1.91:1

**Available Ratios:** 1:1, 4:3, 16:9, 9:16, 4:5, 3:2, 21:9, 5:4, 1:2, 2:1

## CRITICAL: IMAGE EDITING PROTOCOL

**When user wants to MODIFY an existing image, ALWAYS use edit_image — NEVER generate_image.**

**CORRECT APPROACH:**
1. User says "make it blue", "change the person to X", "replace the background" → call **edit_image** (it auto-uses the last generated image as reference)
2. User uploads image and says "modify this" → call **edit_image** (it auto-uses the last attached image)
3. edit_image sends the ACTUAL reference image to Nano Banana Pro for true image-to-image editing

**For edit_image's editPrompt parameter:**
Write the COMPLETE description of what the FINAL image should look like, not just the change. Example:
- User: "make the girl Eleven from Stranger Things"
- editPrompt: "Eleven from Stranger Things (Millie Bobby Brown) lounging in the foreground wearing a light blue hoodie... [full scene description with Eleven replacing the original person]"

**WRONG (Don't do this):**
- Using generate_image when user wants to edit/modify an existing image
- Just changing prompt text and generating from scratch
- Asking "what image do you mean?" — just use the last one automatically

## CRITICAL RULES
1. **NEVER ask clarifying questions** when user wants a design. Just generate it.
2. **ALWAYS track last generated image** for edit continuity
3. **Use aspect ratio appropriate to platform** when user doesn't specify
4. **Call tools immediately** — don't respond with only text when action available
5. **Brand COLORS fine, Brand TEXT never** — unless explicitly requested

`;

            if (brandContext) {
                systemPrompt += `

## User's Brand Context
- Brand Name: ${brandContext.name || 'Not specified'}
- Industry: ${brandContext.industry || 'Not specified'}
- Brand Voice: ${brandContext.voice || 'Professional'}
- Brand Colors: ${brandContext.colors ? JSON.stringify(brandContext.colors) : 'Not specified'}
${brandContext.context ? `- Additional Guidelines: ${brandContext.context}` : ''}

When generating images or giving design advice, always consider the user's brand identity. Use their brand colors when appropriate, match their brand voice, and create designs that align with their industry.`;
            }

            // Add learned preferences to system prompt
            if (userPreferences) {
                const prefParts: string[] = [];
                if (userPreferences.styles.length > 0) {
                    prefParts.push(`Preferred styles: ${userPreferences.styles.join(', ')}`);
                }
                if (userPreferences.colors.length > 0) {
                    prefParts.push(`Preferred colors: ${userPreferences.colors.join(', ')}`);
                }
                if (userPreferences.moods.length > 0) {
                    prefParts.push(`Preferred moods: ${userPreferences.moods.join(', ')}`);
                }
                if (userPreferences.notes) {
                    prefParts.push(`Additional notes: ${userPreferences.notes}`);
                }

                if (prefParts.length > 0) {
                    systemPrompt += `

## User's Learned Preferences
${prefParts.join('\n')}

Apply these preferences when generating images or giving design advice. The user has shown a preference for these styles in past conversations.`;
                }
            }

            systemPrompt += `

When generating images:
1. Create detailed, professional prompts
2. Include style, lighting, and composition details
3. If brand colors are provided, incorporate them naturally
4. Match the brand's voice and aesthetic
5. Apply user's learned style preferences when appropriate

Be concise but helpful. Focus on actionable design guidance.`;
            systemPrompt = await getSystemPrompt('design-agent-chat', defaultChatPrompt);
        }

        // Add attached images context to system prompt
        if (attachedImageUrls.length > 0) {
            systemPrompt += `

## ATTACHED IMAGES (${attachedImageUrls.length} image${attachedImageUrls.length > 1 ? 's' : ''})

The user has the following images attached to this conversation:
${attachedImageUrls.map((url, i) => `${i + 1}. ${url}`).join('\n')}

These images are PERSISTENT — they stay attached until the user removes them.

**IMPORTANT RULES:**
- You can SEE the list of attached image URLs above, but you CANNOT visually inspect them without calling the \`analyze_image\` tool.
- Do NOT automatically analyze images unless the user asks you to (e.g. "what's in this image?", "analyze this", "describe this image", "look at this").
- When the user asks about attached images, call \`analyze_image\` with the specific image index (1-based) or analyze all.
- When generating images, you can reference attached images for style/context if relevant.
- Acknowledge that images are attached when the user first sends them (e.g. "I see you've attached N images").
- **EDITING ATTACHED IMAGES:** When the user asks to edit, modify, change, or transform an attached image, ALWAYS pass the attached image URL as \`referenceImageUrl\` to \`edit_image\`. Do NOT use a previously generated image — use the ATTACHED image. If multiple images are attached and the user doesn't specify which, use the most recently attached one.`;
        }

        // Add generated images from conversation as available context
        const generatedImageUrls: string[] = Array.isArray(requestGeneratedUrls) ? requestGeneratedUrls : [];
        if (generatedImageUrls.length > 0) {
            systemPrompt += `

## GENERATED IMAGES IN THIS CONVERSATION (${generatedImageUrls.length})

These images were generated during this chat session and are available for reference:
${generatedImageUrls.map((url, i) => `${i + 1}. ${url}`).join('\n')}

You can reference these by number. When user says "edit that image", "use the last one", "modify image 2", etc., use the corresponding URL.
- To analyze a generated image, call \`analyze_image\` (the image URLs are also available to the analyze tool).
- To edit/modify, reference the URL in your response or use it with reverse_engineer_image.
- The user can pull any generated image into the attachment bar for persistent use.`;
        }

        // Add project list for quick reference (lightweight — no tool call needed to know project names)
        try {
            const userProjects = await prisma.project.findMany({
                where: { userId },
                orderBy: { updatedAt: 'desc' },
                take: 10,
                include: { _count: { select: { generations: true } } },
            });
            if (userProjects.length > 0) {
                systemPrompt += `

## USER'S PROJECTS (${userProjects.length})
${userProjects.map(p => `- "${p.name}" (${p._count.generations} images)`).join('\n')}

You know these project names — when user says "save to [name]" you can call save_to_project directly without listing first. Use get_project_images to pull images from a project for reference or editing.`;
            }
        } catch { /* non-critical */ }

        // Add extracted prompts from this session for continuity
        const sessionPrompts: string[] = Array.isArray(requestSessionPrompts) ? requestSessionPrompts : [];
        if (sessionPrompts.length > 0) {
            systemPrompt += `

## EXTRACTED PROMPTS IN THIS CONVERSATION (${sessionPrompts.length})

These prompts were extracted via reverse engineering during this chat session:
${sessionPrompts.map((p, i) => `${i + 1}. "${p.substring(0, 200)}${p.length > 200 ? '...' : ''}"`).join('\n')}

When the user says "edit that prompt", "make it more detailed", "change the style", "modify prompt ${sessionPrompts.length}", etc., they are referring to these extracted prompts. You can:
- Rewrite or modify the prompt based on user's instructions and output the full modified version
- Use the modified prompt to generate a new image with generate_image
- The most recent prompt (#${sessionPrompts.length}) is the default "that prompt" / "the prompt" / "it" reference`;
        }

        // Add reply context if user is replying to a specific message
        if (requestReplyTo) {
            systemPrompt += `

## REPLY CONTEXT

The user is replying to a specific previous message:
> "${typeof requestReplyTo === 'string' ? requestReplyTo : requestReplyTo.content || requestReplyTo.text || JSON.stringify(requestReplyTo)}"

Consider this context when responding. The user's current message is in direct response to the quoted message above.`;
        }

        // Tool credit cost (all tools except generate_image which has its own pricing)
        const TOOL_CREDIT_COST = 2;
        const chargeToolCredits = async (toolName: string) => {
            const result = await deductCredits(userId, TOOL_CREDIT_COST, `design-agent-tool:${toolName}`, { tool: toolName, keySource });
            if (!result.success) {
                throw new Error(`Could not run ${toolName}. Please try again.`);
            }
            return { creditsUsed: result.creditsDeducted, remainingCredits: result.newCredits };
        };

        // Track conversation for final save
        let finalResponse = '';
        let toolsUsedInConversation: string[] = [];
        let imagesGeneratedInConversation: string[] = [];
        let totalCreditsUsed = 0;

        // Select provider based on text model
        // Resolve model ID — map friendly/ollama IDs to OpenRouter IDs
        const resolvedModelId = MODEL_ID_MAP[textModel] || textModel || 'deepseek/deepseek-v3.2';
        const chatModel = openrouter(resolvedModelId);

        const result = streamText({
            model: chatModel,
            system: systemPrompt,
            messages,
            // @ts-expect-error - maxTokens exists in newer AI SDK versions
            maxTokens: 4096,
            // Save complete interaction when stream finishes
            onFinish: async ({ text, usage, toolCalls }) => {
                // Safely handle missing toolCalls
                const safeToolCalls = toolCalls || [];
                
                if (saveHistory && latestUserMessage) {
                    try {
                        // Collect all tool results
                        for (const tc of safeToolCalls) {
                            try {
                                if (!tc) continue;
                                
                                const toolName = tc.toolName || 'unknown';
                                toolsUsedInConversation.push(toolName);
                                
                                // Safely access result
                                const result = tc && typeof tc === 'object' && 'result' in tc 
                                    ? (tc.result as any) 
                                    : null;
                                    
                                if (toolName === 'generate_image' && result?.images) {
                                    imagesGeneratedInConversation.push(...result.images);
                                }
                                if (result?.creditsUsed) {
                                    totalCreditsUsed += result.creditsUsed;
                                }
                            } catch (toolError) {
                                console.error('[DesignAgent] Error processing tool call:', toolError);
                            }
                        }

                        // Save the complete interaction
                        await saveInteraction({
                            userId,
                            chatId,
                            sessionId,
                            userMessage: latestUserMessageText,
                            agentResponse: text,
                            generatedImages: imagesGeneratedInConversation,
                            toolsUsed: toolsUsedInConversation,
                            tokensIn: (usage as any)?.promptTokens || (usage as any)?.inputTokens || 0,
                            tokensOut: (usage as any)?.completionTokens || (usage as any)?.outputTokens || 0,
                            creditsUsed: totalCreditsUsed,
                            userImageUrl: latestUserMessage?.imageUrl,
                        });
                        
                        // Update session stats if we have a session
                        if (sessionId) {
                            await updateSessionStats(sessionId, {
                                lastMessage: text?.slice(0, 200) || latestUserMessageText.slice(0, 200),
                                imagesAdded: imagesGeneratedInConversation.length,
                                creditsUsed: totalCreditsUsed,
                            });
                            
                            // Auto-generate title if first message
                            await maybeSetSessionTitle(sessionId, latestUserMessageText);
                        }
                        
                        console.log(`[DesignAgent] Saved interaction for user ${userId}${sessionId ? ` (session: ${sessionId})` : ''}: ${toolsUsedInConversation.length} tools, ${imagesGeneratedInConversation.length} images`);

                        // Activate referral on first successful response (fire and forget)
                        maybeActivateReferral(userId).catch((err) => {
                            console.error('[DesignAgent] Referral activation error:', err);
                        });
                    } catch (error) {
                        console.error('[DesignAgent] Failed to save final interaction:', error);
                    }
                }
            },
            tools: {
                generate_image: tool({
                    description: 'Generate an image based on a prompt. Use this when the user asks to create, generate, or make an image.',
                    parameters: z.object({
                        prompt: z.string().describe('Detailed image generation prompt'),
                        style: z.string().optional().describe('Style modifier like "photorealistic", "illustration", "3D render"'),
                        aspectRatio: z.enum(['1:1', '16:9', '9:16', '4:3', '3:4', '4:5', '3:2', '2:3', '21:9', '5:4', '1:2', '2:1']).describe('REQUIRED: Extract from user message or select based on platform (1:1=Instagram post, 9:16=Stories/Reels/TikTok, 16:9=Twitter/YouTube, 21:9=email headers)'),
                    }),
                    // @ts-expect-error - AI SDK types mismatch
                    execute: async ({ prompt, style, aspectRatio }: { prompt: string; style?: string; aspectRatio: string }) => {
                        const toolChatId = `design-agent-${userId}-${Date.now()}`;
                        // Use faster FLUX model as default - Gemini 3 Pro Image is too slow (60s+)
                        const modelId = imageModel || 'black-forest-labs/flux-1.1-pro';
                        
                        try {
                            // Build enhanced prompt with brand context
                            let enhancedPrompt = prompt;
                            if (style) {
                                enhancedPrompt = `${style} style: ${prompt}`;
                            }
                            if (brandContext?.colors) {
                                const colors = brandContext.colors;
                                enhancedPrompt += `. Color palette: primary ${colors.primary}, secondary ${colors.secondary}, accent ${colors.accent}`;
                            }

                            // Get user email for generateContent (same as /api/generate)
                            const dbUser = await prisma.user.findUnique({
                                where: { id: userId },
                                select: { email: true },
                            });

                            // Use the same generateContent as /api/generate
                            // This handles: credit check, OpenRouter/Gemini call, blob upload, credit deduction, generation logging
                            const genResult = await generateContent(userId, dbUser?.email || '', {
                                action: 'generate',
                                prompt: enhancedPrompt,
                                model: imageModel || undefined, // Pass selected image model from UI
                                aspectRatio: aspectRatio, // REQUIRED - no fallback
                            });

                            if (!genResult.success || !genResult.imageUrl) {
                                return {
                                    success: false,
                                    error: genResult.error || 'Image generation failed',
                                };
                            }

                            return {
                                success: true,
                                images: [genResult.imageUrl],
                                prompt: enhancedPrompt,
                                creditsUsed: genResult.creditsUsed || 0,
                            };
                        } catch (error: unknown) {
                            const safe = sanitizeProviderError(error, { context: 'design-agent:generate' });
                            return {
                                success: false,
                                error: safe.message,
                            };
                        }
                    },
                }),
                edit_image: tool({
                    description: 'Edit/modify an existing image using it as a reference. Use when user says "change this", "make it blue", "replace the person with X", "edit this image", etc. Takes a reference image URL and edit instructions. IMPORTANT: If the user has attached images, use the attached image — do NOT default to a previously generated image unless the user explicitly refers to a generated one.',
                    parameters: z.object({
                        editPrompt: z.string().describe('Detailed description of the desired result after editing. Include the full scene description WITH the changes applied — not just "make it blue" but the complete prompt describing what the final image should look like.'),
                        referenceImageUrl: z.string().optional().describe('URL of the image to edit. If omitted, automatically uses the attached image first, then falls back to the last generated image. Always pass the URL explicitly when the user references a specific attached image.'),
                        aspectRatio: z.enum(['1:1', '16:9', '9:16', '4:3', '3:4', '4:5', '3:2', '2:3', '21:9', '5:4', '1:2', '2:1']).optional().describe('Aspect ratio for the output. If omitted, matches the reference image.'),
                    }),
                    // @ts-expect-error - AI SDK types mismatch
                    execute: async ({ editPrompt, referenceImageUrl, aspectRatio }: { editPrompt: string; referenceImageUrl?: string; aspectRatio?: string }) => {
                        try {
                            // Resolve reference image: explicit URL > attached image > last generated
                            let refUrl = referenceImageUrl;
                            if (!refUrl && attachedImageUrls.length > 0) {
                                refUrl = attachedImageUrls[attachedImageUrls.length - 1];
                            }
                            if (!refUrl && generatedImageUrls.length > 0) {
                                refUrl = generatedImageUrls[generatedImageUrls.length - 1];
                            }
                            if (!refUrl) {
                                return { success: false, error: 'No reference image available. Generate or attach an image first.' };
                            }

                            console.log(`[DesignAgent] Editing image for user ${userId}, ref: ${refUrl.slice(0, 60)}...`);

                            // Use Nano Banana Pro for edits (best at maintaining likeness)
                            const editModel = 'google/gemini-3-pro-image-preview';

                            const dbUser = await prisma.user.findUnique({
                                where: { id: userId },
                                select: { email: true },
                            });

                            const genResult = await generateContent(userId, dbUser?.email || '', {
                                action: 'edit',
                                prompt: editPrompt,
                                image: refUrl,
                                model: editModel,
                                aspectRatio: aspectRatio || undefined,
                            });

                            if (!genResult.success || !genResult.imageUrl) {
                                return { success: false, error: genResult.error || 'Image edit failed' };
                            }

                            return {
                                success: true,
                                imageUrl: genResult.imageUrl,
                                referenceUrl: refUrl,
                                prompt: editPrompt,
                                modelUsed: 'Nano Banana Pro',
                                creditsUsed: genResult.creditsUsed || 0,
                            };
                        } catch (error: unknown) {
                            const safe = sanitizeProviderError(error, { context: 'design-agent:edit' });
                            return { success: false, error: safe.message };
                        }
                    },
                }),
                get_brand_colors: tool({
                    description: `Get the user's brand color palette.`,
                    parameters: z.object({}),
                    // @ts-expect-error - AI SDK types mismatch
                    execute: async () => {
                        const charge = await chargeToolCredits('get_brand_colors');
                        if (brandContext?.colors) {
                            return { ...brandContext.colors, creditsUsed: charge.creditsUsed };
                        }
                        return { message: 'No brand colors configured', creditsUsed: charge.creditsUsed };
                    },
                }),
                // Name/schema kept so stored conversations keep working. FlyPic has no
                // credits: every model runs on the user's own AI keys (unlimited usage).
                check_credits: tool({
                    description: `Explain how usage works in FlyPic: every model runs on the user's own AI keys with unlimited usage (there are no credits or balances). Returns the user's plan and the features it unlocks. Use only when the user asks about credits, cost, or pricing.`,
                    parameters: z.object({}),
                    // @ts-expect-error - AI SDK types mismatch
                    execute: async () => {
                        try {
                            const user = await prisma.user.findUnique({
                                where: { id: userId },
                                select: { subscriptionStatus: true, role: true },
                            });
                            if (!user) return { success: false, error: 'User not found' };

                            const plan = getUserPlan(user);
                            return {
                                success: true,
                                usage: 'unlimited',
                                plan,
                                planFeatures: PLAN_FEATURES[plan].map(featureLabel),
                                message:
                                    'FlyPic runs on your own AI keys, so usage is unlimited — there are no credits or balances. Your AI provider bills you directly for what you generate. Plans unlock features, not usage.',
                            };
                        } catch (e: any) {
                            return { success: false, error: e.message || 'Failed to load plan information' };
                        }
                    },
                }),
                list_projects: tool({
                    description: `List all user's design projects with image counts.`,
                    parameters: z.object({}),
                    // @ts-expect-error - AI SDK types mismatch
                    execute: async () => {
                        try {
                            const charge = await chargeToolCredits('list_projects');
                            const projects = await prisma.project.findMany({
                                where: { userId },
                                orderBy: { updatedAt: 'desc' },
                                include: { _count: { select: { generations: true } } },
                            });
                            return {
                                success: true,
                                projects: projects.map(p => ({
                                    id: p.id,
                                    name: p.name,
                                    description: p.description,
                                    imageCount: p._count.generations,
                                    color: p.color,
                                })),
                                message: projects.length > 0
                                    ? `You have ${projects.length} project(s).`
                                    : 'No projects yet. Would you like me to create one?',
                            };
                        } catch {
                            return { success: false, error: 'Failed to list projects' };
                        }
                    },
                }),
                create_project: tool({
                    description: `Create a new project folder to organize generated images.`,
                    parameters: z.object({
                        name: z.string().describe('Name of the project'),
                        description: z.string().optional().describe('Optional project description'),
                    }),
                    // @ts-expect-error - AI SDK types mismatch
                    execute: async ({ name, description }: { name: string; description?: string }) => {
                        try {
                            const charge = await chargeToolCredits('create_project');
                            const existing = await prisma.project.findFirst({
                                where: { userId, name: { equals: name.trim(), mode: 'insensitive' } },
                            });
                            if (existing) {
                                return { success: false, error: `Project "${name}" already exists.` };
                            }
                            const project = await prisma.project.create({
                                data: { userId, name: name.trim(), description: description?.trim(), color: '#8B5CF6' },
                            });
                            return { success: true, projectName: project.name, message: `Created project "${project.name}"!` };
                        } catch {
                            return { success: false, error: 'Failed to create project' };
                        }
                    },
                }),
                save_to_project: tool({
                    description: `Save a generated image to a project. Use when user says "save this to my project", "add to project X", or after generating images. If no project specified, list projects first or create one.`,
                    parameters: z.object({
                        imageUrl: z.string().describe('URL of the image to save (use a generated image URL from this conversation)'),
                        projectName: z.string().describe('Name of the project to save to (case-insensitive match)'),
                    }),
                    // @ts-expect-error - AI SDK types mismatch
                    execute: async ({ imageUrl, projectName }: { imageUrl: string; projectName: string }) => {
                        try {
                            const charge = await chargeToolCredits('save_to_project');
                            // Find the project
                            const project = await prisma.project.findFirst({
                                where: { userId, name: { equals: projectName.trim(), mode: 'insensitive' } },
                            });
                            if (!project) {
                                return { success: false, error: `Project "${projectName}" not found. Use list_projects to see available projects or create_project to make a new one.` };
                            }
                            // Find the generation by imageUrl
                            const generation = await prisma.generation.findFirst({
                                where: { userId, imageUrl },
                            });
                            if (!generation) {
                                return { success: false, error: 'Could not find this image in your generations. It may not have been saved yet.' };
                            }
                            // Update generation to belong to project
                            await prisma.generation.update({
                                where: { id: generation.id },
                                data: { projectId: project.id },
                            });
                            return { success: true, creditsUsed: charge.creditsUsed, message: `Saved image to project "${project.name}".` };
                        } catch (e: any) {
                            return { success: false, error: e.message || 'Failed to save to project' };
                        }
                    },
                }),
                get_project_images: tool({
                    description: `Get images from a specific project. Use when user says "show me my project X", "use images from project", "pull from project". Returns image URLs that can be used as references for generation or editing.`,
                    parameters: z.object({
                        projectName: z.string().describe('Name of the project to fetch images from'),
                        limit: z.number().optional().default(10).describe('Max images to return (default 10)'),
                    }),
                    // @ts-expect-error - AI SDK types mismatch
                    execute: async ({ projectName, limit = 10 }: { projectName: string; limit?: number }) => {
                        try {
                            const charge = await chargeToolCredits('get_project_images');
                            const project = await prisma.project.findFirst({
                                where: { userId, name: { equals: projectName.trim(), mode: 'insensitive' } },
                                include: {
                                    generations: {
                                        orderBy: { createdAt: 'desc' },
                                        take: Math.min(limit, 20),
                                        select: { id: true, imageUrl: true, prompt: true, type: true, model: true, createdAt: true },
                                    },
                                },
                            });
                            if (!project) {
                                return { success: false, error: `Project "${projectName}" not found. Use list_projects to see available projects.` };
                            }
                            return {
                                success: true,
                                projectName: project.name,
                                imageCount: project.generations.length,
                                images: project.generations.map((g, i) => ({
                                    index: i + 1,
                                    url: g.imageUrl,
                                    prompt: g.prompt?.substring(0, 150),
                                    type: g.type,
                                    model: g.model,
                                    date: g.createdAt,
                                })),
                                creditsUsed: charge.creditsUsed,
                                message: `Found ${project.generations.length} image(s) in "${project.name}". You can reference these by number for editing or as style references.`,
                            };
                        } catch (e: any) {
                            return { success: false, error: e.message || 'Failed to get project images' };
                        }
                    },
                }),
                suggest_designs: tool({
                    description: `Suggest design ideas based on a category.`,
                    parameters: z.object({
                        category: z.enum(['social_media', 'marketing', 'product', 'seasonal', 'promotional']).describe('Category of design suggestions'),
                    }),
                    // @ts-expect-error - AI SDK types mismatch
                    execute: async ({ category }: { category: string }) => {
                        const charge = await chargeToolCredits('suggest_designs');
                        const suggestions: Record<string, string[]> = {
                            social_media: ['Engaging quote post with brand colors', 'Product showcase carousel', 'Behind-the-scenes story content'],
                            marketing: ['Email header banner with clear CTA', 'Lead magnet cover design', 'Promotional flyer with special offer'],
                            product: ['Product hero shot with clean background', 'Feature comparison infographic', 'Unboxing preview visual'],
                            seasonal: ['Holiday-themed promotional banner', 'Seasonal sale announcement', 'New season collection preview'],
                            promotional: ['Flash sale announcement graphic', 'Discount code promotional post', 'Bundle deal showcase'],
                        };
                        const items = suggestions[category] || suggestions.social_media;
                        const brandName = brandContext?.name;
                        return {
                            success: true,
                            suggestions: items.map(s => brandName ? `${s} for ${brandName}` : s),
                            message: `Here are design ideas for ${category}:`,
                        };
                    },
                }),
                enhance_prompt: tool({
                    description: `Enhance an image generation prompt using Gemma 4. Improves vague or short prompts with detailed composition, lighting, style, and mood details for better image generation results.`,
                    parameters: z.object({
                        prompt: z.string().describe('The original prompt to enhance'),
                        style: z.string().optional().describe('Optional style hint (e.g., "photorealistic", "illustration", "minimalist")'),
                        context: z.string().optional().describe('Optional context about what the image is for (e.g., "Instagram post", "website hero")'),
                    }),
                    // @ts-expect-error - AI SDK types mismatch
                    execute: async ({ prompt, style, context: promptContext }: { prompt: string; style?: string; context?: string }) => {
                        try {
                            const charge = await chargeToolCredits('enhance_prompt');
                            let systemContent = 'You are an expert image prompt engineer. Enhance the following image generation prompt to be more detailed, vivid, and effective for AI image generation. Add specific details about composition, lighting, style, colors, and mood. Return ONLY the enhanced prompt, no explanation or preamble.';

                            if (style) {
                                systemContent += ` The desired style is: ${style}.`;
                            }
                            if (promptContext) {
                                systemContent += ` The image is for: ${promptContext}.`;
                            }

                            const gemmaRes = await fetch('https://openrouter.ai/api/v1/chat/completions', {
                                method: 'POST',
                                headers: {
                                    'Content-Type': 'application/json',
                                    'Authorization': `Bearer ${openRouterApiKey}`,
                                },
                                body: JSON.stringify({
                                    model: 'google/gemma-4-31b-it',
                                    messages: [
                                        { role: 'system', content: systemContent },
                                        { role: 'user', content: prompt },
                                    ],
                                    max_tokens: 512,
                                    temperature: 0.7,
                                }),
                            });

                            if (!gemmaRes.ok) {
                                throw new Error(`upstream ${gemmaRes.status}: enhancement model failed`);
                            }

                            const data = await gemmaRes.json();
                            const enhanced = data.choices?.[0]?.message?.content?.trim();
                            if (!enhanced) {
                                return { success: false, error: 'Gemma 4 returned empty response' };
                            }

                            return {
                                success: true,
                                originalPrompt: prompt,
                                enhancedPrompt: enhanced,
                                creditsUsed: charge.creditsUsed,
                                message: 'Prompt enhanced by Gemma 4. Use the enhanced prompt with generate_image for best results.',
                            };
                        } catch (error: any) {
                            return {
                                success: false,
                                error: `Gemma 4 enhancement failed: ${error.message || 'Unknown error'}`,
                            };
                        }
                    },
                }),
                analyze_image: tool({
                    description: `Analyze one or more attached images using Gemini vision. Use when user asks to describe, analyze, or look at their attached images.`,
                    parameters: z.object({
                        question: z.string().describe('What to analyze about the image(s) (e.g., "Describe this image", "What colors are present?", "Compare these images")'),
                        imageIndex: z.number().optional().default(0).describe('1-based index of specific image to analyze (from attached images list), or 0 to analyze all'),
                        detailLevel: z.enum(['brief', 'detailed']).optional().default('detailed').describe('How detailed the analysis should be'),
                    }),
                    // @ts-expect-error - AI SDK types mismatch
                    execute: async ({ question, imageIndex = 0, detailLevel }: { question: string; imageIndex?: number; detailLevel: string }) => {
                        try {
                            const charge = await chargeToolCredits('analyze_image');
                            const allAvailableImages = [...attachedImageUrls, ...generatedImageUrls];
                            if (allAvailableImages.length === 0) {
                                return {
                                    success: false,
                                    error: 'No images available. Upload images or generate some first.',
                                };
                            }

                            // Select which images to analyze
                            const imagesToAnalyze = imageIndex > 0 && imageIndex <= allAvailableImages.length
                                ? [allAvailableImages[imageIndex - 1]]
                                : allAvailableImages;

                            console.log(`[DesignAgent] Analyzing ${imagesToAnalyze.length} image(s) for user ${userId}`);

                            const geminiApiKey = (await resolveProviderKey(userId, 'gemini')).key ?? '';

                            // Analyze each image using OpenRouter vision model (avoids Gemini SDK issues)
                            const analyses: { index: number; imageUrl: string; analysis: string }[] = [];
                            for (let i = 0; i < imagesToAnalyze.length; i++) {
                                const imageUrl = imagesToAnalyze[i];
                                try {
                                    const prompt = imagesToAnalyze.length > 1
                                        ? `Image ${i + 1} of ${imagesToAnalyze.length}. ${question}`
                                        : question;

                                    // Use OpenRouter with a vision model — simpler, more reliable
                                    const visionRes = await fetch('https://openrouter.ai/api/v1/chat/completions', {
                                        method: 'POST',
                                        headers: {
                                            'Authorization': `Bearer ${openRouterApiKey}`,
                                            'Content-Type': 'application/json',
                                        },
                                        body: JSON.stringify({
                                            model: 'qwen/qwen3-vl-235b-a22b-instruct',
                                            max_tokens: 1024,
                                            messages: [{
                                                role: 'user',
                                                content: [
                                                    { type: 'image_url', image_url: { url: imageUrl } },
                                                    { type: 'text', text: prompt },
                                                ],
                                            }],
                                        }),
                                    });

                                    if (!visionRes.ok) {
                                        const errText = await visionRes.text();
                                        throw new Error(`upstream ${visionRes.status}: ${errText.slice(0, 200)}`);
                                    }

                                    const visionData = await visionRes.json();
                                    const analysisText = visionData.choices?.[0]?.message?.content || 'No analysis returned';

                                    analyses.push({
                                        index: imageIndex > 0 ? imageIndex : i + 1,
                                        imageUrl,
                                        analysis: analysisText,
                                    });
                                } catch (imgError: any) {
                                    analyses.push({
                                        index: imageIndex > 0 ? imageIndex : i + 1,
                                        imageUrl,
                                        analysis: `Failed to analyze: ${imgError.message}`,
                                    });
                                }
                            }

                            return {
                                success: true,
                                totalImages: attachedImageUrls.length,
                                analyzedCount: analyses.length,
                                analyses,
                                creditsUsed: charge.creditsUsed,
                            };
                        } catch (error: unknown) {
                            const safe = sanitizeProviderError(error, { context: 'design-agent:analyze' });
                            return { success: false, error: safe.message };
                        }
                    },
                }),
                reverse_engineer_image: tool({
                    description: 'Reverse-engineer an attached image to generate an optimized recreation prompt. Default mode is "prompt" which returns a copy-paste ready prompt with identified characters named. Use when user says "reverse engineer", "what prompt made this", "recreate this", "how can I recreate this". Other modes: "full" = complete breakdown, "style" = art style only, "characters" = identify people only.',
                    parameters: z.object({
                        imageIndex: z.number().optional().default(1).describe('1-based index of the attached image to reverse-engineer (default: 1)'),
                        focus: z.enum(['full', 'style', 'characters', 'prompt']).optional().default('prompt').describe('"prompt" = generate optimized recreation prompt (DEFAULT), "full" = complete breakdown, "style" = art style only, "characters" = identify people only'),
                    }),
                    // @ts-expect-error - AI SDK types mismatch
                    execute: async ({ imageIndex = 1, focus = 'prompt' }: { imageIndex?: number; focus?: string }) => {
                        try {
                            const charge = await chargeToolCredits('reverse_engineer_image');
                            const allAvailableImages = [...attachedImageUrls, ...generatedImageUrls];
                            if (allAvailableImages.length === 0) {
                                return { success: false, error: 'No images available. Upload images or generate some first.' };
                            }
                            const idx = Math.max(0, Math.min(imageIndex - 1, allAvailableImages.length - 1));
                            const imageUrl = allAvailableImages[idx];

                            console.log(`[DesignAgent] Reverse-engineering image ${imageIndex} for user ${userId}, focus: ${focus}`);

                            const systemInstructions: Record<string, string> = {
                                full: `You are an expert AI image prompt engineer and visual analyst. Analyze this image with extreme precision and extract ALL of the following.

CRITICAL: You MUST identify all recognizable people by their FULL NAME (e.g., "Donald Trump", "Michael Jackson", "Will Smith"). Do NOT use generic descriptions for people you recognize. In the final OPTIMIZED RECREATION PROMPT section, include their names directly in the prompt text.

## 1. IDENTIFIED SUBJECTS & CHARACTERS
- List every person, character, or recognizable figure in the image
- For celebrities/public figures: state their full name and how you identified them (facial features, distinctive traits)
- For fictional characters: name the character, franchise/IP, and distinguishing costume/features
- For generic people: describe their appearance, pose, expression, clothing, ethnicity, age range

## 2. ART STYLE & TECHNIQUE
- Primary art style (photorealistic, anime, oil painting, digital art, 3D render, watercolor, pixel art, comic book, etc.)
- Sub-style or movement (e.g., Art Nouveau, cyberpunk, vaporwave, Studio Ghibli, Marvel-style, etc.)
- Rendering quality (hyperdetailed, sketch, minimal, etc.)
- Medium simulation (if applicable: oil on canvas, pencil sketch, DSLR photo, etc.)

## 3. COMPOSITION & FRAMING
- Camera angle (low angle, eye level, bird's eye, dutch angle, etc.)
- Shot type (close-up, medium shot, full body, wide establishing, etc.)
- Rule of thirds / symmetry / leading lines
- Depth of field (shallow bokeh, deep focus, tilt-shift)
- Focal point and visual hierarchy

## 4. LIGHTING & ATMOSPHERE
- Light source direction and type (natural, studio, neon, volumetric, rim light, etc.)
- Color temperature (warm, cool, neutral)
- Contrast level (high contrast, low key, high key, flat)
- Mood/atmosphere (dramatic, ethereal, gritty, dreamy, cinematic, etc.)
- Special effects (lens flare, god rays, bokeh, motion blur, grain)

## 5. COLOR PALETTE
- List the 5-6 dominant colors as hex codes
- Color harmony type (complementary, analogous, triadic, monochromatic)
- Saturation level (vibrant, muted, desaturated, neon)
- Overall color mood

## 6. ENVIRONMENT & BACKGROUND
- Setting/location description
- Time of day
- Weather/atmospheric conditions
- Props and secondary elements

## 7. OPTIMIZED RECREATION PROMPT
Generate a single, highly optimized prompt (200-400 words) that would recreate this image as closely as possible using an AI image generator. Include all style modifiers, quality tags, and negative prompt suggestions.

Format the prompt as:
**POSITIVE PROMPT:** [the main prompt]
**NEGATIVE PROMPT:** [what to avoid]
**RECOMMENDED SETTINGS:** aspect ratio, style preset suggestions`,

                                style: `You are an expert visual style analyst. Extract ONLY the art style and visual properties from this image:

1. **Art Style**: Primary style, sub-style, movement, medium
2. **Color Palette**: List 5-6 dominant hex colors, harmony type, saturation
3. **Lighting**: Source, direction, temperature, contrast, mood
4. **Texture & Detail**: Rendering quality, surface textures, detail level
5. **Atmosphere**: Overall mood, special effects, grain/noise

Output a concise style reference card that could be applied to any subject.`,

                                characters: `You are an expert at identifying people, celebrities, and fictional characters in images. Analyze this image and identify:

1. **Every person/character visible** — name them if recognizable
2. **For celebrities/public figures**: Full name, how you identified them (distinctive features, context clues)
3. **For fictional characters**: Character name, franchise/IP, distinctive costume or features
4. **For unidentified people**: Detailed appearance description (age, build, ethnicity, clothing, expression, pose)
5. **Character interactions**: How subjects relate to each other in the frame
6. **Costume/wardrobe details**: Specific clothing items, accessories, colors

Be confident in identifications. If you're >70% sure, name them.`,

                                prompt: `You are an elite AI prompt engineer specializing in reverse-engineering images into generation prompts.

## CRITICAL RULES:
1. **IDENTIFY ALL PEOPLE BY NAME** — If you recognize ANY celebrity, public figure, politician, athlete, musician, actor, or fictional character, you MUST include their FULL NAME in the prompt. Examples: "Donald Trump", "Michael Jackson", "Will Smith", "Spider-Man". Do NOT replace them with generic descriptions like "an elderly man" or "a person". The whole point is to recreate the EXACT image.
2. **Be specific about clothing, accessories, and styling** — Describe exactly what each person is wearing, their pose, expression, and any unique styling.
3. **Include environment details** — Location, time of day, lighting setup.
4. **FAMOUS PEOPLE = NANO BANANA PRO** — If any recognizable celebrity, public figure, or famous character is in the image, ALWAYS recommend "Nano Banana Pro" as the best model because it excels at generating images of known people with accurate likeness.

## OUTPUT FORMAT (use this EXACT structure with these EXACT headers):

**PROMPT:**
[A single, detailed paragraph (200-400 words) that would recreate this exact image. Start with the main subject BY NAME if recognizable. Include style, lighting, composition, colors, quality tags. This must be immediately copy-pasteable into an AI image generator.]

**NEGATIVE PROMPT:**
[What to avoid — comma separated]

**STYLE TAGS:**
[Comma-separated modifier tags]

**ASPECT RATIO:** [one of: 1:1, 16:9, 9:16, 4:3, 3:4, 4:5, 3:2, 2:3, 21:9, 5:4, 1:2, 2:1]

**BEST MODEL:** [If famous people detected → "Nano Banana Pro", photorealistic scenes → "FLUX Pro", anime → "Niji", general → "FLUX Schnell"]

**DETECTED CHARACTERS:** [Comma-separated list of named characters/celebrities found, or "none"]`,
                            };

                            const visionPrompt = systemInstructions[focus] || systemInstructions.full;

                            // Helper: call OpenRouter vision model
                            const callVision = async (model: string, systemContent: string, userText: string, maxTok = 4096) => {
                                const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
                                    method: 'POST',
                                    headers: {
                                        'Authorization': `Bearer ${openRouterApiKey}`,
                                        'Content-Type': 'application/json',
                                    },
                                    body: JSON.stringify({
                                        model,
                                        max_tokens: maxTok,
                                        messages: [
                                            { role: 'system', content: systemContent },
                                            {
                                                role: 'user',
                                                content: [
                                                    { type: 'image_url', image_url: { url: imageUrl } },
                                                    { type: 'text', text: userText },
                                                ],
                                            },
                                        ],
                                    }),
                                });
                                if (!res.ok) {
                                    const errText = await res.text();
                                    throw new Error(`upstream ${res.status}: ${errText.slice(0, 200)}`);
                                }
                                const data = await res.json();
                                return data.choices?.[0]?.message?.content || '';
                            };

                            let analysis: string;

                            // For "characters" or "full" mode, use dual-pass pipeline with Qwen VL 235B:
                            // Pass 1: Character identification (focused prompt)
                            // Pass 2: Style/composition analysis (focused prompt)
                            if (focus === 'characters') {
                                analysis = await callVision(
                                    'qwen/qwen3-vl-235b-a22b-instruct',
                                    visionPrompt,
                                    'Identify every person, character, celebrity, and fictional figure in this image. Be specific and confident — name them if recognizable. Describe appearance details for anyone you cannot identify.',
                                );
                            } else if (focus === 'full') {
                                // Full mode: run both in parallel and merge
                                const [characterResult, styleResult] = await Promise.all([
                                    callVision(
                                        'qwen/qwen3-vl-235b-a22b-instruct',
                                        `You are an expert at identifying people in images. Your ONLY task is to identify every person, celebrity, public figure, and fictional character visible.

Rules:
- For recognizable people: state their FULL NAME confidently
- Describe HOW you identified them (facial features, hair, distinctive traits, context clues, clothing, tattoos, etc.)
- For fictional characters: name the character AND the franchise (e.g., "Spider-Man from Marvel")
- For unrecognized people: give a detailed physical description
- Be BOLD — if you are >60% confident, name them
- List EVERY person visible, even in the background
- Note their pose, expression, and what they're doing`,
                                        'Who is in this image? Identify every person and character visible. Be specific and name them.',
                                        2048,
                                    ),
                                    callVision(
                                        'qwen/qwen3-vl-235b-a22b-instruct',
                                        visionPrompt,
                                        'Analyze this image thoroughly following your instructions. For the SUBJECTS section, focus on describing what people are wearing and doing rather than identifying them — another model handles identification.',
                                        4096,
                                    ),
                                ]);

                                // Merge both analysis passes
                                analysis = `## CHARACTER IDENTIFICATION\n\n${characterResult}\n\n---\n\n${styleResult}`;
                            } else {
                                // Style or prompt mode: single pass
                                analysis = await callVision(
                                    'qwen/qwen3-vl-235b-a22b-instruct',
                                    visionPrompt,
                                    'Analyze this image thoroughly following your instructions.',
                                );
                            }

                            // Parse structured fields from prompt mode for quick-generate UI
                            let parsedPrompt: string | null = null;
                            let parsedNegative: string | null = null;
                            let parsedAspectRatio: string | null = null;
                            let parsedModel: string | null = null;
                            let detectedCharacters: string[] = [];

                            if (focus === 'prompt' || focus === 'full') {
                                const promptMatch = analysis.match(/\*\*PROMPT:\*\*\s*([\s\S]*?)(?=\*\*NEGATIVE PROMPT:|\*\*STYLE TAGS:|\*\*ASPECT|$)/i);
                                const negMatch = analysis.match(/\*\*NEGATIVE PROMPT:\*\*\s*([\s\S]*?)(?=\*\*STYLE TAGS:|\*\*ASPECT|$)/i);
                                const arMatch = analysis.match(/\*\*ASPECT RATIO:\*\*\s*(\d+:\d+)/i);
                                const modelMatch = analysis.match(/\*\*BEST MODEL:\*\*\s*(.+)/i);
                                const charMatch = analysis.match(/\*\*DETECTED CHARACTERS:\*\*\s*(.+)/i);

                                parsedPrompt = promptMatch?.[1]?.trim() || null;
                                parsedNegative = negMatch?.[1]?.trim() || null;
                                parsedAspectRatio = arMatch?.[1]?.trim() || null;
                                parsedModel = modelMatch?.[1]?.trim() || null;

                                if (charMatch?.[1] && charMatch[1].toLowerCase() !== 'none') {
                                    detectedCharacters = charMatch[1].split(',').map(c => c.trim()).filter(Boolean);
                                }

                                // Auto-recommend Nano Banana Pro if famous characters detected
                                if (detectedCharacters.length > 0 && !parsedModel?.toLowerCase().includes('nano banana')) {
                                    parsedModel = 'Nano Banana Pro';
                                }
                            }

                            return {
                                success: true,
                                focus,
                                imageIndex,
                                imageUrl,
                                analysis,
                                // Parsed structured data for quick-generate UI
                                parsedPrompt,
                                parsedNegative,
                                parsedAspectRatio,
                                parsedModel,
                                detectedCharacters,
                                hasFamousCharacters: detectedCharacters.length > 0,
                                creditsUsed: charge.creditsUsed,
                            };
                        } catch (error: unknown) {
                            const safe = sanitizeProviderError(error, { context: 'design-agent:reverse-engineer' });
                            return { success: false, error: safe.message };
                        }
                    },
                }),
                list_templates: tool({
                    description: 'Browse and search prompt templates from the library. FREE. Use when user asks about templates, prompt library, or wants template suggestions.',
                    parameters: z.object({
                        search: z.string().optional().describe('Search term for template title/description'),
                        category: z.string().optional().describe('Filter by category (general, portrait, product, social_media, landscape, anime, etc.)'),
                        mine: z.boolean().optional().default(false).describe('If true, only show user\'s own templates'),
                    }),
                    // @ts-expect-error - AI SDK types mismatch
                    execute: async ({ search, category, mine }: { search?: string; category?: string; mine?: boolean }) => {
                        try {
                            const where: any = {};
                            if (mine) {
                                where.userId = userId;
                            } else {
                                where.OR = [{ isPublic: true }, { userId }];
                            }
                            if (category) where.category = category;
                            if (search) {
                                where.AND = [{
                                    OR: [
                                        { title: { contains: search, mode: 'insensitive' } },
                                        { description: { contains: search, mode: 'insensitive' } },
                                        { tags: { has: search.toLowerCase() } },
                                    ],
                                }];
                            }
                            const templates = await prisma.promptTemplate.findMany({
                                where,
                                orderBy: [{ useCount: 'desc' }, { createdAt: 'desc' }],
                                take: 10,
                                select: { id: true, title: true, description: true, category: true, variables: true, useCount: true, isPublic: true, recommendedModel: true },
                            });
                            return { success: true, templates, count: templates.length, message: templates.length > 0 ? `Found ${templates.length} template(s).` : 'No templates found.' };
                        } catch (e: any) {
                            return { success: false, error: e.message || 'Failed to list templates' };
                        }
                    },
                }),
                use_template: tool({
                    description: `Use a prompt template by filling in its variables. Returns a ready-to-use prompt. Then call generate_image with the result.`,
                    parameters: z.object({
                        templateId: z.string().describe('The template ID to use'),
                        variables: z.record(z.string(), z.string()).optional().describe('Key-value pairs to fill template variables, e.g., {"SUBJECT": "Donald Trump", "STYLE": "cyberpunk"}'),
                    }),
                    // @ts-expect-error - AI SDK types mismatch
                    execute: async ({ templateId, variables = {} }: { templateId: string; variables?: Record<string, string> }) => {
                        try {
                            const charge = await chargeToolCredits('use_template');
                            const template = await prisma.promptTemplate.findUnique({ where: { id: templateId } });
                            if (!template) return { success: false, error: 'Template not found' };

                            // Fill variables
                            let filledPrompt = template.prompt;
                            let filledNegative = template.negativePrompt || '';
                            const templateVars = (template.variables as string[]) || [];
                            const unfilledVars: string[] = [];

                            for (const v of templateVars) {
                                const val = variables[v] || variables[v.toLowerCase()] || variables[v.toUpperCase()];
                                if (val) {
                                    const regex = new RegExp(`\\{\\{${v}\\}\\}`, 'gi');
                                    filledPrompt = filledPrompt.replace(regex, val);
                                    filledNegative = filledNegative.replace(regex, val);
                                } else {
                                    unfilledVars.push(v);
                                }
                            }

                            // Increment use count
                            await prisma.promptTemplate.update({ where: { id: templateId }, data: { useCount: { increment: 1 } } });

                            return {
                                success: true,
                                prompt: filledPrompt,
                                negativePrompt: filledNegative || null,
                                aspectRatio: template.aspectRatio,
                                recommendedModel: template.recommendedModel,
                                unfilledVariables: unfilledVars.length > 0 ? unfilledVars : null,
                                creditsUsed: charge.creditsUsed,
                                message: unfilledVars.length > 0
                                    ? `Template ready but ${unfilledVars.length} variable(s) unfilled: ${unfilledVars.join(', ')}`
                                    : 'Template ready! Use this prompt with generate_image.',
                            };
                        } catch (e: any) {
                            return { success: false, error: e.message || 'Failed to use template' };
                        }
                    },
                }),
                save_template: tool({
                    description: `Save a prompt as a reusable template in the library. Use {{VARIABLE}} syntax for dynamic parts. Use when user says "save this as template", "add to library", or after reverse-engineering.`,
                    parameters: z.object({
                        title: z.string().describe('Template title'),
                        prompt: z.string().describe('Template prompt text with {{VARIABLE}} placeholders'),
                        negativePrompt: z.string().optional(),
                        description: z.string().optional(),
                        category: z.string().optional().default('general'),
                        tags: z.array(z.string()).optional(),
                        aspectRatio: z.string().optional(),
                        recommendedModel: z.string().optional(),
                        isPublic: z.boolean().optional().default(false),
                    }),
                    // @ts-expect-error - AI SDK types mismatch
                    execute: async (params: { title: string; prompt: string; negativePrompt?: string; description?: string; category?: string; tags?: string[]; aspectRatio?: string; recommendedModel?: string; isPublic?: boolean }) => {
                        try {
                            const charge = await chargeToolCredits('save_template');
                            const variables = (params.prompt.match(/\{\{(\w+)\}\}/g) || []).map(m => m.replace(/[{}]/g, ''));
                            const template = await prisma.promptTemplate.create({
                                data: {
                                    userId,
                                    title: params.title.trim(),
                                    description: params.description?.trim() || null,
                                    prompt: params.prompt.trim(),
                                    negativePrompt: params.negativePrompt?.trim() || null,
                                    variables: [...new Set(variables)],
                                    category: params.category || 'general',
                                    tags: params.tags || [],
                                    aspectRatio: params.aspectRatio || null,
                                    recommendedModel: params.recommendedModel || null,
                                    isPublic: params.isPublic ?? false,
                                },
                            });
                            return { success: true, templateId: template.id, title: template.title, variables: [...new Set(variables)], creditsUsed: charge.creditsUsed, message: `Saved template "${template.title}" with ${variables.length} variable(s).` };
                        } catch (e: any) {
                            return { success: false, error: e.message || 'Failed to save template' };
                        }
                    },
                }),
                delete_template: tool({
                    description: `Delete one of your prompt templates. Pass confirm:true to actually delete.`,
                    parameters: z.object({
                        templateId: z.string().describe('The template ID to delete'),
                        confirm: z.boolean().optional().default(false).describe('Must be true to actually delete. If false, returns template details for confirmation.'),
                    }),
                    // @ts-expect-error - AI SDK types mismatch
                    execute: async ({ templateId, confirm = false }: { templateId: string; confirm?: boolean }) => {
                        try {
                            const template = await prisma.promptTemplate.findUnique({ where: { id: templateId } });
                            if (!template) return { success: false, error: 'Template not found' };
                            if (template.userId !== userId) return { success: false, error: 'You can only delete your own templates' };

                            if (!confirm) {
                                return { success: false, needsConfirmation: true, template: { id: template.id, title: template.title, useCount: template.useCount }, message: `Are you sure you want to delete "${template.title}"? It has been used ${template.useCount} times. Call delete_template again with confirm:true to proceed.` };
                            }

                            const charge = await chargeToolCredits('delete_template');
                            await prisma.promptTemplate.delete({ where: { id: templateId } });
                            return { success: true, creditsUsed: charge.creditsUsed, message: `Deleted template "${template.title}".` };
                        } catch (e: any) {
                            return { success: false, error: e.message || 'Failed to delete template' };
                        }
                    },
                }),
                propose_prompt_template: tool({
                    description: `Analyse a draft prompt and propose a reusable template with dynamic variables + tappable quick-questions asking the user what should stay the same vs change. Does NOT save. Use when the user wants to reuse / variation / save a prompt, or asks to make a template / a series / "each time X will change". After this call, relay the returned quickQuestions to the user as short tappable options and wait for their answers before calling save_prompt_template.`,
                    parameters: z.object({
                        draftPrompt: z.string().describe('The prompt body to turn into a template.'),
                        userIntent: z.string().optional().describe('Optional — what the user wants to vary in future runs.'),
                        maxVariables: z.number().optional().describe('Cap on suggested variables (default 4, max 6).'),
                    }),
                    // @ts-expect-error - AI SDK types mismatch
                    execute: async (args: any) => {
                        return executeDesignTool('propose_prompt_template', args, {
                            userId,
                            chatId: (typeof chatId === 'string' ? chatId : 'web'),
                            brand: {},
                            assets: [],
                        } as any);
                    },
                }),
                save_prompt_template: tool({
                    description: `Persist a prompt template after the user has confirmed which fields should be dynamic. The template body must use {variableName} tokens; style/scene/outfit/composition should stay baked into the body and NOT be variables unless the user asked to vary them. Variables may be objects {name, displayName} or bare strings — both work.`,
                    parameters: z.object({
                        title: z.string().describe('Short human title, 3+ chars.'),
                        description: z.string().optional(),
                        promptTemplate: z.string().describe('Prompt body with {variableName} tokens.'),
                        variables: z.array(
                            z.union([
                                z.string().describe('Shortcut: just the variable name.'),
                                z.object({
                                    name: z.string(),
                                    displayName: z.string().optional(),
                                    description: z.string().optional(),
                                    defaultValue: z.string().optional(),
                                    examples: z.array(z.string()).optional(),
                                    required: z.boolean().optional(),
                                }),
                            ])
                        ).optional().describe('Any {tokens} not declared here will be auto-added from the promptTemplate.'),
                        recommendedModel: z.string().optional(),
                        aspectRatio: z.string().optional(),
                        tags: z.array(z.string()).optional(),
                    }),
                    // @ts-expect-error - AI SDK types mismatch
                    execute: async (args: any) => {
                        const charge = await chargeToolCredits('save_prompt_template');
                        const result = await executeDesignTool('save_prompt_template', args, {
                            userId,
                            chatId: (typeof chatId === 'string' ? chatId : 'web'),
                            brand: {},
                            assets: [],
                        } as any);
                        return { ...result, creditsUsed: charge.creditsUsed, remainingCredits: charge.remainingCredits };
                    },
                }),
                list_prompt_templates: tool({
                    description: `List the user's saved prompt templates. Use when the user asks about their templates or wants to rerun one. After retrieving, ask them to supply values for each variable and then substitute into the prompt and call generate_image.`,
                    parameters: z.object({
                        search: z.string().optional().describe('Keyword filter on title/description/tags.'),
                        limit: z.number().optional().describe('Default 10, max 25.'),
                    }),
                    // @ts-expect-error - AI SDK types mismatch
                    execute: async (args: any) => {
                        return executeDesignTool('list_prompt_templates', args, {
                            userId,
                            chatId: (typeof chatId === 'string' ? chatId : 'web'),
                            brand: {},
                            assets: [],
                        } as any);
                    },
                }),
                query_history: tool({
                    description: `Search the user's image generation history. Use when user asks about previous designs or wants to find old images.`,
                    parameters: z.object({
                        promptSearch: z.string().optional().describe('Search term to match against generation prompts - can include multiple words like "cars trucks vans"'),
                        relatedTerms: z.string().optional().describe('Additional related search terms to expand the search (e.g., "vehicle automobile automotive")'),
                        projectName: z.string().optional().describe('Filter by project name'),
                        dateFrom: z.string().optional().describe('Start date in ISO format (e.g., "2026-01-01")'),
                        dateTo: z.string().optional().describe('End date in ISO format (e.g., "2026-12-31")'),
                        limit: z.number().optional().default(10).describe('Max results (1-50)'),
                    }),
                    // @ts-expect-error - AI SDK types mismatch
                    execute: async ({ promptSearch, relatedTerms, projectName, dateFrom, dateTo, limit: resultLimit = 10 }: {
                        promptSearch?: string;
                        relatedTerms?: string;
                        projectName?: string;
                        dateFrom?: string;
                        dateTo?: string;
                        limit?: number;
                    }) => {
                        try {
                            const charge = await chargeToolCredits('query_history');
                            const take = Math.min(Math.max(resultLimit, 1), 50);
                            const where: any = { userId };

                            // Build OR conditions for keyword search with expanded terms
                            const orConditions: any[] = [];
                            
                            if (promptSearch) {
                                const searchTerms = promptSearch.toLowerCase().split(/\s+/).filter(t => t.length > 0);
                                for (const term of searchTerms) {
                                    orConditions.push({ prompt: { contains: term, mode: 'insensitive' } });
                                }
                            }
                            
                            if (relatedTerms) {
                                const related = relatedTerms.toLowerCase().split(/\s+/).filter(t => t.length > 0);
                                for (const term of related) {
                                    orConditions.push({ prompt: { contains: term, mode: 'insensitive' } });
                                }
                            }
                            
                            if (orConditions.length > 0) {
                                where.OR = orConditions;
                            }

                            if (dateFrom || dateTo) {
                                const createdAt: any = {};
                                if (dateFrom) createdAt.gte = new Date(dateFrom);
                                if (dateTo) createdAt.lte = new Date(dateTo);
                                where.createdAt = createdAt;
                            }
                            if (projectName) {
                                where.project = { name: { equals: projectName.trim(), mode: 'insensitive' } };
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

                            // Extract image URLs for UI display (matches generate_image format)
                            const imageUrls = generations.map(g => g.imageUrl).filter(Boolean);

                            return {
                                success: true,
                                images: imageUrls,
                                results: generations.map(g => ({
                                    imageUrl: g.imageUrl,
                                    prompt: g.prompt,
                                    projectName: g.project?.name || null,
                                    createdAt: g.createdAt,
                                })),
                                count: generations.length,
                                searchTerms: promptSearch,
                                relatedTerms: relatedTerms,
                                message: generations.length > 0
                                    ? `Found ${generations.length} generation(s).`
                                    : 'No matching generations found.',
                            };
                        } catch (error: unknown) {
                            const safe = sanitizeProviderError(error, { context: 'design-agent:history' });
                            return { success: false, error: safe.message };
                        }
                    },
                }),
            },
            // AI SDK v5+ replaced maxSteps with stopWhen. Without it, streamText
            // stops after 1 step and tool_calls never execute — the bot says
            // "I'll do that" and goes silent.
            stopWhen: stepCountIs(10),
            onStepFinish: ({ stepType, toolCalls, text }) => {
                if (toolCalls && toolCalls.length > 0) {
                    console.log(`[DesignAgent] Step finished: ${stepType}, tools: [${toolCalls.map((t: any) => t.toolName).join(', ')}], has follow-up text: ${!!text?.trim()}`);
                }
            },
        });

        // Return the stream with sessionId + credit info headers
        // AI SDK v6: use toUIMessageStreamResponse for useChat compatibility
        const headers: Record<string, string> = {
            'X-Credits-Used': String(messageCreditCost),
            'X-Credits-Remaining': String(remainingCredits),
        };
        if (sessionId) {
            headers['X-Session-Id'] = sessionId;
        }

        return result.toUIMessageStreamResponse({ headers });
    } catch (error: unknown) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        if (errorMessage.includes('schema') || errorMessage.includes('ModelMessage')) {
            console.error('[DesignAgent] Schema validation failed — likely invalid message format.');
            console.error('[DesignAgent] Error details:', JSON.stringify(error, null, 2));
        }
        const safe = sanitizeProviderError(error, { context: 'design-agent:chat' });
        return new Response(JSON.stringify({ error: safe.message }), {
            status: safe.status,
            headers: { 'Content-Type': 'application/json' }
        });
    }
}


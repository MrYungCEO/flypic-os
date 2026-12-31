import { createOpenAI } from '@ai-sdk/openai';
import { streamText, tool } from 'ai';
import { z } from 'zod';
import { getPublicVisualWorkflows, getUserVisualWorkflows } from '@/app/admin/visualWorkflowActions';
import { sanitizeProviderError } from '@/lib/errors';
import { auth } from '@clerk/nextjs/server';
import { resolveOpenRouterKey } from '@/lib/openrouter';

export const maxDuration = 60;

// OpenRouter client is built per request so a signed-in user's own (BYOK)
// key is used when they have one; otherwise the platform key.
async function getOpenRouterClient() {
    const { userId } = await auth().catch(() => ({ userId: null }));
    const { key } = await resolveOpenRouterKey(userId);
    return createOpenAI({ baseURL: 'https://openrouter.ai/api/v1', apiKey: key ?? '' });
}

export async function POST(req: Request) {
    const body = await req.json();
    const { messages, textModel, imageModel } = body;

    // Safety check
    if (!messages || !Array.isArray(messages)) {
        return new Response(JSON.stringify({ error: 'Messages array required' }), { 
            status: 400,
            headers: { 'Content-Type': 'application/json' }
        });
    }

    // Use selected model or default
    const modelId = textModel || 'deepseek/deepseek-v3.2';

    const openai = await getOpenRouterClient();
    const result = streamText({
        model: openai(modelId),
        messages,
        system: `You are an AI assistant for FlyPic Studio, a powerful creative platform for generating and editing images and 3D scenes.
    
You have access to several tools:
- generate_image: Generate images based on a text prompt.
- list_workflows: List the user's personal and community workflows.
- get_history: Get the user's recent generation history.

When a user asks to generate an image, use the generate_image tool. 
When they ask about workflows, use list_workflows.

Be helpful, concise, and creative. When you generate an image, describe what you're creating and show the result.`,
        tools: {
            generate_image: tool({
                description: 'Generate an image based on a prompt',
                parameters: z.object({
                    prompt: z.string().describe('The prompt for the image'),
                    aspectRatio: z.string().optional().describe('Aspect ratio e.g. "1:1", "16:9"'),
                    model: z.string().optional().describe('Model ID'),
                }),
                execute: async (args: any) => {
                    const { prompt, aspectRatio, model } = args;
                    console.log(`[Agent] Generating image: ${prompt}`);
                    try {
                        const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
                        const cookieHeader = req.headers.get('cookie') || '';

                        const response = await fetch(`${baseUrl}/api/generate`, {
                            method: 'POST',
                            headers: {
                                'Content-Type': 'application/json',
                                'Cookie': cookieHeader
                            },
                            body: JSON.stringify({
                                action: 'generate',
                                prompt,
                                aspectRatio: aspectRatio || '1:1',
                                model: model || imageModel
                            })
                        });

                        if (!response.ok) {
                            const errorText = await response.text();
                            const safe = sanitizeProviderError(`upstream ${response.status}: ${errorText}`, { context: 'agent:generate-tool' });
                            return { error: safe.message };
                        }

                        const data = await response.json();
                        console.log('[Agent] Generation result:', data);
                        return { 
                            success: true,
                            imageUrl: data.imageUrl,
                            message: `Generated image for: "${prompt}"`
                        };
                    } catch (error: unknown) {
                        const safe = sanitizeProviderError(error, { context: 'agent:generate-tool' });
                        return { error: safe.message };
                    }
                },
            }),
            list_workflows: tool({
                description: 'List available visual workflows',
                parameters: z.object({}),
                execute: async () => {
                    try {
                        const [personal, community] = await Promise.all([
                            getUserVisualWorkflows(),
                            getPublicVisualWorkflows()
                        ]);

                        const personalNames = personal.map((w: any) => w.name).join(', ') || 'None';
                        const communityNames = community.map((w: any) => w.name).join(', ') || 'None';

                        return {
                            personal: personalNames,
                            community: communityNames
                        };
                    } catch (error: unknown) {
                        const safe = sanitizeProviderError(error, { context: 'agent:list-workflows' });
                        return { error: safe.message };
                    }
                },
            }),
            get_history: tool({
                description: 'Get recent generation history',
                parameters: z.object({ count: z.number().optional() }),
                execute: async ({ count }: { count?: number }) => {
                    return { history: ["(History access requires direct DB access, currently simulated)"] };
                },
            })
        },
    });

    return result.toTextStreamResponse();
}

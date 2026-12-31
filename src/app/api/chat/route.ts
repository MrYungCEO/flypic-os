
import { createOpenAI } from '@ai-sdk/openai';
import { streamText, tool } from 'ai';
import { z } from 'zod';
import { getPublicVisualWorkflows, getUserVisualWorkflows } from '@/app/admin/visualWorkflowActions';
import { sanitizeProviderError } from '@/lib/errors';
import { auth } from '@clerk/nextjs/server';
import { resolveOpenRouterKey } from '@/lib/openrouter';

export const maxDuration = 30;

// OpenRouter client is built per request so a signed-in user's own (BYOK)
// key is used when they have one; otherwise the platform key.
async function getOpenRouterClient() {
    const { userId } = await auth().catch(() => ({ userId: null }));
    const { key } = await resolveOpenRouterKey(userId);
    return createOpenAI({ baseURL: 'https://openrouter.ai/api/v1', apiKey: key ?? '' });
}

interface GenerateImageParams {
    prompt: string;
    aspectRatio?: string;
    model?: string;
}

export async function POST(req: Request) {
    const body = await req.json();
    const messages = body.messages || [];
    
    // Safety check
    if (!Array.isArray(messages)) {
        return new Response(JSON.stringify({ error: 'Messages array required' }), { 
            status: 400,
            headers: { 'Content-Type': 'application/json' }
        });
    }

    const openai = await getOpenRouterClient();
    const result = streamText({
        model: openai('google/gemini-2.0-flash-001'),
        messages,
        system: `You are an AI assistant for FlyPic Studio, a powerful creative platform for generating and editing images and 3D scenes.
    
    You have access to several tools:
    - generate_image: Generate images based on a text prompt.
    - list_workflows: List the user's personal and community workflows.
    - get_history: Get the user's recent generation history.
    
    When a user asks to generate an image, use the generate_image tool. 
    When they ask about workflows, use list_workflows.
    
    When showing history results, format your response with the images array so the HistoryImageGrid component renders them in a gallery. Include the image URL, prompt, and createdAt timestamp for each image.
    
    Be helpful, concise, and creative.`,
        tools: {
            generate_image: tool({
                description: 'Generate an image based on a prompt',
                parameters: z.object({
                    prompt: z.string().describe('The prompt for the image'),
                    aspectRatio: z.string().optional().describe('Aspect ratio e.g. "1:1", "16:9"'),
                    model: z.string().optional().describe('Model ID'),
                }),
                // @ts-ignore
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
                                aspectRatio,
                                model
                            })
                        });

                        if (!response.ok) {
                            const errorText = await response.text();
                            const safe = sanitizeProviderError(`upstream ${response.status}: ${errorText}`, { context: 'chat:generate-tool' });
                            return { error: safe.message };
                        }

                        const data = await response.json();
                        return { images: [data.imageUrl] };
                    } catch (error: unknown) {
                        const safe = sanitizeProviderError(error, { context: 'chat:generate-tool' });
                        return { error: safe.message };
                    }
                },
            }),
            list_workflows: tool({
                description: 'List available visual workflows',
                parameters: z.object({}),
                // @ts-ignore
                execute: async () => {
                    try {
                        const [personal, community] = await Promise.all([
                            getUserVisualWorkflows(),
                            getPublicVisualWorkflows()
                        ]);

                        // Explicitly define types implicitly via map to avoid any
                        const personalNames = personal.map((w: any) => w.name).join(', ') || 'None';
                        const communityNames = community.map((w: any) => w.name).join(', ') || 'None';

                        return {
                            personal: personalNames,
                            community: communityNames
                        };
                    } catch (error: unknown) {
                        const safe = sanitizeProviderError(error, { context: 'chat:list-workflows' });
                        return { error: safe.message };
                    }
                },
            }),
            get_history: tool({
                description: 'Get recent generation history',
                parameters: z.object({ count: z.number().optional() }),
                // @ts-ignore
                execute: async ({ count }: { count?: number }) => {
                    return { history: ["(History access requires direct DB access, currently simulated)"] };
                },
            })
        },
    });

    return result.toUIMessageStreamResponse();
}

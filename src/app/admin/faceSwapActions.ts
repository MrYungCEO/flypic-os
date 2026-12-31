'use server';

import { prisma } from '@/lib/db';
import { currentUser } from '@clerk/nextjs/server';
import { requireUserProviderKey } from '@/lib/byok/resolve';

// Helper to get API key with DB fallback
async function getApiKey(keyName: string): Promise<string | undefined> {
    let key = process.env[keyName];
    if (!key) {
        const config = await prisma.config.findUnique({
            where: { key: keyName }
        });
        key = config?.value;
    }
    return key;
}

export async function performFaceSwapAction(
    sourceFace: string,
    targetBody: string,
    prompt: string | undefined,
    count: number = 1,
    skinTone?: 'white' | 'light-brown' | 'dark-brown',
    famousPersonName?: string
) {
    const user = await currentUser();
    if (!user) throw new Error("Unauthorized");

    // Pure BYOK: runs on the user's own OpenRouter key (throws provider_setup_required otherwise).
    const apiKey = await requireUserProviderKey(user.id, 'openrouter');

    // Construct the prompt
    let instructions = "Perform a high-quality face swap. Replace the face in the second image (target body) with the face from the first image (source face). Maintain the lighting, shadows, and angle of the target body strictly.";

    if (skinTone) {
        instructions += ` Ensure the skin tone of the result matches the '${skinTone}' tone significantly.`;
    }

    if (famousPersonName) {
        instructions += ` The source face belongs to ${famousPersonName}, ensure the likeness is preserved.`;
    }

    if (prompt) {
        instructions += ` Additional instructions: ${prompt}`;
    }

    // Default model to a high-quality vision model capable of image editing/generation
    // Using google/gemini-2.0-flash-001 as it's often used in this project, or a capable flux/stable-diffusion if available via API
    // For "face swap" specifically via LLM, it usually generates a NEW image based on inputs.
    const model = "google/gemini-2.0-flash-001";

    try {
        const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
            method: "POST",
            headers: {
                "Authorization": `Bearer ${apiKey}`,
                "Content-Type": "application/json",
                "HTTP-Referer": process.env.NEXT_PUBLIC_SITE_URL || "https://nanocanvas.com",
                "X-Title": "Nanocanvas"
            },
            body: JSON.stringify({
                model: model,
                messages: [{
                    role: "user",
                    content: [
                        { type: "text", text: instructions },
                        { type: "image_url", image_url: { url: sourceFace } },
                        { type: "image_url", image_url: { url: targetBody } }
                    ]
                }],
                modalities: ["image"], // ensure we ask for image output if supported, though for some models it's implied by prompt
                // Some models require specific tools or parameters for image generation vs text. 
                // Assuming this model supports "image to image" or "multi-image to image" generation via standard chat completions with image output.
                // If not, we might need a specific face-swap provider, but sticking to general infrastructure for now.
            })
        });

        if (!response.ok) {
            const errorText = await response.text();
            console.error("OpenRouter Face Swap Error:", response.status, errorText);
            throw new Error(`Face swap failed: ${response.status}`);
        }

        const data = await response.json();
        const imageUrl = data.choices?.[0]?.message?.images?.[0]?.image_url?.url
            || data.choices?.[0]?.message?.content; // fallback if some models return url in content for simple image gen

        // Check if we got a valid image URL (some text models might just describe it if they fail to generate)
        if (!imageUrl || (!imageUrl.startsWith('http') && !imageUrl.startsWith('data:'))) {
            // Try to see if there is image content in parts (Gemini style) if OpenRouter passes it through differently?
            // But usually OpenRouter standardizes to choices[0].message.images for image gen models.
            console.warn("No valid image URL found in response:", JSON.stringify(data));
            throw new Error("AI failed to generate an image result.");
        }


        return [imageUrl];

    } catch (error) {
        console.error("Face Swap Action Exception:", error);
        throw error;
    }
}

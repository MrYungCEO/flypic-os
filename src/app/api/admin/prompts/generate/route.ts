import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { auth, currentUser } from "@clerk/nextjs/server";
import { generateText } from "@/services/geminiService"; // We will use generateText alias from service which calls the shared lib in effect

export const maxDuration = 60;

export async function POST(req: Request) {
    try {
        const { userId } = await auth();
        if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

        const body = await req.json();
        const { topic, amount } = body;

        if (!topic) return NextResponse.json({ error: "Topic is required" }, { status: 400 });

        // fetch system prompt
        const sysPromptSettings = await prisma.systemPrompt.findUnique({
            where: { name: 'PromptGenerator' }
        });

        const systemPrompt = sysPromptSettings?.content ||
            `You are an expert prompt engineer for AI image generation models like Stable Diffusion and Flux. 
            Generate ${amount || 5} distinct, high-quality, creative image generation prompts based on the user's topic.
            Each prompt should be detailed, including style, lighting, and composition keywords.
            Return ONLY a valid JSON array of strings. No markdown, no other text.`;

        const userPrompt = `Topic: ${topic}`;

        // Uses a cheap text model for this
        const result = await generateText(
            'google/gemini-2.0-flash-001', // or 'google/gemini-pro'
            systemPrompt,
            userPrompt
        );

        let prompts = [];
        try {
            // Clean up code blocks if present
            let content = result.text.replace(/```json/g, '').replace(/```/g, '').trim();
            prompts = JSON.parse(content);
        } catch (e) {
            console.error("Failed to parse AI response:", result.text);
            // Fallback: split by newlines if array parse fails
            prompts = result.text.split('\n').filter(p => p.trim().length > 10);
        }

        return NextResponse.json({ prompts });

    } catch (error: any) {
        console.error("Prompt Generation Error:", error);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}

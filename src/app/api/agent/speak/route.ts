import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export async function POST(req: Request) {
    try {
        const { text } = await req.json();

        const config = await prisma.agentConfiguration.findFirst();
        if (!config || !config.elevenLabsKey || !config.elevenLabsVoiceId) {
            return new NextResponse("TTS Config Missing", { status: 400 });
        }

        // Simple fetch to ElevenLabs API to get audio blob
        // Using fetch directly is often easier for streaming audio back than the node client which handles files
        // But the user installed `elevenlabs-node`. Let's use simple fetch for stream.

        const response = await fetch(
            `https://api.elevenlabs.io/v1/text-to-speech/${config.elevenLabsVoiceId}`,
            {
                method: "POST",
                headers: {
                    "xi-api-key": config.elevenLabsKey,
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    text,
                    model_id: "eleven_monolingual_v1", // or turbo
                    voice_settings: { stability: 0.5, similarity_boost: 0.75 }
                }),
            }
        );

        if (!response.ok) {
            const err = await response.text();
            console.error("ElevenLabs Error:", err);
            return new NextResponse(err, { status: response.status });
        }

        // Return audio stream
        return new NextResponse(response.body, {
            headers: { "Content-Type": "audio/mpeg" }
        });

    } catch (error) {
        console.error("[TTS_ERROR]", error);
        return new NextResponse("Internal Error", { status: 500 });
    }
}

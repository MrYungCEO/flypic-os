import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { currentUser } from "@clerk/nextjs/server";

export async function GET() {
    try {
        const user = await currentUser();
        if (!user) return new NextResponse("Unauthorized", { status: 401 });

        // Fetch user role to ensure admin (optional, for now just allow logged in users or implement strict admin check)
        // const dbUser = await prisma.user.findUnique({ where: { id: user.id } });
        // if (dbUser?.role !== 'admin') return new NextResponse("Forbidden", { status: 403 });

        // Find or create the config (singleton pattern logic)
        // We'll assume one global config for now, or per user if personal?
        // User request implied a "system" agent, but let's make it scoped to the system for now.
        // Or actually, let's just get the first one or create default.

        let config = await prisma.agentConfiguration.findFirst();

        if (!config) {
            config = await prisma.agentConfiguration.create({
                data: {
                    name: "StickyAgent",
                    systemPrompt: "You are a helpful AI assistant.",
                    enabledTools: ["generate_image", "edit_image", "get_history", "trigger_workflow", "schedule_workflow"],
                }
            });
        }

        return NextResponse.json(config);
    } catch (error) {
        console.error("[AGENT_CONFIG_GET]", error);
        return new NextResponse("Internal Error", { status: 500 });
    }
}

export async function POST(req: Request) {
    try {
        const user = await currentUser();
        if (!user) return new NextResponse("Unauthorized", { status: 401 });

        const body = await req.json();
        const { systemPrompt, elevenLabsKey, elevenLabsVoiceId, enabledTools, isActive } = body;

        // Update the singleton config
        // We find first again to get ID
        let config = await prisma.agentConfiguration.findFirst();

        if (config) {
            config = await prisma.agentConfiguration.update({
                where: { id: config.id },
                data: {
                    systemPrompt,
                    elevenLabsKey, // Note: In prod, encrypt this!
                    elevenLabsVoiceId,
                    enabledTools,
                    isActive
                }
            });
        } else {
            config = await prisma.agentConfiguration.create({
                data: {
                    systemPrompt,
                    elevenLabsKey,
                    elevenLabsVoiceId,
                    enabledTools,
                    isActive
                }
            });
        }

        return NextResponse.json(config);
    } catch (error) {
        console.error("[AGENT_CONFIG_POST]", error);
        return new NextResponse("Internal Error", { status: 500 });
    }
}

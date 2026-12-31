import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { auth } from "@clerk/nextjs/server";

export async function GET(req: Request) {
    try {
        const { userId } = await auth();
        if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

        const url = new URL(req.url);
        const name = url.searchParams.get('name') || 'PromptGenerator';

        const systemPrompt = await prisma.systemPrompt.findUnique({
            where: { name }
        });

        return NextResponse.json({ systemPrompt });
    } catch (error: any) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}

export async function POST(req: Request) {
    try {
        const { userId } = await auth();
        if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

        // Admin check here if enforced

        const body = await req.json();
        const { name, content, description } = body;

        if (!name || !content) return NextResponse.json({ error: "Missing name or content" }, { status: 400 });

        const systemPrompt = await prisma.systemPrompt.upsert({
            where: { name },
            update: { content, description, createdBy: userId },
            create: { name, content, description, createdBy: userId }
        });

        return NextResponse.json({ systemPrompt });
    } catch (error: any) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}

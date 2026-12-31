import { NextResponse } from 'next/server';
import { currentUser } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

async function checkAdmin() {
    const user = await currentUser();
    if (!user) throw new Error('Not authenticated');
    const dbUser = await prisma.user.findUnique({ where: { id: user.id }, select: { role: true } });
    if (dbUser?.role !== 'admin') throw new Error('Not admin');
    return user;
}

// GET - List all system prompts
export async function GET() {
    try {
        await checkAdmin();
        const prompts = await prisma.systemPrompt.findMany({
            orderBy: { updatedAt: 'desc' },
        });
        return NextResponse.json({ prompts });
    } catch (e: any) {
        return NextResponse.json({ error: e.message }, { status: e.message === 'Not admin' ? 403 : 401 });
    }
}

// POST - Create system prompt
export async function POST(req: Request) {
    try {
        const user = await checkAdmin();
        const { name, content, description } = await req.json();

        if (!name?.trim() || !content?.trim()) {
            return NextResponse.json({ error: 'Name and content required' }, { status: 400 });
        }

        const prompt = await prisma.systemPrompt.upsert({
            where: { name: name.trim() },
            create: {
                name: name.trim(),
                content: content.trim(),
                description: description?.trim() || null,
                createdBy: user.id,
            },
            update: {
                content: content.trim(),
                description: description?.trim() || null,
            },
        });

        return NextResponse.json({ success: true, prompt });
    } catch (e: any) {
        return NextResponse.json({ error: e.message }, { status: e.message === 'Not admin' ? 403 : 500 });
    }
}

// PUT - Update system prompt
export async function PUT(req: Request) {
    try {
        await checkAdmin();
        const { id, content, description } = await req.json();

        if (!id) return NextResponse.json({ error: 'ID required' }, { status: 400 });

        const prompt = await prisma.systemPrompt.update({
            where: { id },
            data: {
                content: content?.trim(),
                ...(description !== undefined ? { description: description?.trim() || null } : {}),
            },
        });

        return NextResponse.json({ success: true, prompt });
    } catch (e: any) {
        return NextResponse.json({ error: e.message }, { status: 500 });
    }
}

// DELETE - Delete system prompt
export async function DELETE(req: Request) {
    try {
        await checkAdmin();
        const { searchParams } = new URL(req.url);
        const id = searchParams.get('id');

        if (!id) return NextResponse.json({ error: 'ID required' }, { status: 400 });

        await prisma.systemPrompt.delete({ where: { id } });
        return NextResponse.json({ success: true });
    } catch (e: any) {
        return NextResponse.json({ error: e.message }, { status: 500 });
    }
}

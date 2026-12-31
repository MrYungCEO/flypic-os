import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

export async function GET() {
    try {
        const { userId } = await auth();
        if (!userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const connection = await prisma.telegramConnection.findUnique({
            where: { userId }
        });

        return NextResponse.json({ connection });
    } catch (error: any) {
        console.error('Failed to fetch telegram connection:', error);
        return NextResponse.json({ error: 'Failed to fetch connection' }, { status: 500 });
    }
}

export async function DELETE() {
    try {
        const { userId } = await auth();
        if (!userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        await prisma.telegramConnection.delete({
            where: { userId }
        });

        return NextResponse.json({ success: true });
    } catch (error: any) {
        console.error('Failed to disconnect telegram:', error);
        return NextResponse.json({ error: 'Failed to disconnect' }, { status: 500 });
    }
}

// This would be called by the Telegram bot webhook to connect a user
export async function POST(req: Request) {
    try {
        const { userId, chatId, username, firstName } = await req.json();

        if (!userId || !chatId) {
            return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
        }

        const connection = await prisma.telegramConnection.upsert({
            where: { userId },
            update: {
                chatId,
                username,
                firstName,
                isActive: true,
                connectedAt: new Date()
            },
            create: {
                userId,
                chatId,
                username,
                firstName,
                isActive: true
            }
        });

        return NextResponse.json({ connection });
    } catch (error: any) {
        console.error('Failed to connect telegram:', error);
        return NextResponse.json({ error: 'Failed to connect' }, { status: 500 });
    }
}

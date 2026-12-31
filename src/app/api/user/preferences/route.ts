import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

// GET — fetch user preferences (theme, etc.)
export async function GET() {
    try {
        const { userId } = await auth();
        if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        const prefs = await prisma.userPreference.findUnique({
            where: { userId },
            select: { themeId: true },
        });

        return NextResponse.json({ themeId: prefs?.themeId || null });
    } catch (e: any) {
        return NextResponse.json({ error: e.message }, { status: 500 });
    }
}

// PATCH — update user preferences
export async function PATCH(req: Request) {
    try {
        const { userId } = await auth();
        if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        const { themeId } = await req.json();

        await prisma.userPreference.upsert({
            where: { userId },
            create: {
                userId,
                themeId: themeId || null,
                styles: [],
                colors: [],
                moods: [],
                platforms: [],
            },
            update: {
                themeId: themeId || null,
            },
        });

        return NextResponse.json({ success: true });
    } catch (e: any) {
        return NextResponse.json({ error: e.message }, { status: 500 });
    }
}

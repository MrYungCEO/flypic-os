import { NextResponse } from 'next/server';
import { auth, currentUser } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';
import { CURRENT_TOS_VERSION } from '@/lib/tos';

// User.email is @unique — never create with '' (one such row already exists,
// so a second '' create 500s and the acceptance never persists).
async function createEmail(userId: string): Promise<string> {
    try {
        const u = await currentUser();
        const primary = u?.emailAddresses.find(e => e.id === u.primaryEmailAddressId) ?? u?.emailAddresses[0];
        if (primary?.emailAddress) {
            const taken = await prisma.user.findUnique({ where: { email: primary.emailAddress }, select: { id: true } });
            if (!taken) return primary.emailAddress;
        }
    } catch {
        // fall through to placeholder
    }
    return `${userId}@users.flypic.ai`;
}

export async function GET() {
    try {
        const { userId } = await auth();
        if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        const user = await prisma.user.findUnique({
            where: { id: userId },
            select: { tosAcceptedAt: true, tosVersion: true },
        });

        return NextResponse.json({
            accepted: !!user?.tosAcceptedAt && user?.tosVersion === CURRENT_TOS_VERSION,
            currentVersion: CURRENT_TOS_VERSION,
            acceptedVersion: user?.tosVersion || null,
            acceptedAt: user?.tosAcceptedAt || null,
        });
    } catch {
        return NextResponse.json({ error: 'Failed to check TOS status' }, { status: 500 });
    }
}

export async function POST() {
    try {
        const { userId } = await auth();
        if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        const existing = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
        if (existing) {
            await prisma.user.update({
                where: { id: userId },
                data: { tosAcceptedAt: new Date(), tosVersion: CURRENT_TOS_VERSION },
            });
            return NextResponse.json({ accepted: true, version: CURRENT_TOS_VERSION });
        }
        await prisma.user.upsert({
            where: { id: userId },
            update: {
                tosAcceptedAt: new Date(),
                tosVersion: CURRENT_TOS_VERSION,
            },
            create: {
                id: userId,
                email: await createEmail(userId),
                credits: 50,
                tosAcceptedAt: new Date(),
                tosVersion: CURRENT_TOS_VERSION,
            },
        });

        return NextResponse.json({ accepted: true, version: CURRENT_TOS_VERSION });
    } catch {
        return NextResponse.json({ error: 'Failed to accept TOS' }, { status: 500 });
    }
}

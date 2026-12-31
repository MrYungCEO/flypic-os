import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

// GET - Check if current user is approved
export async function GET() {
    try {
        const { userId } = await auth();
        if (!userId) return NextResponse.json({ approved: false, waitlist: false });

        // Check if waitlist mode is enabled
        const config = await prisma.config.findUnique({ where: { key: 'WAITLIST_ENABLED' } });
        const waitlistEnabled = config?.value === 'true';

        if (!waitlistEnabled) {
            return NextResponse.json({ approved: true, waitlist: false });
        }

        const user = await prisma.user.findUnique({
            where: { id: userId },
            select: { isApproved: true, role: true, waitlistedAt: true },
        });

        // Admins always pass
        if (user?.role === 'admin') {
            return NextResponse.json({ approved: true, waitlist: true });
        }

        return NextResponse.json({
            approved: user?.isApproved ?? false,
            waitlist: true,
            waitlistedAt: user?.waitlistedAt,
        });
    } catch (e: any) {
        return NextResponse.json({ error: e.message }, { status: 500 });
    }
}

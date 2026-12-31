import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

/**
 * GET /api/user/engagement — fetch streak + engagement data
 * POST /api/user/engagement — update streak (call on app load)
 */

export async function GET() {
    try {
        const { userId } = await auth();
        if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        const user = await prisma.user.findUnique({
            where: { id: userId },
            select: {
                currentStreak: true,
                longestStreak: true,
                lastActiveDate: true,
                totalDaysActive: true,
                freeCreditsExpireAt: true,
                credits: true,
                subscriptionStatus: true,
                createdAt: true,
                displayName: true,
                avatarUrl: true,
                _count: { select: { generations: true } },
            },
        });

        if (!user) return NextResponse.json({ error: 'User not found' }, { status: 404 });

        // Profile completion check
        const hasReferral = await prisma.referralCode.findFirst({ where: { userId } });
        const profileCompletion = {
            hasAvatar: !!user.avatarUrl,
            hasDisplayName: !!user.displayName,
            hasGeneration: user._count.generations > 0,
            hasPlan: user.subscriptionStatus !== 'free',
            hasReferral: !!hasReferral,
        };

        return NextResponse.json({
            currentStreak: user.currentStreak,
            longestStreak: user.longestStreak,
            totalDaysActive: user.totalDaysActive,
            totalGenerations: user._count.generations,
            credits: user.credits,
            planStatus: user.subscriptionStatus,
            createdAt: user.createdAt,
            freeCreditsExpireAt: user.freeCreditsExpireAt,
            profileCompletion,
        });
    } catch (error: any) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}

export async function POST() {
    try {
        const { userId } = await auth();
        if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        const today = new Date().toISOString().split('T')[0]; // YYYY-MM-DD

        const user = await prisma.user.findUnique({
            where: { id: userId },
            select: { currentStreak: true, longestStreak: true, lastActiveDate: true, totalDaysActive: true },
        });

        if (!user) return NextResponse.json({ error: 'User not found' }, { status: 404 });

        // Already logged today
        if (user.lastActiveDate === today) {
            return NextResponse.json({ streak: user.currentStreak, updated: false });
        }

        // Calculate new streak
        const yesterday = new Date();
        yesterday.setDate(yesterday.getDate() - 1);
        const yesterdayStr = yesterday.toISOString().split('T')[0];

        let newStreak = 1;
        if (user.lastActiveDate === yesterdayStr) {
            // Consecutive day — extend streak
            newStreak = user.currentStreak + 1;
        }
        // Otherwise streak resets to 1

        const newLongest = Math.max(user.longestStreak, newStreak);

        await prisma.user.update({
            where: { id: userId },
            data: {
                currentStreak: newStreak,
                longestStreak: newLongest,
                lastActiveDate: today,
                totalDaysActive: user.totalDaysActive + 1,
            },
        });

        return NextResponse.json({ streak: newStreak, longest: newLongest, updated: true });
    } catch (error: any) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}

import { auth } from '@clerk/nextjs/server';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';

export async function GET(req: Request) {
    try {
        const { userId } = await auth();
        if (!userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const { searchParams } = new URL(req.url);
        const range = searchParams.get('range') || '30'; // days
        const days = Math.min(parseInt(range, 10) || 30, 365);

        const startDate = new Date();
        startDate.setDate(startDate.getDate() - days);

        // Fetch all data in parallel
        const [user, usageLogs, generations, allTimeGenCount] = await Promise.all([
            prisma.user.findUnique({
                where: { id: userId },
                select: { credits: true, subscriptionStatus: true, planId: true },
            }),
            prisma.designAgentUsageLog.findMany({
                where: {
                    userId,
                    createdAt: { gte: startDate },
                },
                select: {
                    action: true,
                    model: true,
                    creditsUsed: true,
                    createdAt: true,
                    success: true,
                },
                orderBy: { createdAt: 'asc' },
            }),
            prisma.generation.findMany({
                where: {
                    userId,
                    createdAt: { gte: startDate },
                },
                select: {
                    type: true,
                    quality: true,
                    createdAt: true,
                },
                orderBy: { createdAt: 'asc' },
            }),
            prisma.generation.count({ where: { userId } }),
        ]);

        if (!user) {
            return NextResponse.json({ error: 'User not found' }, { status: 404 });
        }

        // --- Daily usage aggregation (combine usage logs + generation counts) ---
        const dailyMap = new Map<string, { credits: number; generations: number }>();
        for (let d = 0; d <= days; d++) {
            const date = new Date(startDate);
            date.setDate(date.getDate() + d);
            dailyMap.set(date.toISOString().split('T')[0], { credits: 0, generations: 0 });
        }
        for (const log of usageLogs) {
            const key = log.createdAt.toISOString().split('T')[0];
            const entry = dailyMap.get(key) || { credits: 0, generations: 0 };
            entry.credits += log.creditsUsed;
            dailyMap.set(key, entry);
        }
        // Also count generations per day (each generation = ~1 credit if no usage log)
        for (const gen of generations) {
            const key = gen.createdAt.toISOString().split('T')[0];
            const entry = dailyMap.get(key) || { credits: 0, generations: 0 };
            entry.generations += 1;
            // If no usage logs exist for this day, estimate credits from generations
            if (entry.credits === 0) {
                const qualityMult = gen.quality === 'ultra' ? 2 : gen.quality === 'hd' ? 1.5 : 1;
                entry.credits += qualityMult;
            }
            dailyMap.set(key, entry);
        }
        const dailyUsage = Array.from(dailyMap.entries()).map(([date, data]) => ({
            date,
            credits: Math.round(Math.max(data.credits, data.generations) * 100) / 100,
            generations: data.generations,
        }));

        // --- Breakdown by feature (combine usage logs + generations) ---
        const featureMap = new Map<string, { credits: number; count: number }>();
        // From usage logs
        for (const log of usageLogs) {
            const action = normalizeAction(log.action);
            const existing = featureMap.get(action) || { credits: 0, count: 0 };
            existing.credits += log.creditsUsed;
            existing.count += 1;
            featureMap.set(action, existing);
        }
        // From generations (the primary source for most users)
        for (const gen of generations) {
            const type = gen.type || 'image';
            const featureName = type === 'video' ? 'Video Generation' : 'Image Generation';
            const existing = featureMap.get(featureName) || { credits: 0, count: 0 };
            const qualityMult = gen.quality === 'ultra' ? 2 : gen.quality === 'hd' ? 1.5 : 1;
            existing.credits += qualityMult;
            existing.count += 1;
            featureMap.set(featureName, existing);
        }
        const featureBreakdown = Array.from(featureMap.entries())
            .map(([name, data]) => ({
                name,
                credits: Math.round(data.credits * 100) / 100,
                count: data.count,
                avgCost: Math.round((data.credits / data.count) * 100) / 100,
            }))
            .sort((a, b) => b.credits - a.credits);

        // --- Breakdown by model ---
        const modelMap = new Map<string, { credits: number; count: number }>();
        for (const log of usageLogs) {
            if (!log.model) continue;
            const model = simplifyModelName(log.model);
            const existing = modelMap.get(model) || { credits: 0, count: 0 };
            existing.credits += log.creditsUsed;
            existing.count += 1;
            modelMap.set(model, existing);
        }
        const modelBreakdown = Array.from(modelMap.entries())
            .map(([name, data]) => ({
                name,
                credits: Math.round(data.credits * 100) / 100,
                count: data.count,
            }))
            .sort((a, b) => b.credits - a.credits)
            .slice(0, 10);

        // --- Generation type breakdown (use ALL generations, not just date-ranged) ---
        const allGenerations = await prisma.generation.findMany({
            where: { userId },
            select: { type: true },
        });
        const typeMap = new Map<string, number>();
        for (const gen of allGenerations) {
            const type = gen.type || 'image';
            typeMap.set(type, (typeMap.get(type) || 0) + 1);
        }
        const generationTypes = Array.from(typeMap.entries())
            .map(([name, count]) => ({ name, count }))
            .sort((a, b) => b.count - a.count);

        // --- Weekly aggregation ---
        const weeklyMap = new Map<string, number>();
        for (const log of usageLogs) {
            const d = log.createdAt;
            const weekStart = new Date(d);
            weekStart.setDate(weekStart.getDate() - weekStart.getDay());
            const key = weekStart.toISOString().split('T')[0];
            weeklyMap.set(key, (weeklyMap.get(key) || 0) + log.creditsUsed);
        }
        const weeklyUsage = Array.from(weeklyMap.entries())
            .map(([week, credits]) => ({
                week,
                credits: Math.round(credits * 100) / 100,
            }))
            .sort((a, b) => a.week.localeCompare(b.week));

        // --- Summary stats ---
        const logCreditsUsed = usageLogs.reduce((sum: number, l: { creditsUsed: number }) => sum + l.creditsUsed, 0);
        // If no usage logs, estimate from generations
        const totalUsed = logCreditsUsed > 0 ? logCreditsUsed : generations.length;
        const totalGenerations = allTimeGenCount;
        const rangeGenerations = generations.length;
        const successRate = usageLogs.length > 0
            ? Math.round((usageLogs.filter((l: { success: boolean }) => l.success).length / usageLogs.length) * 100)
            : 100;

        return NextResponse.json({
            balance: user.credits,
            plan: user.subscriptionStatus,
            planId: user.planId,
            summary: {
                totalUsed: Math.round(totalUsed * 100) / 100,
                totalGenerations,
                rangeGenerations,
                successRate,
                avgDailyUsage: Math.round((totalUsed / Math.max(days, 1)) * 100) / 100,
                daysInRange: days,
            },
            dailyUsage,
            weeklyUsage,
            featureBreakdown,
            modelBreakdown,
            generationTypes,
        });
    } catch (error) {
        console.error('Analytics credits error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}

function normalizeAction(action: string): string {
    const map: Record<string, string> = {
        'image_generation': 'Image Generation',
        'generate_image': 'Image Generation',
        'image-generation': 'Image Generation',
        'video_generation': 'Video Generation',
        'generate_video': 'Video Generation',
        'video-generation': 'Video Generation',
        'text_generation': 'Text Generation',
        'generate_text': 'Text Generation',
        'text-generation': 'Text Generation',
        'face_swap': 'Face Swap',
        'faceswap': 'Face Swap',
        'face-swap': 'Face Swap',
        'bg_remove': 'Background Removal',
        'background_removal': 'Background Removal',
        'remove-bg': 'Background Removal',
        'upscale': 'Upscale',
        'clarity_upscale': 'Upscale',
        'design_agent': 'Design Agent',
        'design-agent': 'Design Agent',
        'chat': 'Design Agent',
    };
    return map[action.toLowerCase()] || action.replace(/[_-]/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

function simplifyModelName(model: string): string {
    // Strip provider prefixes like "google/", "black-forest-labs/"
    const parts = model.split('/');
    const name = parts[parts.length - 1];
    // Capitalize and clean up
    return name
        .replace(/-/g, ' ')
        .replace(/\b\w/g, c => c.toUpperCase())
        .slice(0, 30);
}

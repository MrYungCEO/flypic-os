import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';

/**
 * GET /api/guided-tours — fetch all active tours (public, authenticated users)
 * Returns tours with steps for the walkthrough system to consume.
 */
export async function GET() {
    const tours = await prisma.guidedTour.findMany({
        where: { isActive: true },
        include: { steps: { orderBy: { sortOrder: 'asc' } } },
        orderBy: [{ courseId: 'asc' }, { sortOrder: 'asc' }],
    });

    // Transform to the format expected by the Walkthrough system
    const tourMap: Record<string, {
        id: string;
        name: string;
        steps: Array<{
            target: string;
            title: string;
            content: string;
            placement: string;
            action: string | null;
            spotlightPadding: number | null;
        }>;
    }> = {};

    for (const tour of tours) {
        const key = `${tour.courseId}:${tour.stepId}`;
        tourMap[key] = {
            id: key,
            name: tour.name,
            steps: tour.steps.map(s => ({
                target: s.target,
                title: s.title,
                content: s.content,
                placement: s.placement,
                action: s.action,
                spotlightPadding: s.spotlightPadding,
            })),
        };
    }

    return NextResponse.json({ tours: tourMap });
}

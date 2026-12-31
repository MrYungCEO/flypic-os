import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

export async function POST(req: Request) {
    try {
        const { userId } = await auth();
        if (!userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const body = await req.json();
        const { commonUseCases, stylePreferences, designPreferences } = body;

        // Update the brand to mark onboarding as complete
        const brand = await prisma.userBrand.update({
            where: { userId },
            data: {
                onboardingComplete: true,
                ...(commonUseCases && { commonUseCases }),
                ...(stylePreferences && { stylePreferences }),
                ...(designPreferences && { designPreferences }),
                updatedAt: new Date()
            }
        });

        return NextResponse.json({ success: true, brand });
    } catch (error: any) {
        console.error('Failed to complete onboarding:', error);
        return NextResponse.json({ error: 'Failed to complete onboarding' }, { status: 500 });
    }
}

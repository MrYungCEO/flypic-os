import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';
import { put } from '@/lib/storage';

export async function GET() {
    try {
        const { userId } = await auth();
        if (!userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const user = await prisma.user.findUnique({
            where: { id: userId },
            include: {
                brand: {
                    include: {
                        assets: true
                    }
                },
                telegramConnection: true
            }
        });

        return NextResponse.json({
            brand: user?.brand || null,
            assets: user?.brand?.assets || [],
            telegram: user?.telegramConnection || null
        });
    } catch (error: any) {
        console.error('Failed to fetch profile:', error);
        return NextResponse.json({ error: 'Failed to fetch profile' }, { status: 500 });
    }
}

export async function POST(req: Request) {
    try {
        const { userId } = await auth();
        if (!userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const contentType = req.headers.get('content-type') || '';
        
        let brandName: string | null = null;
        let industry: string | null = null;
        let brandVoice: string | null = null;
        let brandContext: string | null = null;
        let colors: any = null;
        let logoUrl: string | null = null;
        let onboardingComplete: boolean | null = null;
        let designPreferences: any = null;
        let stylePreferences: string[] = [];
        let commonUseCases: string[] = [];

        // Handle JSON body (from mobile app)
        if (contentType.includes('application/json')) {
            const body = await req.json();
            brandName = body.brandName;
            industry = body.industry;
            brandVoice = body.brandVoice;
            brandContext = body.brandContext;
            colors = body.brandColors;
            logoUrl = body.logoUrl;
            onboardingComplete = body.onboardingComplete;
            stylePreferences = body.stylePreferences || [];
            commonUseCases = body.commonNeeds || body.commonUseCases || [];
            
            // Store designer personality in designPreferences
            if (body.designerPersonality || body.communicationStyle || body.colorMood) {
                designPreferences = {
                    ...(body.designerPersonality && { personality: body.designerPersonality }),
                    ...(body.communicationStyle && { communicationStyle: body.communicationStyle }),
                    ...(body.colorMood && { colorMood: body.colorMood }),
                    ...(body.frequentPlatforms && { platforms: body.frequentPlatforms }),
                    ...(body.inspirations && { inspirations: body.inspirations }),
                };
            }
        } 
        // Handle FormData (from web dashboard)
        else {
            const formData = await req.formData();
            brandName = formData.get('brandName') as string;
            industry = formData.get('industry') as string;
            brandVoice = formData.get('brandVoice') as string;
            brandContext = formData.get('brandContext') as string;
            const colorsStr = formData.get('colors') as string;
            const logo = formData.get('logo') as File | null;

            colors = colorsStr ? JSON.parse(colorsStr) : null;

            if (logo && logo.size > 0) {
                const blob = await put(`brands/${userId}/logo-${Date.now()}.${logo.name.split('.').pop()}`, logo, {
                    access: 'public',
                });
                logoUrl = blob.url;
            }
        }

        // Build update/create data
        const data: any = {
            ...(brandName && { brandName }),
            ...(industry && { industry }),
            ...(brandVoice && { brandVoice }),
            ...(brandContext && { brandContext }),
            ...(colors && { brandColors: colors }),
            ...(logoUrl && { logoUrl }),
            ...(onboardingComplete !== null && { onboardingComplete }),
            ...(designPreferences && { designPreferences }),
            ...(stylePreferences.length > 0 && { stylePreferences }),
            ...(commonUseCases.length > 0 && { commonUseCases }),
        };

        // Upsert brand
        const brand = await prisma.userBrand.upsert({
            where: { userId },
            update: {
                ...data,
                updatedAt: new Date()
            },
            create: {
                userId,
                ...data,
            }
        });

        return NextResponse.json({ brand });
    } catch (error: any) {
        console.error('Failed to save profile:', error);
        return NextResponse.json({ error: 'Failed to save profile' }, { status: 500 });
    }
}

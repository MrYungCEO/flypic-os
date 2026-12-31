import { NextRequest, NextResponse } from 'next/server';
import { currentUser } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

/**
 * GET - Fetch user's brand settings
 */
export async function GET() {
  try {
    const user = await currentUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const brand = await prisma.userBrand.findUnique({
      where: { userId: user.id },
      include: { assets: true },
    });

    return NextResponse.json({ brand: brand || null });
  } catch (error) {
    console.error('Brand fetch error:', error);
    return NextResponse.json({ error: 'Failed to fetch brand' }, { status: 500 });
  }
}

/**
 * POST - Create or update brand settings
 */
export async function POST(req: NextRequest) {
  try {
    const user = await currentUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const {
      brandName,
      brandColors,
      brandVoice,
      brandContext,
      industry,
      logoUrl,
      fontPrimary,
      fontSecondary,
      onboardingComplete,
      designPreferences,
      commonUseCases,
      stylePreferences,
    } = body;

    // Upsert brand settings
    const brand = await prisma.userBrand.upsert({
      where: { userId: user.id },
      create: {
        userId: user.id,
        brandName,
        brandColors,
        brandVoice,
        brandContext,
        industry,
        logoUrl,
        fontPrimary,
        fontSecondary,
        onboardingComplete: onboardingComplete ?? false,
        designPreferences,
        commonUseCases: commonUseCases || [],
        stylePreferences: stylePreferences || [],
      },
      update: {
        brandName,
        brandColors,
        brandVoice,
        brandContext,
        industry,
        logoUrl,
        fontPrimary,
        fontSecondary,
        ...(onboardingComplete !== undefined && { onboardingComplete }),
        ...(designPreferences !== undefined && { designPreferences }),
        ...(commonUseCases !== undefined && { commonUseCases }),
        ...(stylePreferences !== undefined && { stylePreferences }),
      },
    });

    return NextResponse.json({ 
      success: true, 
      brand,
      message: 'Brand settings saved successfully',
    });
  } catch (error) {
    console.error('Brand save error:', error);
    return NextResponse.json({ error: 'Failed to save brand' }, { status: 500 });
  }
}

/**
 * PATCH - Partial update brand settings
 */
export async function PATCH(req: NextRequest) {
  try {
    const user = await currentUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();

    // Check if brand exists
    const existing = await prisma.userBrand.findUnique({
      where: { userId: user.id },
    });

    if (!existing) {
      // Create new brand with partial data
      const brand = await prisma.userBrand.create({
        data: {
          userId: user.id,
          ...body,
        },
      });
      return NextResponse.json({ success: true, brand });
    }

    // Update existing brand
    const brand = await prisma.userBrand.update({
      where: { userId: user.id },
      data: body,
    });

    return NextResponse.json({ success: true, brand });
  } catch (error) {
    console.error('Brand patch error:', error);
    return NextResponse.json({ error: 'Failed to update brand' }, { status: 500 });
  }
}

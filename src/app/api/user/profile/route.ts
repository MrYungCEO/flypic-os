import { NextResponse } from 'next/server';
import { auth, currentUser } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

// CORS headers
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, PATCH, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 200, headers: corsHeaders });
}

/**
 * GET - Fetch user profile with credits
 */
export async function GET() {
  try {
    const { userId } = await auth();
    const clerkUser = await currentUser();
    
    if (!userId || !clerkUser) {
      return NextResponse.json(
        { error: 'Unauthorized' }, 
        { status: 401, headers: corsHeaders }
      );
    }

    // Get or create user in database
    let user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        credits: true,
        owedCredits: true,
        subscriptionStatus: true,
        planId: true,
        planRenewalDate: true,
        role: true,
        avatarUrl: true,
        displayName: true,
        bio: true,
        createdAt: true,
      },
    });

    // Create user if doesn't exist
    if (!user) {
      user = await prisma.user.create({
        data: {
          id: userId,
          email: clerkUser.emailAddresses[0]?.emailAddress || '',
          credits: 20, // Default credits for new users
          avatarUrl: clerkUser.imageUrl,
          displayName: clerkUser.firstName || clerkUser.username || undefined,
          role: 'user', // Ensure NOT admin
        },
        select: {
          id: true,
          email: true,
          credits: true,
          owedCredits: true,
          subscriptionStatus: true,
          planId: true,
          planRenewalDate: true,
          role: true,
          avatarUrl: true,
          displayName: true,
          bio: true,
          createdAt: true,
        },
      });
    }

    // Get generation counts
    const totalGenerations = await prisma.generation.count({
      where: { userId },
    });

    return NextResponse.json({
      user: {
        ...user,
        // Include Clerk data
        firstName: clerkUser.firstName,
        lastName: clerkUser.lastName,
        imageUrl: clerkUser.imageUrl || user.avatarUrl,
        username: clerkUser.username,
      },
      stats: {
        totalGenerations,
        availableCredits: user.credits - user.owedCredits,
      },
    }, { headers: corsHeaders });
  } catch (error) {
    console.error('Profile fetch error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch profile' },
      { status: 500, headers: corsHeaders }
    );
  }
}

/**
 * PATCH - Update display name, avatar, bio
 */
export async function PATCH(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const updateData: Record<string, any> = {};

    if (typeof body.displayName === 'string') {
      updateData.displayName = body.displayName.trim().slice(0, 50) || null;
    }
    if (typeof body.avatarUrl === 'string') {
      updateData.avatarUrl = body.avatarUrl.trim() || null;
    }
    if (typeof body.bio === 'string') {
      updateData.bio = body.bio.trim().slice(0, 200) || null;
    }

    if (Object.keys(updateData).length === 0) {
      return NextResponse.json({ error: 'No valid fields to update' }, { status: 400 });
    }

    const user = await prisma.user.update({
      where: { id: userId },
      data: updateData,
      select: { displayName: true, avatarUrl: true, bio: true },
    });

    return NextResponse.json({ success: true, user });
  } catch (error) {
    console.error('Profile update error:', error);
    return NextResponse.json({ error: 'Failed to update profile' }, { status: 500 });
  }
}

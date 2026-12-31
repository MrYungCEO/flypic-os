/**
 * FlyPic User API
 * 
 * GET - Fetch current user data including credits and subscription
 */

import { NextResponse } from 'next/server';
import { auth, currentUser, clerkClient } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

export async function GET() {
  try {
    const { userId } = await auth();
    const clerkUser = await currentUser();
    
    if (!userId || !clerkUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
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
        whopMembershipId: true,
        paymentProvider: true,
        createdAt: true,
      },
    });

    // Create user if doesn't exist
    if (!user) {
      user = await prisma.user.create({
        data: {
          id: userId,
          email: clerkUser.emailAddresses[0]?.emailAddress || '',
          credits: 50, // Free users get 50 credits/day
          subscriptionStatus: 'free',
          role: 'free', // New users are free tier (not admin)
        },
        select: {
          id: true,
          email: true,
          credits: true,
          owedCredits: true,
          subscriptionStatus: true,
          planId: true,
          planRenewalDate: true,
          whopMembershipId: true,
          paymentProvider: true,
          createdAt: true,
        },
      });
    }

    return NextResponse.json({
      id: user.id,
      email: user.email,
      credits: user.credits,
      owedCredits: user.owedCredits,
      availableCredits: user.credits - user.owedCredits,
      subscriptionStatus: user.subscriptionStatus,
      planId: user.planId,
      planRenewalDate: user.planRenewalDate,
      hasActiveSubscription: !!user.whopMembershipId,
      paymentProvider: user.paymentProvider,
      createdAt: user.createdAt,
    });
  } catch (error) {
    console.error('[User API] Error:', error);
    return NextResponse.json({ error: 'Failed to fetch user' }, { status: 500 });
  }
}

/**
 * DELETE - Permanently delete user account and all associated data
 */
export async function DELETE() {
  try {
    const { userId } = await auth();

    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Delete all user data from our DB (cascade handles related records)
    await prisma.user.delete({
      where: { id: userId },
    });

    // Delete the user from Clerk
    const clerk = await clerkClient();
    await clerk.users.deleteUser(userId);

    console.log(`[User API] Account deleted: ${userId}`);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('[User API] Delete error:', error);
    return NextResponse.json({ error: 'Failed to delete account' }, { status: 500 });
  }
}

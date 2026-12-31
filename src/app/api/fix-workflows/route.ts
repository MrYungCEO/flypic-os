import { prisma } from '@/lib/db';
import { auth, currentUser } from '@clerk/nextjs/server';
import { NextResponse } from 'next/server';

export async function POST() {
    try {
        // Check authentication
        const { userId } = await auth();
        const user = await currentUser();

        if (!userId || !user) {
            return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
        }

        const p = prisma as any;
        const delegate = p.visualWorkflow || p.VisualWorkflow;

        if (!delegate) {
            return NextResponse.json({ error: 'VisualWorkflow model not available' }, { status: 500 });
        }

        // Get all workflows
        const allWorkflows = await delegate.findMany({
            select: { id: true, userId: true, name: true }
        });

        console.log(`[FIX] Found ${allWorkflows.length} workflows`);
        console.log(`[FIX] Current user ID: ${userId}`);
        console.log(`[FIX] Current user email: ${user.emailAddresses[0]?.emailAddress}`);

        // Update all workflows to current user
        const result = await delegate.updateMany({
            data: {
                userId: userId
            }
        });

        console.log(`[FIX] Updated ${result.count} workflows to user ${userId}`);

        return NextResponse.json({
            success: true,
            updatedCount: result.count,
            currentUserId: userId,
            currentUserEmail: user.emailAddresses[0]?.emailAddress
        });
    } catch (error: any) {
        console.error('[FIX] Error:', error);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}

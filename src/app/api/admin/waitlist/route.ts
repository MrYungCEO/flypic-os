import { NextResponse } from 'next/server';
import { currentUser } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

async function checkAdmin() {
    const user = await currentUser();
    if (!user) throw new Error('Not authenticated');
    const dbUser = await prisma.user.findUnique({ where: { id: user.id }, select: { role: true } });
    if (dbUser?.role !== 'admin') throw new Error('Not admin');
    return user;
}

// GET - Get waitlist status + waitlisted users
export async function GET(req: Request) {
    try {
        await checkAdmin();
        const { searchParams } = new URL(req.url);
        const action = searchParams.get('action');

        // Get global waitlist mode setting
        if (action === 'status') {
            const config = await prisma.config.findUnique({ where: { key: 'WAITLIST_ENABLED' } });
            return NextResponse.json({ enabled: config?.value === 'true' });
        }

        // Get waitlisted users
        const search = searchParams.get('search') || '';
        const where: any = { isApproved: false };
        if (search) {
            where.OR = [
                { email: { contains: search, mode: 'insensitive' } },
                { displayName: { contains: search, mode: 'insensitive' } },
            ];
        }

        const [waitlisted, totalWaiting, totalApproved] = await Promise.all([
            prisma.user.findMany({
                where,
                orderBy: { waitlistedAt: 'asc' },
                select: {
                    id: true, email: true, displayName: true, avatarUrl: true,
                    createdAt: true, waitlistedAt: true, isApproved: true,
                },
                take: 100,
            }),
            prisma.user.count({ where: { isApproved: false } }),
            prisma.user.count({ where: { isApproved: true } }),
        ]);

        return NextResponse.json({ waitlisted, totalWaiting, totalApproved });
    } catch (e: any) {
        return NextResponse.json({ error: e.message }, { status: e.message === 'Not admin' ? 403 : 500 });
    }
}

// POST - Approve users or toggle waitlist mode
export async function POST(req: Request) {
    try {
        const admin = await checkAdmin();
        const body = await req.json();

        // Toggle waitlist mode
        if (body.action === 'toggle') {
            const current = await prisma.config.findUnique({ where: { key: 'WAITLIST_ENABLED' } });
            const newValue = current?.value === 'true' ? 'false' : 'true';
            await prisma.config.upsert({
                where: { key: 'WAITLIST_ENABLED' },
                create: { key: 'WAITLIST_ENABLED', value: newValue },
                update: { value: newValue },
            });
            return NextResponse.json({ success: true, enabled: newValue === 'true' });
        }

        // Approve single user
        if (body.action === 'approve' && body.userId) {
            await prisma.user.update({
                where: { id: body.userId },
                data: { isApproved: true, approvedAt: new Date(), approvedBy: admin.id },
            });
            return NextResponse.json({ success: true });
        }

        // Approve bulk
        if (body.action === 'approve-bulk' && body.count) {
            const count = Math.min(Math.max(body.count, 1), 500);
            const toApprove = await prisma.user.findMany({
                where: { isApproved: false },
                orderBy: { waitlistedAt: 'asc' },
                take: count,
                select: { id: true },
            });

            if (toApprove.length > 0) {
                await prisma.user.updateMany({
                    where: { id: { in: toApprove.map(u => u.id) } },
                    data: { isApproved: true, approvedAt: new Date(), approvedBy: admin.id },
                });
            }

            return NextResponse.json({ success: true, approved: toApprove.length });
        }

        // Reject / remove from waitlist
        if (body.action === 'reject' && body.userId) {
            await prisma.user.delete({ where: { id: body.userId } });
            return NextResponse.json({ success: true });
        }

        return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
    } catch (e: any) {
        return NextResponse.json({ error: e.message }, { status: 500 });
    }
}

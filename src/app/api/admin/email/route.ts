import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

const LOOPS_API_KEY = process.env.LOOPS_API_KEY || '';
const LOOPS_BASE = 'https://app.loops.so/api/v1';

async function requireAdmin() {
    const { userId } = await auth();
    if (!userId) return null;
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
    return user?.role === 'admin' ? userId : null;
}

/**
 * GET /api/admin/email — audience segments + campaign stats
 */
export async function GET(req: NextRequest) {
    const adminId = await requireAdmin();
    if (!adminId) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const { searchParams } = new URL(req.url);
    const action = searchParams.get('action') || 'segments';

    if (action === 'segments') {
        // Build audience segments from DB
        const now = new Date();
        const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
        // lastActiveDate is stored as YYYY-MM-DD string
        const sevenDaysAgoStr = sevenDaysAgo.toISOString().slice(0, 10);
        const thirtyDaysAgoStr = thirtyDaysAgo.toISOString().slice(0, 10);

        const [
            totalUsers,
            freeUsers,
            starterUsers,
            creatorUsers,
            proUsers,
            studioUsers,
            activeThisWeek,
            activeThisMonth,
            dormant,
            newThisWeek,
            lowCredits,
            highCredits,
            neverGenerated,
            powerUsers,
        ] = await Promise.all([
            prisma.user.count({ where: { id: { not: 'guest' } } }),
            prisma.user.count({ where: { subscriptionStatus: 'free', id: { not: 'guest' } } }),
            prisma.user.count({ where: { subscriptionStatus: 'starter' } }),
            prisma.user.count({ where: { subscriptionStatus: 'creator' } }),
            prisma.user.count({ where: { subscriptionStatus: 'pro' } }),
            prisma.user.count({ where: { subscriptionStatus: 'studio' } }),
            prisma.user.count({ where: { lastActiveDate: { gte: sevenDaysAgoStr }, id: { not: 'guest' } } }),
            prisma.user.count({ where: { lastActiveDate: { gte: thirtyDaysAgoStr }, id: { not: 'guest' } } }),
            prisma.user.count({ where: { OR: [{ lastActiveDate: null }, { lastActiveDate: { lt: thirtyDaysAgoStr } }], id: { not: 'guest' } } }),
            prisma.user.count({ where: { createdAt: { gte: sevenDaysAgo }, id: { not: 'guest' } } }),
            prisma.user.count({ where: { credits: { lte: 10 }, subscriptionStatus: { not: 'free' }, id: { not: 'guest' } } }),
            prisma.user.count({ where: { credits: { gte: 500 }, id: { not: 'guest' } } }),
            prisma.user.count({
                where: {
                    id: { not: 'guest' },
                    generations: { none: {} },
                },
            }),
            prisma.user.count({
                where: {
                    id: { not: 'guest' },
                    generations: { some: {} },
                    lastActiveDate: { gte: sevenDaysAgoStr },
                },
            }),
        ]);

        const segments = [
            { id: 'all', name: 'All Users', count: totalUsers, color: 'neutral', group: 'Everyone' },
            { id: 'free', name: 'Free Plan', count: freeUsers, color: 'gray', group: 'By Plan' },
            { id: 'starter', name: 'Starter Plan', count: starterUsers, color: 'sky', group: 'By Plan' },
            { id: 'creator', name: 'Creator Plan', count: creatorUsers, color: 'violet', group: 'By Plan' },
            { id: 'pro', name: 'Pro Plan', count: proUsers, color: 'pink', group: 'By Plan' },
            { id: 'studio', name: 'Studio Plan', count: studioUsers, color: 'amber', group: 'By Plan' },
            { id: 'active-week', name: 'Active This Week', count: activeThisWeek, color: 'emerald', group: 'By Activity' },
            { id: 'active-month', name: 'Active This Month', count: activeThisMonth, color: 'emerald', group: 'By Activity' },
            { id: 'dormant', name: 'Dormant (30d+ inactive)', count: dormant, color: 'red', group: 'By Activity' },
            { id: 'new-week', name: 'Signed Up This Week', count: newThisWeek, color: 'cyan', group: 'By Activity' },
            { id: 'power-users', name: 'Power Users (active + generated)', count: powerUsers, color: 'fuchsia', group: 'By Activity' },
            { id: 'low-credits', name: 'Low Credits (paid, <=10)', count: lowCredits, color: 'orange', group: 'By Engagement' },
            { id: 'high-credits', name: 'High Credits (500+)', count: highCredits, color: 'teal', group: 'By Engagement' },
            { id: 'never-generated', name: 'Never Generated', count: neverGenerated, color: 'rose', group: 'By Engagement' },
        ];

        return NextResponse.json({ segments });
    }

    if (action === 'audience') {
        // Get actual emails for a segment
        const segment = searchParams.get('segment') || 'all';
        const now = new Date();
        const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
        const sevenDaysAgoStr = sevenDaysAgo.toISOString().slice(0, 10);
        const thirtyDaysAgoStr = thirtyDaysAgo.toISOString().slice(0, 10);

        let where: any = { id: { not: 'guest' }, email: { not: '' } };

        switch (segment) {
            case 'free': where.subscriptionStatus = 'free'; break;
            case 'starter': where.subscriptionStatus = 'starter'; break;
            case 'creator': where.subscriptionStatus = 'creator'; break;
            case 'pro': where.subscriptionStatus = 'pro'; break;
            case 'studio': where.subscriptionStatus = 'studio'; break;
            case 'active-week': where.lastActiveDate = { gte: sevenDaysAgoStr }; break;
            case 'active-month': where.lastActiveDate = { gte: thirtyDaysAgoStr }; break;
            case 'dormant': where.OR = [{ lastActiveDate: null }, { lastActiveDate: { lt: thirtyDaysAgoStr } }]; break;
            case 'new-week': where.createdAt = { gte: sevenDaysAgo }; break;
            case 'low-credits': where.credits = { lte: 10 }; where.subscriptionStatus = { not: 'free' }; break;
            case 'high-credits': where.credits = { gte: 500 }; break;
            case 'never-generated': where.generations = { none: {} }; break;
            case 'power-users': where.generations = { some: {} }; where.lastActiveDate = { gte: sevenDaysAgoStr }; break;
        }

        const users = await prisma.user.findMany({
            where,
            select: { id: true, email: true, displayName: true, subscriptionStatus: true, credits: true, createdAt: true, lastActiveDate: true },
            orderBy: { createdAt: 'desc' },
            take: 500,
        });

        return NextResponse.json({ users, count: users.length });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
}

/**
 * POST /api/admin/email — send campaign or trigger event
 */
export async function POST(req: NextRequest) {
    const adminId = await requireAdmin();
    if (!adminId) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    if (!LOOPS_API_KEY) return NextResponse.json({ error: 'Loops not configured' }, { status: 500 });

    const body = await req.json();
    const { action } = body;

    if (action === 'send-event') {
        // Trigger a Loops event for a segment
        const { segment, eventName } = body;
        if (!eventName) return NextResponse.json({ error: 'eventName required' }, { status: 400 });

        // Get audience
        const audienceRes = await fetch(`${req.nextUrl.origin}/api/admin/email?action=audience&segment=${segment || 'all'}`, {
            headers: { Cookie: req.headers.get('cookie') || '' },
        });
        const { users } = await audienceRes.json();

        let sent = 0, failed = 0;
        for (const user of users) {
            try {
                const res = await fetch(`${LOOPS_BASE}/events/send`, {
                    method: 'POST',
                    headers: { Authorization: `Bearer ${LOOPS_API_KEY}`, 'Content-Type': 'application/json' },
                    body: JSON.stringify({ email: user.email, eventName }),
                });
                if (res.ok) sent++; else failed++;
            } catch { failed++; }
        }

        return NextResponse.json({ sent, failed, total: users.length });
    }

    if (action === 'sync-segment') {
        // Sync a segment's contacts to Loops with updated properties
        const { segment } = body;
        const audienceRes = await fetch(`${req.nextUrl.origin}/api/admin/email?action=audience&segment=${segment || 'all'}`, {
            headers: { Cookie: req.headers.get('cookie') || '' },
        });
        const { users } = await audienceRes.json();

        let synced = 0, failed = 0;
        for (const user of users) {
            try {
                const res = await fetch(`${LOOPS_BASE}/contacts/create`, {
                    method: 'POST',
                    headers: { Authorization: `Bearer ${LOOPS_API_KEY}`, 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        email: user.email,
                        firstName: user.displayName || user.email.split('@')[0],
                        userId: user.id,
                        source: 'admin-sync',
                        subscribed: true,
                        userGroup: user.subscriptionStatus || 'free',
                        plan: user.subscriptionStatus || 'free',
                        credits: Math.floor(user.credits || 0),
                    }),
                });
                if (res.status === 409) {
                    // Update existing
                    await fetch(`${LOOPS_BASE}/contacts/update`, {
                        method: 'PUT',
                        headers: { Authorization: `Bearer ${LOOPS_API_KEY}`, 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            email: user.email,
                            userGroup: user.subscriptionStatus || 'free',
                            plan: user.subscriptionStatus || 'free',
                            credits: Math.floor(user.credits || 0),
                        }),
                    });
                    synced++;
                } else if (res.ok) {
                    synced++;
                } else {
                    failed++;
                }
            } catch { failed++; }
        }

        return NextResponse.json({ synced, failed, total: users.length });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
}

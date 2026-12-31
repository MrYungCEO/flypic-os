import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';
import { getDefaultAlertEmail } from '@/lib/auth/admin-email';

const CONFIG_KEY = 'provider_alerts';

async function requireAdmin() {
    const { userId } = await auth();
    if (!userId) return null;
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
    return user?.role === 'admin' ? userId : null;
}

export async function GET() {
    const adminId = await requireAdmin();
    if (!adminId) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const row = await prisma.config.findUnique({ where: { key: CONFIG_KEY } });
    const config = row?.value ? JSON.parse(row.value as string) : {};

    // Also fetch current provider status
    let openrouterStatus: any = null;
    try {
        const orKey = process.env.OPENROUTER_API_KEY;
        if (orKey) {
            const res = await fetch('https://openrouter.ai/api/v1/auth/key', {
                headers: { Authorization: `Bearer ${orKey}` },
            });
            if (res.ok) {
                const data = await res.json();
                openrouterStatus = {
                    usage: data.data?.usage || 0,
                    usageDaily: data.data?.usage_daily || 0,
                    usageWeekly: data.data?.usage_weekly || 0,
                    usageMonthly: data.data?.usage_monthly || 0,
                    limit: data.data?.limit || null,
                    remaining: data.data?.limit ? (data.data.limit - data.data.usage) : null,
                };
            }
        }
    } catch {}

    // Get recent error count
    const thirtyMinAgo = new Date(Date.now() - 30 * 60 * 1000);
    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const [errors30m, errors24h] = await Promise.all([
        prisma.errorEvent.count({ where: { createdAt: { gte: thirtyMinAgo } } }),
        prisma.errorEvent.count({ where: { createdAt: { gte: oneDayAgo } } }),
    ]);

    return NextResponse.json({
        config: {
            alertEmail: config.alertEmail || getDefaultAlertEmail(),
            openrouterThreshold: config.openrouterThreshold ?? 50,
            errorSpikeThreshold: config.errorSpikeThreshold ?? 20,
            enabled: config.enabled !== false,
        },
        status: {
            openrouter: openrouterStatus,
            errors30m,
            errors24h,
        },
    });
}

export async function POST(req: NextRequest) {
    const adminId = await requireAdmin();
    if (!adminId) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const body = await req.json();
    const { alertEmail, openrouterThreshold, errorSpikeThreshold, enabled } = body;

    await prisma.config.upsert({
        where: { key: CONFIG_KEY },
        create: { key: CONFIG_KEY, value: JSON.stringify({ alertEmail, openrouterThreshold, errorSpikeThreshold, enabled }) },
        update: { value: JSON.stringify({ alertEmail, openrouterThreshold, errorSpikeThreshold, enabled }) },
    });

    return NextResponse.json({ saved: true });
}

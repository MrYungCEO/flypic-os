import { rejectUnauthorizedCron } from '@/lib/cron-auth';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { getEmailProvider } from '@/lib/email';
import { getDefaultAlertEmail } from '@/lib/auth/admin-email';
import { renderLayout, paragraph, highlightBox, cta, BRAND } from '@/lib/email/templates/layout';

/**
 * Cron: Provider balance & error spike alerts
 * Runs every 30 minutes. Checks:
 * 1. OpenRouter credit usage vs limit
 * 2. Error spike detection (sudden increase in ErrorEvent count)
 * Sends email alerts to configured admin address.
 *
 * vercel.json cron: every 30 minutes
 */

interface AlertConfig {
    alertEmail: string;
    openrouterThreshold: number; // alert when usage exceeds this USD
    errorSpikeThreshold: number; // alert when errors in last 30min exceed this
    enabled: boolean;
}

function getDefaultConfig(): AlertConfig {
    return {
        alertEmail: getDefaultAlertEmail(),
        openrouterThreshold: 50,
        errorSpikeThreshold: 20,
        enabled: true,
    };
}

async function getConfig(): Promise<AlertConfig> {
    const defaults = getDefaultConfig();
    try {
        const row = await prisma.config.findUnique({ where: { key: 'provider_alerts' } });
        if (row?.value) {
            const parsed = JSON.parse(row.value as string);
            return {
                ...defaults,
                ...parsed,
                alertEmail: (parsed.alertEmail || defaults.alertEmail || '').trim(),
            };
        }
    } catch {}
    return defaults;
}

async function sendAlertEmail(to: string, subject: string, heading: string, bodyHtml: string) {
    const provider = getEmailProvider();
    const html = renderLayout({
        previewText: subject,
        heading,
        bodyHtml,
        footerExtra: 'This is an automated admin alert from FlyPic',
    });
    await provider.send({ to, subject: `[ALERT] ${subject}`, html, text: subject });
}

export async function GET(req: NextRequest) {
    const unauthorized = rejectUnauthorizedCron(req);
    if (unauthorized) return unauthorized;

    const config = await getConfig();
    if (!config.enabled || !config.alertEmail) {
        return NextResponse.json({ skipped: true, reason: 'disabled' });
    }

    const alerts: string[] = [];
    const now = new Date();
    const thirtyMinAgo = new Date(now.getTime() - 30 * 60 * 1000);
    const lastAlertKey = 'last_provider_alert';

    // Prevent duplicate alerts within 30 minutes
    const lastAlert = await prisma.config.findUnique({ where: { key: lastAlertKey } });
    const lastAlertTime = lastAlert?.value ? new Date(lastAlert.value as string) : null;
    if (lastAlertTime && lastAlertTime > thirtyMinAgo) {
        return NextResponse.json({ skipped: true, reason: 'cooldown' });
    }

    // ── 1. OpenRouter balance check ──
    try {
        const orKey = process.env.OPENROUTER_API_KEY;
        if (orKey) {
            const res = await fetch('https://openrouter.ai/api/v1/auth/key', {
                headers: { Authorization: `Bearer ${orKey}` },
            });
            if (res.ok) {
                const data = await res.json();
                const usage = data.data?.usage || 0;
                const limit = data.data?.limit || null;
                const remaining = limit ? limit - usage : null;
                const dailyUsage = data.data?.usage_daily || 0;

                if (usage > config.openrouterThreshold) {
                    alerts.push(`openrouter_high_usage`);
                    await sendAlertEmail(
                        config.alertEmail,
                        `OpenRouter usage: $${usage.toFixed(2)}`,
                        'OpenRouter Credit Alert',
                        `${highlightBox(`
                            <div style="text-align:center;">
                                <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.1em;color:${BRAND.textMuted};margin-bottom:8px;">Total Usage</div>
                                <div style="font-size:36px;font-weight:800;color:${BRAND.warning};">$${usage.toFixed(2)}</div>
                                ${limit ? `<div style="font-size:13px;color:${BRAND.textSecondary};margin-top:4px;">Limit: $${limit} · Remaining: $${remaining?.toFixed(2)}</div>` : ''}
                                <div style="font-size:12px;color:${BRAND.textMuted};margin-top:4px;">Today: $${dailyUsage.toFixed(2)}</div>
                            </div>
                        `, BRAND.warning)}
                        ${paragraph(`OpenRouter usage has exceeded your alert threshold of $${config.openrouterThreshold}.`)}
                        ${cta('Check OpenRouter Dashboard', 'https://openrouter.ai/settings/credits')}`
                    );
                }
            }
        }
    } catch (err) {
        console.error('[provider-alerts] OpenRouter check failed:', err);
    }

    // ── 2. Error spike detection ──
    try {
        const recentErrors = await prisma.errorEvent.count({
            where: { createdAt: { gte: thirtyMinAgo } },
        });

        if (recentErrors >= config.errorSpikeThreshold) {
            // Get top errors for context
            const topErrors = await prisma.errorEvent.groupBy({
                by: ['surface'],
                where: { createdAt: { gte: thirtyMinAgo } },
                _count: true,
                orderBy: { _count: { surface: 'desc' } },
                take: 5,
            });

            const errorBreakdown = topErrors.map(e => `<li>${e.surface}: ${e._count} errors</li>`).join('');

            alerts.push(`error_spike`);
            await sendAlertEmail(
                config.alertEmail,
                `${recentErrors} errors in last 30 minutes`,
                'Error Spike Detected',
                `${highlightBox(`
                    <div style="text-align:center;">
                        <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.1em;color:${BRAND.textMuted};margin-bottom:8px;">Errors (Last 30 min)</div>
                        <div style="font-size:36px;font-weight:800;color:${BRAND.error};">${recentErrors}</div>
                    </div>
                `, BRAND.error)}
                ${paragraph(`<strong>Breakdown:</strong>`)}
                <ul style="padding-left:20px;margin:8px 0;">${errorBreakdown}</ul>
                ${cta('View Error Dashboard', 'https://www.flypic.ai/admin')}`
            );
        }
    } catch (err) {
        console.error('[provider-alerts] Error spike check failed:', err);
    }

    // Record alert time
    if (alerts.length > 0) {
        await prisma.config.upsert({
            where: { key: lastAlertKey },
            create: { key: lastAlertKey, value: now.toISOString() },
            update: { value: now.toISOString() },
        });
    }

    return NextResponse.json({ checked: true, alerts });
}

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';
import { renderLayout, paragraph, cta, BRAND } from '@/lib/email/templates/layout';
import { getEmailProvider } from '@/lib/email';

// Force Node.js runtime (nodemailer needs net/tls)
export const runtime = 'nodejs';
export const maxDuration = 60;

async function requireAdmin() {
    const { userId } = await auth();
    if (!userId) return null;
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
    return user?.role === 'admin' ? userId : null;
}

/**
 * GET /api/admin/email/campaigns — list all campaigns
 */
export async function GET() {
    const adminId = await requireAdmin();
    if (!adminId) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const campaigns = await prisma.emailCampaign.findMany({
        orderBy: { createdAt: 'desc' },
        take: 50,
    });

    return NextResponse.json({ campaigns });
}

/**
 * POST /api/admin/email/campaigns — create, update, test, send
 */
export async function POST(req: NextRequest) {
    const adminId = await requireAdmin();
    if (!adminId) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const body = await req.json();
    const { action } = body;

    // ── Save / Create ──
    if (action === 'save') {
        const { id, name, subject, previewText, heading, bodyHtml, bodyText, segment } = body;

        if (id) {
            const updated = await prisma.emailCampaign.update({
                where: { id },
                data: { name, subject, previewText, heading, bodyHtml, bodyText, segment },
            });
            return NextResponse.json({ campaign: updated });
        }

        const created = await prisma.emailCampaign.create({
            data: {
                name: name || 'Untitled Campaign',
                subject: subject || '',
                previewText: previewText || '',
                heading: heading || '',
                bodyHtml: bodyHtml || '',
                bodyText: bodyText || '',
                segment: segment || 'all',
                createdBy: adminId,
            },
        });
        return NextResponse.json({ campaign: created });
    }

    // ── Preview (render full email HTML) ──
    if (action === 'preview') {
        const { subject, previewText, heading, bodyHtml } = body;
        const html = renderLayout({
            previewText: previewText || subject || '',
            heading: heading || subject || 'Campaign Preview',
            bodyHtml: bodyHtml || '<p>No content yet.</p>',
        });
        return NextResponse.json({ html });
    }

    // ── Test Send (to admin's own email) ──
    if (action === 'test') {
        const { subject, previewText, heading, bodyHtml, testEmail } = body;

        const admin = await prisma.user.findUnique({ where: { id: adminId }, select: { email: true } });
        const to = testEmail || admin?.email;
        if (!to) return NextResponse.json({ error: 'No email address' }, { status: 400 });

        const html = renderLayout({
            previewText: previewText || subject || '',
            heading: heading || subject || '',
            bodyHtml: bodyHtml || '',
            footerExtra: '<em style="color:#f59e0b;">This is a test email</em>',
        });

        try {
            const provider = getEmailProvider();
            console.log('[Campaign Test] Provider:', provider.name, '| To:', to, '| SMTP_HOST:', process.env.SMTP_HOST || 'NOT SET');

            const result = await provider.send({
                to,
                subject: `[TEST] ${subject || 'Test Email'}`,
                html,
                text: `${heading}\n\n${bodyHtml?.replace(/<[^>]+>/g, '') || ''}`,
                tag: 'campaign-test',
            });

            console.log('[Campaign Test] Result:', JSON.stringify(result));

            if (result.success) {
                return NextResponse.json({ sent: true, to, via: provider.name, messageId: result.providerMessageId });
            }
            return NextResponse.json({ error: result.error || 'Send failed', provider: provider.name }, { status: 502 });
        } catch (err: any) {
            console.error('[Campaign Test] Exception:', err?.message, err?.stack?.slice(0, 300));
            return NextResponse.json({ error: `${err.message?.slice(0, 200)}`, provider: 'error' }, { status: 500 });
        }
    }

    // ── Send Campaign ──
    if (action === 'send') {
        const { id } = body;
        if (!id) return NextResponse.json({ error: 'Campaign ID required' }, { status: 400 });

        const campaign = await prisma.emailCampaign.findUnique({ where: { id } });
        if (!campaign) return NextResponse.json({ error: 'Campaign not found' }, { status: 404 });
        if (campaign.status === 'sent') return NextResponse.json({ error: 'Already sent' }, { status: 400 });

        // Get audience
        const segRes = await fetch(`${req.nextUrl.origin}/api/admin/email?action=audience&segment=${campaign.segment}`, {
            headers: { Cookie: req.headers.get('cookie') || '' },
        });
        const { users } = await segRes.json();

        await prisma.emailCampaign.update({ where: { id }, data: { status: 'sending' } });

        const html = renderLayout({
            previewText: campaign.previewText || campaign.subject,
            heading: campaign.heading || campaign.subject,
            bodyHtml: campaign.bodyHtml,
        });

        let sent = 0, failed = 0;
        const provider = getEmailProvider();
        const plainText = campaign.bodyHtml?.replace(/<[^>]+>/g, '') || '';

        for (const user of users) {
            try {
                const result = await provider.send({
                    to: user.email,
                    subject: campaign.subject,
                    html,
                    text: plainText,
                    tag: `campaign-${id}`,
                });
                if (result.success) sent++; else failed++;
            } catch { failed++; }
        }

        await prisma.emailCampaign.update({
            where: { id },
            data: { status: 'sent', sentAt: new Date(), sentCount: sent, failedCount: failed },
        });

        return NextResponse.json({ sent, failed, total: users.length });
    }

    // ── Delete ──
    if (action === 'delete') {
        const { id } = body;
        if (!id) return NextResponse.json({ error: 'ID required' }, { status: 400 });
        await prisma.emailCampaign.delete({ where: { id } });
        return NextResponse.json({ deleted: true });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
}

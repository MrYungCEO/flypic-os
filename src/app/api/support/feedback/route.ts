import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { ensureUserExists, requireSupportUser } from '@/lib/support/auth';

// Quick-feedback endpoint — creates a low-friction ticket tagged as feedback or bug.
export async function POST(req: NextRequest) {
    const { user, error } = await requireSupportUser();
    if (error || !user) return NextResponse.json({ error }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const kind = String(body.kind || 'feedback'); // 'feedback' | 'bug' | 'feature'
    const message = String(body.message || '').trim();
    const page = String(body.page || '').slice(0, 200);
    const userAgent = String(body.userAgent || '').slice(0, 500);

    if (!message || message.length < 3) {
        return NextResponse.json({ error: 'Message required' }, { status: 400 });
    }

    const categoryMap: Record<string, string> = {
        bug: 'bug',
        feature: 'feature',
        feedback: 'general',
    };

    await ensureUserExists(user);

    const subject = `${kind === 'bug' ? '🐛 Bug' : kind === 'feature' ? '✨ Feature' : '💬 Feedback'}: ${message.slice(0, 80)}${message.length > 80 ? '…' : ''}`;

    const ticket = await prisma.supportTicket.create({
        data: {
            userId: user.id,
            subject,
            category: categoryMap[kind] || 'general',
            priority: kind === 'bug' ? 'high' : 'normal',
            status: 'open',
            tags: [kind, 'in-app-widget'],
            lastMessageAt: new Date(),
            messages: {
                create: {
                    authorId: user.id,
                    authorRole: 'user',
                    authorEmail: user.email,
                    body: `${message}\n\n---\n**Page:** ${page || 'unknown'}\n**User-Agent:** ${userAgent || 'unknown'}`,
                },
            },
        },
    });

    return NextResponse.json({ ticket }, { status: 201 });
}

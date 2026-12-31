import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

/**
 * Admin-only AI text generation for support drafting and enhancement.
 * Uses OpenRouter/Gemini for fast, cheap text generation.
 */
export async function POST(req: NextRequest) {
    try {
        const { userId } = await auth();
        if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
        if (user?.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

        const { prompt } = await req.json();
        if (!prompt?.trim()) return NextResponse.json({ error: 'Prompt required' }, { status: 400 });

        const apiKey = process.env.OPENROUTER_API_KEY;
        if (!apiKey) return NextResponse.json({ error: 'AI not configured' }, { status: 500 });

        const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${apiKey}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                model: 'google/gemini-2.5-flash',
                messages: [{ role: 'user', content: prompt }],
                max_tokens: 1000,
                temperature: 0.7,
            }),
        });

        if (!res.ok) {
            const text = await res.text().catch(() => '');
            return NextResponse.json({ error: `AI error: ${res.status}` }, { status: 502 });
        }

        const data = await res.json();
        const text = data.choices?.[0]?.message?.content || '';

        return NextResponse.json({ text });
    } catch (error) {
        console.error('[Admin AI] Error:', error);
        return NextResponse.json({ error: 'AI generation failed' }, { status: 500 });
    }
}

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import crypto from 'crypto';
import { errorResponse, FRIENDLY_ERRORS } from '@/lib/errors';

export const maxDuration = 120;

const REPLICATE_API_BASE = 'https://api.replicate.com/v1';

async function runReplicatePrediction(modelId: string, input: Record<string, unknown>, token: string) {
    // Match the pattern used in /api/upscale and /api/bg-remove — create a
    // prediction with `Prefer: wait` so we don't need to poll.
    const res = await fetch(`${REPLICATE_API_BASE}/models/${modelId}/predictions`, {
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json',
            'Prefer': 'wait',
        },
        body: JSON.stringify({ input }),
        signal: AbortSignal.timeout(110_000),
    });
    if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(`upstream ${res.status}: ${text.slice(0, 200)}`);
    }
    return res.json() as Promise<{ status: string; output?: unknown; error?: unknown }>;
}

/**
 * Guest generation — 1 free image without auth.
 * Rate limited to 1 per IP per 24 hours.
 * Uses the cheapest available model.
 */
export async function POST(req: NextRequest) {
    try {
        const body = await req.json();
        const { prompt } = body;

        if (!prompt?.trim()) {
            return NextResponse.json({ error: 'Prompt is required' }, { status: 400 });
        }

        // Rate limit by IP
        const forwarded = req.headers.get('x-forwarded-for');
        const ip = forwarded?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'unknown';
        const ipHash = crypto.createHash('sha256').update(ip + process.env.CLERK_SECRET_KEY).digest('hex');

        // Check if this IP already generated in the last 24 hours
        const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
        const recentGuest = await prisma.generation.findFirst({
            where: {
                userId: 'guest',
                metadata: { path: ['ipHash'], equals: ipHash },
                createdAt: { gte: oneDayAgo },
            },
        }).catch(() => null);

        if (recentGuest) {
            return NextResponse.json({
                error: 'You have already used your free generation. Sign up for 50 free credits!',
                requireSignup: true,
            }, { status: 429 });
        }

        // Use cheapest model
        const model = await prisma.aiModel.findFirst({
            where: { type: 'image', isActive: true },
            orderBy: { creditCost: 'asc' },
            select: { modelId: true, name: true },
        });

        if (!model) {
            return NextResponse.json({ error: 'No models available' }, { status: 500 });
        }

        // Generate via Replicate REST (same pattern used by /api/upscale, /api/bg-remove).
        const token = process.env.REPLICATE_API_TOKEN;
        if (!token) {
            console.error('[guest-gen] missing upstream API token');
            return NextResponse.json({ error: FRIENDLY_ERRORS.serviceUnavailable }, { status: 503 });
        }

        const prediction = await runReplicatePrediction(
            model.modelId,
            { prompt: prompt.trim().substring(0, 500), aspect_ratio: '1:1' },
            token,
        );

        // Extract URL from output (string | string[] | { url: () => string })
        let imageUrl = '';
        const output = prediction.output;
        if (typeof output === 'string') {
            imageUrl = output;
        } else if (Array.isArray(output) && output.length > 0) {
            const first = output[0];
            if (typeof first === 'string') imageUrl = first;
            else if (first && typeof (first as { url?: unknown }).url === 'function') imageUrl = ((first as { url: () => string }).url)();
        }

        if (!imageUrl) {
            return NextResponse.json({ error: FRIENDLY_ERRORS.serviceBusy }, { status: 503 });
        }

        // Record for rate limiting (userId='guest' is a sentinel)
        // Ensure guest user exists
        await prisma.user.upsert({
            where: { id: 'guest' },
            create: { id: 'guest', email: 'guest@flypic.ai', credits: 0 },
            update: {},
        });

        await prisma.generation.create({
            data: {
                userId: 'guest',
                prompt: prompt.trim().substring(0, 500),
                imageUrl,
                model: model.modelId,
                type: 'image',
                metadata: { ipHash, guestGeneration: true },
            },
        });

        return NextResponse.json({
            url: imageUrl,
            model: model.name,
        });
    } catch (error: unknown) {
        return errorResponse(error, { context: 'generate:guest' });
    }
}

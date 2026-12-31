/**
 * Shared helpers for the local-model API routes (server-only).
 *
 * Local runs never touch credits or billing: a signed-in user just gets the
 * result recorded in their history, an anonymous caller still gets the video.
 */

import { NextResponse } from 'next/server';
import { auth, currentUser } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';
import { ComfyUIError } from './comfyui/client';
import { localModelsEnabled } from './config';
import { isDesktopBuild } from '@/lib/desktop/mode';

export function localDisabledResponse(): NextResponse | null {
    if (localModelsEnabled()) return null;
    return NextResponse.json({ error: 'Local models are disabled on this server' }, { status: 404 });
}

export function localErrorResponse(err: unknown, fallback = 'Local generation failed'): NextResponse {
    if (err instanceof ComfyUIError) {
        const status = err.status === 503 ? 503 : err.status && err.status >= 400 && err.status < 500 ? 422 : 502;
        return NextResponse.json({ error: err.message, details: err.details }, { status });
    }
    console.error('[local-models]', err);
    return NextResponse.json({ error: err instanceof Error ? err.message : fallback }, { status: 500 });
}

/**
 * Clerk user id with a DB row (so history can be written), or null when signed out.
 * A local render doesn't need the database, so if it's unreachable (flaky link to
 * Neon) the signed-in user still gets their render — only the history row may miss.
 */
export async function resolveLocalUserId(): Promise<string | null> {
    // Desktop app: local routes bypass Clerk (offline-first) — renders are anonymous, kept on disk.
    if (isDesktopBuild()) return null;
    const { userId } = await auth();
    if (!userId) return null;
    for (let attempt = 1; ; attempt++) {
        try {
            return await ensureUserRow(userId);
        } catch (err) {
            if (attempt >= 2) {
                console.warn('[local-models] user lookup failed; rendering without a DB check:', err instanceof Error ? err.message.split('\n').pop() : err);
                return userId;
            }
            await new Promise((r) => setTimeout(r, 1500));
        }
    }
}

async function ensureUserRow(userId: string): Promise<string | null> {
    const existing = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
    if (existing) return userId;

    // Same first-touch provisioning as the cloud video route.
    const user = await currentUser();
    const email = user?.emailAddresses[0]?.emailAddress;
    if (!email) return null;
    const byEmail = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (byEmail) {
        await prisma.user.update({ where: { email }, data: { id: userId } });
    } else {
        await prisma.user.create({ data: { id: userId, email, credits: 20, role: 'user' } });
    }
    return userId;
}

/** The job's owner check: signed-out jobs are only visible while signed out. */
export async function currentUserIdOrNull(): Promise<string | null> {
    if (isDesktopBuild()) return null;
    const { userId } = await auth();
    return userId ?? null;
}

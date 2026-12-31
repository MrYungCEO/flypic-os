'use server';

/**
 * Server actions backing the /mcp installation page.
 *
 * All actions require a signed-in Clerk user. Plaintext tokens are returned
 * exactly once from `createApiToken`; everything else only ever surfaces the
 * prefix + metadata.
 */

import { auth, currentUser } from '@clerk/nextjs/server';
import { assertFeatureForUser } from '@/lib/plans/guard';
import { prisma } from '@/lib/db';
import { issueToken } from '@/lib/mcp/token';
import { revalidatePath } from 'next/cache';

export interface ApiTokenSummary {
    id: string;
    name: string;
    prefix: string;
    createdAt: string;
    lastUsedAt: string | null;
}

async function ensureUser(): Promise<{ userId: string; email: string }> {
    const { userId } = await auth();
    if (!userId) throw new Error('Unauthorized');

    const user = await currentUser();
    const email = user?.emailAddresses[0]?.emailAddress;
    if (!email) throw new Error('Email required');

    // Mirror the user-row bootstrap that /api/generate does so a brand-new
    // signup can immediately mint a token even before their first generation.
    let dbUser = await prisma.user.findUnique({ where: { id: userId } });
    if (!dbUser) {
        dbUser = await prisma.user.findUnique({ where: { email } });
        if (dbUser) {
            dbUser = await prisma.user.update({ where: { email }, data: { id: userId } });
        } else {
            dbUser = await prisma.user.create({
                data: { id: userId, email, credits: 20, role: 'user' },
            });
        }
    }

    return { userId, email };
}

export async function listApiTokens(): Promise<ApiTokenSummary[]> {
    const { userId } = await ensureUser();
    const rows = await prisma.apiToken.findMany({
        where: { userId, revokedAt: null },
        orderBy: { createdAt: 'desc' },
        select: {
            id: true,
            name: true,
            prefix: true,
            createdAt: true,
            lastUsedAt: true,
        },
    });
    return rows.map((r) => ({
        id: r.id,
        name: r.name,
        prefix: r.prefix,
        createdAt: r.createdAt.toISOString(),
        lastUsedAt: r.lastUsedAt ? r.lastUsedAt.toISOString() : null,
    }));
}

export async function createApiToken(rawName: string): Promise<{ token: string; summary: ApiTokenSummary }> {
    const { userId } = await ensureUser();

    // Creating MCP/API tokens needs the `mcp` plan feature.
    await assertFeatureForUser(userId, 'mcp');

    const name = (rawName || '').trim().slice(0, 80) || 'Untitled token';

    // Cap tokens per user to keep the table manageable.
    const activeCount = await prisma.apiToken.count({
        where: { userId, revokedAt: null },
    });
    if (activeCount >= 20) {
        throw new Error('You already have 20 active tokens. Revoke an old one first.');
    }

    const issued = issueToken();

    const row = await prisma.apiToken.create({
        data: {
            userId,
            name,
            hashedToken: issued.hashedToken,
            prefix: issued.prefix,
        },
        select: {
            id: true,
            name: true,
            prefix: true,
            createdAt: true,
            lastUsedAt: true,
        },
    });

    revalidatePath('/mcp');

    return {
        token: issued.plaintext,
        summary: {
            id: row.id,
            name: row.name,
            prefix: row.prefix,
            createdAt: row.createdAt.toISOString(),
            lastUsedAt: null,
        },
    };
}

export async function revokeApiToken(id: string): Promise<void> {
    const { userId } = await ensureUser();
    await prisma.apiToken.updateMany({
        where: { id, userId, revokedAt: null },
        data: { revokedAt: new Date() },
    });
    revalidatePath('/mcp');
}

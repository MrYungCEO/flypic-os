/**
 * Who is signed in to flypic.ai for the consent screen (Clerk session).
 *
 * Test hook: with FLYPIC_OAUTH_TEST_AUTH=1 on a NON-production server
 * (`next dev`), the `flypic_test_user` cookie names the signed-in user so the
 * OAuth e2e and screenshots can run without a real Clerk login. It is inert
 * when NODE_ENV is "production" (every `next start` / Fly deploy).
 */
import { auth } from '@clerk/nextjs/server';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/db';

export function testAuthEnabled(): boolean {
    return process.env.FLYPIC_OAUTH_TEST_AUTH === '1' && process.env.NODE_ENV !== 'production';
}

export async function consentUser(): Promise<{ id: string; email: string | null } | null> {
    if (testAuthEnabled()) {
        const id = (await cookies()).get('flypic_test_user')?.value;
        if (id) {
            const user = await prisma.user.findUnique({ where: { id }, select: { id: true, email: true } });
            if (user) return user;
        }
    }
    const { userId } = await auth();
    if (!userId) return null;
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true } });
    return { id: userId, email: user?.email ?? null };
}

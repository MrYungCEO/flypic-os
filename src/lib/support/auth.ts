import { currentUser } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

export async function requireSupportUser() {
    const user = await currentUser();
    if (!user) return { error: 'Unauthorized' as const, user: null };
    const email = user.emailAddresses[0]?.emailAddress || '';
    return {
        user: {
            id: user.id,
            email,
            displayName: [user.firstName, user.lastName].filter(Boolean).join(' ') || email,
            avatarUrl: user.imageUrl || null,
        },
        error: null,
    };
}

export async function requireSupportAdmin() {
    const { user, error } = await requireSupportUser();
    if (error || !user) return { error: 'Unauthorized' as const, user: null };
    const dbUser = await prisma.user.findUnique({ where: { id: user.id }, select: { role: true } });
    if (dbUser?.role !== 'admin') {
        return { error: 'Forbidden' as const, user: null };
    }
    return { user, error: null };
}

export async function ensureUserExists(u: { id: string; email: string; displayName: string | null; avatarUrl: string | null }) {
    try {
        await prisma.user.upsert({
            where: { id: u.id },
            update: {},
            create: {
                id: u.id,
                email: u.email,
                displayName: u.displayName,
                avatarUrl: u.avatarUrl,
                credits: 50,
                role: 'free',
                subscriptionStatus: 'free',
            },
        });
    } catch {
        // Email conflict — fall back to linking by email
        const byEmail = await prisma.user.findUnique({ where: { email: u.email } });
        if (byEmail && byEmail.id !== u.id) {
            await prisma.user.update({ where: { email: u.email }, data: { id: u.id } });
        }
    }
}

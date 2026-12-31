'use server';

import { prisma } from '@/lib/db';
import { currentUser } from '@clerk/nextjs/server';

export async function getApiKey(key: string): Promise<string | null> {
    // Basic auth check
    const user = await currentUser();
    if (!user) return null;

    const config = await prisma.config.findUnique({
        where: { key }
    });

    return config?.value || null;
}

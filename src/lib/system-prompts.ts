import { prisma } from '@/lib/db';

// Cache to avoid hitting DB on every request
const cache = new Map<string, { content: string; expiry: number }>();
const CACHE_TTL = 60_000; // 1 minute

/**
 * Get a system prompt by name. Checks DB first (admin overrides),
 * falls back to the provided default if no DB entry exists.
 */
export async function getSystemPrompt(name: string, defaultContent: string): Promise<string> {
    // Check cache
    const cached = cache.get(name);
    if (cached && Date.now() < cached.expiry) {
        return cached.content;
    }

    try {
        const dbPrompt = await prisma.systemPrompt.findUnique({
            where: { name },
            select: { content: true },
        });

        const content = dbPrompt?.content || defaultContent;

        // Cache it
        cache.set(name, { content, expiry: Date.now() + CACHE_TTL });

        return content;
    } catch {
        // DB error — use default
        return defaultContent;
    }
}

/**
 * Invalidate cache for a specific prompt (call after admin updates)
 */
export function invalidatePromptCache(name?: string) {
    if (name) {
        cache.delete(name);
    } else {
        cache.clear();
    }
}

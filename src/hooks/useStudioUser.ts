'use client';

/**
 * `useUser()` for studio components that also run embedded in a connected
 * app (flypic.ai/embed): inside an embed session there is no Clerk session,
 * the signed-in user comes from the OAuth embed token instead.
 */
import { useUser } from '@clerk/nextjs';
import { useEmbedSession } from '@/lib/embed/EmbedSession';

export function useStudioUser() {
    const clerk = useUser();
    const embed = useEmbedSession();
    if (!embed) return clerk;
    return {
        isLoaded: true,
        isSignedIn: true,
        user: { id: embed.user.id, primaryEmailAddress: embed.user.email ? { emailAddress: embed.user.email } : null },
    } as unknown as ReturnType<typeof useUser>;
}

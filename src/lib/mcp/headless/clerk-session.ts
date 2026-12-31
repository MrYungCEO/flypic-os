/**
 * Mint a short-lived Clerk sign-in ticket for an existing user.
 *
 * Because Flypic stores the Clerk user id directly as `User.id`, the MCP
 * bearer-token context already carries everything we need to create a sign-in
 * token for that same user via Clerk's Backend API. The headless browser
 * driver navigates to `<app>/sign-in?__clerk_ticket=<token>` to bootstrap a
 * real, cookie-backed session as the user — reusing Clerk auth rather than
 * inventing a parallel scheme.
 *
 * Server-only: this calls the Clerk Backend API with CLERK_SECRET_KEY.
 */

import 'server-only';
import { clerkClient } from '@clerk/nextjs/server';

export async function createSignInTicket(userId: string, expiresInSeconds = 300): Promise<string> {
    const client = await clerkClient();
    const token = await client.signInTokens.createSignInToken({
        userId,
        expiresInSeconds,
    });
    return token.token;
}

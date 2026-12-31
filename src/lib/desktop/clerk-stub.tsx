'use client';

/**
 * Inert stand-in for `@clerk/nextjs` in LOCAL-ONLY desktop builds
 * (`pnpm desktop:build --local-only`, i.e. no Clerk publishable key).
 *
 * next.config.ts aliases the package to this file for that build only, so the
 * offline app contains no sign-in code at all: every hook reports "signed out",
 * every component renders nothing. The cloud pages that import these are never
 * shown in that build (the middleware sends them to the Local Studio) — the stub
 * exists so they still compile and prerender. The hosted build and cloud-enabled
 * desktop builds use the real package.
 */

import React from 'react';

const noop = async () => {};

export function ClerkProvider({ children }: { children?: React.ReactNode }) {
    return <>{children}</>;
}

export function useAuth() {
    return { isLoaded: true, isSignedIn: false, userId: null, sessionId: null, orgId: null, getToken: async () => null, signOut: noop };
}

export function useUser() {
    return { isLoaded: true, isSignedIn: false, user: null };
}

export function useClerk() {
    return { loaded: true, user: null, session: null, signOut: noop, openSignIn: () => {}, openSignUp: () => {}, openUserProfile: () => {}, redirectToSignIn: noop };
}

export function useSignIn() {
    return { isLoaded: false, signIn: undefined, setActive: noop };
}

export function useSignUp() {
    return { isLoaded: false, signUp: undefined, setActive: noop };
}

const Nothing: React.FC<Record<string, unknown>> = () => null;
export const UserButton = Nothing;
export const SignIn = Nothing;
export const SignUp = Nothing;
export const AuthenticateWithRedirectCallback = Nothing;

export function SignOutButton({ children }: { children?: React.ReactNode }) {
    return <>{children}</>;
}

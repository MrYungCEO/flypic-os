/**
 * Desktop-app mode (safe to import from middleware, server and client code).
 *
 * The desktop build is offline-first: it must start and render with nothing but
 * a local ComfyUI. Sign-in, credits, history and every cloud model need FlyPic's
 * cloud (Clerk + the database), so they are switched off — cleanly — unless the
 * build was given cloud keys.
 *
 *   NEXT_PUBLIC_FLYPIC_DESKTOP=1   set by `pnpm desktop:build` (inlined at build time)
 *   FLYPIC_DESKTOP=1               set by the Electron shell at runtime
 */

export function isDesktopBuild(): boolean {
    return process.env.NEXT_PUBLIC_FLYPIC_DESKTOP === '1' || process.env.FLYPIC_DESKTOP === '1';
}

/** Clerk can only run with its publishable key, which is baked in at build time. */
export function clerkConfigured(): boolean {
    return !!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
}

/** Routes that work with only a local ComfyUI — they never touch Clerk or the database. */
const LOCAL_ONLY = /^\/(desktop|setup)(\/|$)|^\/api\/(local|generate\/local|models|desktop|license)(\/|$)/;

export function isLocalOnlyPath(pathname: string): boolean {
    return LOCAL_ONLY.test(pathname);
}

/** Request header the middleware sets on local-only routes so the root layout skips Clerk. */
export const LOCAL_ROUTE_HEADER = 'x-flypic-local';

export const CLOUD_UNAVAILABLE_MESSAGE = 'This needs a FlyPic cloud account, which isn’t available in the offline desktop app.';

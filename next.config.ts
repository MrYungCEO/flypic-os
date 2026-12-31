import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs";
import fs from "node:fs";
import path from "node:path";

// Desktop app build (`pnpm desktop:build`): a self-contained standalone server that
// Electron runs offline. Off for the hosted build, which is unchanged.
const desktopBuild = process.env.FLYPIC_DESKTOP_BUILD === "1";

/**
 * Folder that contains both this project and its real node_modules. They differ
 * only when node_modules is a symlink (git worktrees share the main checkout's);
 * the standalone tracer must be rooted above both or it copies no dependencies.
 */
function desktopTracingRoot(): string {
  const project = __dirname;
  let modules = path.join(project, "node_modules");
  try { modules = fs.realpathSync(modules); } catch { /* not installed yet */ }
  let root = project;
  while (!modules.startsWith(root + path.sep) && root !== path.dirname(root)) root = path.dirname(root);
  return root;
}

// Local-only desktop build (no Clerk key): swap Clerk for an inert "signed out" stub so the
// offline app carries no sign-in code and its cloud pages still compile. See src/lib/desktop/.
const localOnlyDesktop = desktopBuild && !process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
const clerkStubAliases = {
  "@clerk/nextjs": "./src/lib/desktop/clerk-stub.tsx",
  "@clerk/nextjs/server": "./src/lib/desktop/clerk-stub-server.ts",
};

// Host that serves uploaded objects (S3_PUBLIC_BASE_URL). Read at build time,
// so pass it as a Docker build arg if next/image should optimise those URLs.
const storageHost = (() => {
  try {
    return process.env.S3_PUBLIC_BASE_URL ? new URL(process.env.S3_PUBLIC_BASE_URL).hostname : null;
  } catch {
    return null;
  }
})();

const nextConfig: NextConfig = {
  // Self-contained server bundle (.next/standalone/server.js) for the container image.
  output: 'standalone',
  // Pin tracing to this repo so the standalone layout doesn't depend on
  // lockfiles in parent directories.
  outputFileTracingRoot: process.cwd(),
  typescript: {
    // Skip type checking during build (pre-existing errors tracked separately).
    ignoreBuildErrors: true,
  },
  // The `eslint.ignoreDuringBuilds` config key was removed in Next 16 — lint
  // no longer runs during `next build`. Kept intentionally absent.
  images: {
    remotePatterns: [
      ...(storageHost ? [{ protocol: 'https' as const, hostname: storageHost }] : []),
      {
        // Tigris media (virtual-host style, e.g. flypic-media.fly.storage.tigris.dev).
        // Lets feed/gallery tiles use resized thumbnails (src/lib/media-thumb.ts).
        protocol: 'https',
        hostname: '*.fly.storage.tigris.dev',
      },
      {
        protocol: 'https',
        hostname: 'fly.storage.tigris.dev',
      },
      {
        // Legacy assets uploaded before the move off Vercel Blob.
        protocol: 'https',
        hostname: '*.public.blob.vercel-storage.com',
      },
      {
        protocol: 'https',
        hostname: 'replicate.delivery',
      },
      {
        protocol: 'https',
        hostname: 'placehold.co',
      },
    ],
  },
  turbopack: localOnlyDesktop ? { resolveAlias: clerkStubAliases } : {},
  ...(desktopBuild ? { output: "standalone" as const, outputFileTracingRoot: desktopTracingRoot() } : {}),
  experimental: {
    serverActions: {
      bodySizeLimit: '50mb',
    },
  },
};

export default withSentryConfig(nextConfig, {
  // Source map upload — runs only when SENTRY_AUTH_TOKEN is present (typically CI).
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,

  silent: !process.env.CI,
  // Tunnel through a rewrite to bypass ad blockers in the browser.
  tunnelRoute: '/monitoring',
  // Hide source maps from the public bundle after they're uploaded.
  hideSourceMaps: true,
  disableLogger: true,
  // Source-map upload is skipped automatically when `authToken` is undefined,
  // so local `next build` works without Sentry credentials.
});

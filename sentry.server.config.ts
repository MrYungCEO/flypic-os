// Node.js runtime Sentry init (API routes, server components, server actions).
// Loaded via instrumentation.ts when the runtime is "nodejs".
import * as Sentry from '@sentry/nextjs';

const dsn = process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN;
const environment =
  process.env.SENTRY_ENVIRONMENT ||
  process.env.VERCEL_ENV ||
  process.env.NODE_ENV ||
  'development';

const tracesSampleRate = Number(
  process.env.SENTRY_TRACES_SAMPLE_RATE ?? (environment === 'production' ? 0.2 : 1.0)
);
const profilesSampleRate = Number(
  process.env.SENTRY_PROFILES_SAMPLE_RATE ?? (environment === 'production' ? 0.1 : 0.5)
);

if (dsn) {
  Sentry.init({
    dsn,
    environment,
    release: process.env.SENTRY_RELEASE || process.env.NEXT_PUBLIC_SENTRY_RELEASE,
    tracesSampleRate,
    profilesSampleRate,
    // Keep PII off by default — enrich explicitly with setUser() in server code.
    sendDefaultPii: false,
    // Turn on more verbose diagnostics in dev to surface init issues immediately.
    debug: environment === 'development' && process.env.SENTRY_DEBUG === '1',
    ignoreErrors: [
      // Clerk throws this when a request is unauthenticated; it's not a real error.
      'Unauthenticated',
    ],
  });
}

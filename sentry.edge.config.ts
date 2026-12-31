// Edge runtime Sentry init (middleware, edge routes).
// Loaded via instrumentation.ts when the runtime is "edge".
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

if (dsn) {
  Sentry.init({
    dsn,
    environment,
    release: process.env.SENTRY_RELEASE || process.env.NEXT_PUBLIC_SENTRY_RELEASE,
    tracesSampleRate,
    sendDefaultPii: false,
  });
}

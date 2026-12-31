// Browser/client-side Sentry init.
// Loaded automatically by @sentry/nextjs in the browser bundle.
import * as Sentry from '@sentry/nextjs';

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
const environment =
  process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT ||
  process.env.NEXT_PUBLIC_VERCEL_ENV ||
  process.env.NODE_ENV ||
  'development';

const tracesSampleRate = environment === 'production' ? 0.2 : 1.0;
const replaysSessionSampleRate = environment === 'production' ? 0.05 : 0;
const replaysOnErrorSampleRate = 1.0;

if (dsn) {
  Sentry.init({
    dsn,
    environment,
    release: process.env.NEXT_PUBLIC_SENTRY_RELEASE,
    tracesSampleRate,
    replaysSessionSampleRate,
    replaysOnErrorSampleRate,
    integrations: [
      Sentry.replayIntegration({
        maskAllText: false,
        blockAllMedia: true,
      }),
    ],
    // Avoid flooding Sentry with noisy browser extension / third-party errors.
    ignoreErrors: [
      'ResizeObserver loop limit exceeded',
      'ResizeObserver loop completed with undelivered notifications',
      'Non-Error promise rejection captured',
      'Network request failed',
      'Load failed',
    ],
    denyUrls: [
      /extensions\//i,
      /^chrome:\/\//i,
      /^chrome-extension:\/\//i,
      /^moz-extension:\/\//i,
    ],
    beforeSend(event) {
      // Drop events fired while the page is offline — they add noise without insight.
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return null;
      }
      return event;
    },
  });
}

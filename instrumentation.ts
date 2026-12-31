// Next.js instrumentation hook: dispatches Sentry init per runtime.
// See https://nextjs.org/docs/app/building-your-application/optimizing/instrumentation
import * as Sentry from '@sentry/nextjs';

export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    await import('./sentry.server.config');
    // FlyPic Desktop: resume the local-provider worker if the user connected their cloud account.
    if (process.env.FLYPIC_DESKTOP === '1') {
      try {
        const { autoStartLocalProvider } = await import('./src/lib/local-provider/service');
        autoStartLocalProvider();
      } catch (err) {
        console.warn('[local-provider] auto-start unavailable:', err instanceof Error ? err.message : err);
      }
    }
  }
  if (process.env.NEXT_RUNTIME === 'edge') {
    await import('./sentry.edge.config');
  }
}

// Forwards React Server Component render errors to Sentry (Next 15+).
export const onRequestError = Sentry.captureRequestError;

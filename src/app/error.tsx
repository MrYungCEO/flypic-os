'use client';

// App-level error boundary for segments under src/app/*. Surfaces render
// errors to Sentry and shows a recovery affordance.
import * as Sentry from '@sentry/nextjs';
import { useEffect } from 'react';

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <div
      style={{
        minHeight: '60vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '2rem',
        textAlign: 'center',
        gap: '1rem',
      }}
    >
      <h2 style={{ fontSize: '1.5rem', fontWeight: 600 }}>Something went wrong.</h2>
      <p style={{ maxWidth: 480, opacity: 0.7 }}>
        We've logged the issue and our team has been notified. You can try
        again, and the error will retry automatically.
      </p>
      {error.digest ? (
        <code style={{ fontSize: 12, opacity: 0.5 }}>ref: {error.digest}</code>
      ) : null}
      <button
        onClick={() => reset()}
        style={{
          padding: '0.5rem 1rem',
          borderRadius: 8,
          background: '#111',
          color: '#fff',
          border: 'none',
          cursor: 'pointer',
        }}
      >
        Try again
      </button>
    </div>
  );
}

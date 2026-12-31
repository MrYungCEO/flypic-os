/**
 * FlyPic error-monitoring helpers.
 *
 * Call these from API routes, libraries, and webhook handlers instead of a bare
 * `console.error`. Every helper forwards to Sentry with structured tags so alerts
 * can be filtered by surface (generation, webhook, payment, etc.), and also
 * writes a console entry so errors remain visible in local / serverless logs.
 *
 * Safe to import from code paths that run without Sentry configured: if the DSN
 * is missing, Sentry's calls are no-ops and we still log to the console.
 */
import * as Sentry from '@sentry/nextjs';
import { persistErrorEvent } from './event-log';

export type Severity = 'fatal' | 'error' | 'warning' | 'info' | 'debug';

export interface CaptureContext {
  /** Logical area that produced the error, e.g. "generation", "webhook.stripe". */
  surface?: string;
  /** Auth user id (Clerk). Attached as Sentry user + `user_id` tag. */
  userId?: string;
  /** Auth user email, if known. */
  userEmail?: string;
  /** Free-form key/value tags indexed in Sentry for filtering. */
  tags?: Record<string, string | number | boolean | null | undefined>;
  /** Verbose context (not indexed) — params, response bodies, etc. */
  extras?: Record<string, unknown>;
  /** Severity level (default: "error"). */
  level?: Severity;
  /** Optional grouping fingerprint — use to force distinct Sentry issues. */
  fingerprint?: string[];
}

/** Always-log helper. Forwards to Sentry if configured, and always writes to console. */
export function captureException(error: unknown, context: CaptureContext = {}): void {
  const {
    surface,
    userId,
    userEmail,
    tags = {},
    extras = {},
    level = 'error',
    fingerprint,
  } = context;

  // Console first — this is the failsafe if Sentry is down or unconfigured.
  const prefix = surface ? `[${surface}]` : '[error]';
  // eslint-disable-next-line no-console
  console.error(prefix, error, Object.keys(extras).length ? extras : '');

  try {
    Sentry.withScope((scope) => {
      scope.setLevel(level);
      if (surface) scope.setTag('surface', surface);
      if (userId) scope.setUser({ id: userId, email: userEmail });

      for (const [k, v] of Object.entries(tags)) {
        if (v === undefined || v === null) continue;
        scope.setTag(k, String(v));
      }
      for (const [k, v] of Object.entries(extras)) {
        scope.setExtra(k, v);
      }
      if (fingerprint && fingerprint.length) scope.setFingerprint(fingerprint);

      if (error instanceof Error) {
        Sentry.captureException(error);
      } else {
        Sentry.captureException(new Error(typeof error === 'string' ? error : JSON.stringify(error)));
      }
    });
  } catch (sentryErr) {
    // Never let the monitor itself take down the caller.
    // eslint-disable-next-line no-console
    console.error('[sentry] capture failed:', sentryErr);
  }

  // Fire-and-forget DB persistence for the in-app dashboard.
  void persistErrorEvent({
    surface,
    level,
    error,
    userId,
    tags,
    extras,
    fingerprintParts: fingerprint,
  });
}

/** Capture a message with optional structured context (non-error notable events). */
export function captureMessage(message: string, context: CaptureContext = {}): void {
  const { surface, level = 'warning', tags = {}, extras = {}, userId, userEmail } = context;
  // eslint-disable-next-line no-console
  console.warn(surface ? `[${surface}]` : '[warn]', message, Object.keys(extras).length ? extras : '');
  try {
    Sentry.withScope((scope) => {
      scope.setLevel(level);
      if (surface) scope.setTag('surface', surface);
      if (userId) scope.setUser({ id: userId, email: userEmail });
      for (const [k, v] of Object.entries(tags)) {
        if (v === undefined || v === null) continue;
        scope.setTag(k, String(v));
      }
      for (const [k, v] of Object.entries(extras)) scope.setExtra(k, v);
      Sentry.captureMessage(message);
    });
  } catch {
    /* swallow */
  }
}

/** Specialized helper for image / video generation failures. */
export function captureGenerationFailure(
  error: unknown,
  opts: {
    userId?: string;
    userEmail?: string;
    model?: string;
    action?: string;
    provider?: string;
    prompt?: string;
    extras?: Record<string, unknown>;
  }
): void {
  const { userId, userEmail, model, action, provider, prompt, extras = {} } = opts;
  captureException(error, {
    surface: 'generation',
    userId,
    userEmail,
    level: 'error',
    tags: {
      'generation.model': model,
      'generation.action': action,
      'generation.provider': provider,
    },
    extras: {
      // Truncate the prompt so we don't balloon Sentry payloads with long user text.
      prompt: prompt ? prompt.slice(0, 500) : undefined,
      ...extras,
    },
    fingerprint: ['generation', action || 'unknown', model || 'unknown'],
  });
}

/** Specialized helper for webhook failures — tags by provider + event type. */
export function captureWebhookFailure(
  provider: 'stripe' | 'clerk' | 'whop' | 'telegram' | 'payments' | string,
  error: unknown,
  opts: {
    eventType?: string;
    eventId?: string;
    userId?: string;
    extras?: Record<string, unknown>;
  } = {}
): void {
  const { eventType, eventId, userId, extras = {} } = opts;
  captureException(error, {
    surface: `webhook.${provider}`,
    userId,
    level: 'error',
    tags: {
      'webhook.provider': provider,
      'webhook.event_type': eventType,
      'webhook.event_id': eventId,
    },
    extras,
    fingerprint: ['webhook', provider, eventType || 'unknown'],
  });
}

/** Specialized helper for external API call failures (Replicate, OpenRouter, etc). */
export function captureExternalApiFailure(
  service: string,
  error: unknown,
  opts: {
    endpoint?: string;
    status?: number;
    requestId?: string;
    userId?: string;
    extras?: Record<string, unknown>;
  } = {}
): void {
  const { endpoint, status, requestId, userId, extras = {} } = opts;
  captureException(error, {
    surface: `external.${service}`,
    userId,
    level: 'error',
    tags: {
      'external.service': service,
      'external.endpoint': endpoint,
      'external.status': status,
      'external.request_id': requestId,
    },
    extras,
    fingerprint: ['external', service, endpoint || 'unknown'],
  });
}

/**
 * Run `fn` inside a Sentry performance span. Use for latency tracking of
 * generation, webhook processing, or any measurable operation.
 *
 * Attributes appear on the span and drive perf dashboards.
 */
export function withSpan<T>(
  opts: {
    name: string;
    op?: string;
    attributes?: Record<string, string | number | boolean | undefined>;
  },
  fn: () => Promise<T>
): Promise<T> {
  const { name, op = 'function', attributes = {} } = opts;
  return Sentry.startSpan({ name, op, attributes }, async (span) => {
    try {
      const result = await fn();
      span?.setStatus({ code: 1 }); // 1 = OK in OTel status codes
      return result;
    } catch (err) {
      span?.setStatus({ code: 2, message: (err as Error)?.message }); // 2 = ERROR
      throw err;
    }
  });
}

/** Track a generation with a dedicated span so latency shows up in Sentry perf. */
export function withGenerationSpan<T>(
  opts: {
    action: string;
    model?: string;
    provider?: string;
    userId?: string;
  },
  fn: () => Promise<T>
): Promise<T> {
  return withSpan(
    {
      name: `generation.${opts.action}`,
      op: 'ai.generation',
      attributes: {
        'generation.action': opts.action,
        'generation.model': opts.model,
        'generation.provider': opts.provider,
        'user.id': opts.userId,
      },
    },
    fn
  );
}

/** Attach a breadcrumb — useful for tracing the sequence of steps before an error. */
export function addBreadcrumb(
  message: string,
  opts: { category?: string; level?: Severity; data?: Record<string, unknown> } = {}
): void {
  const { category = 'app', level = 'info', data } = opts;
  try {
    Sentry.addBreadcrumb({ message, category, level, data });
  } catch {
    /* swallow */
  }
}

/**
 * Wrap a fire-and-forget promise so a rejection is captured to Sentry instead
 * of disappearing. Replaces the `.catch(() => {})` anti-pattern.
 *
 *   fireAndForget(logPlatformEvent({ ... }), { surface: 'audit' });
 */
export function fireAndForget<T>(
  promise: Promise<T>,
  context: CaptureContext = {}
): void {
  promise.catch((err) => captureException(err, { level: 'warning', ...context }));
}

/** Associate the current request with a user for error grouping. */
export function setUserContext(user: { id: string; email?: string; username?: string }): void {
  try {
    Sentry.setUser({ id: user.id, email: user.email, username: user.username });
  } catch {
    /* swallow */
  }
}

/** Clear user context — use at the end of a request in serverless environments. */
export function clearUserContext(): void {
  try {
    Sentry.setUser(null);
  } catch {
    /* swallow */
  }
}

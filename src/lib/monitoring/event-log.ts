/**
 * Persistent error-event log — writes captured errors to Postgres so the
 * in-app monitoring dashboard has something to query without depending on
 * the Sentry API.
 *
 * Designed to be best-effort: failures inside this module must never
 * propagate. The caller (captureException) already logs to console and
 * forwards to Sentry — DB persistence is additive.
 */
import { createHash } from 'node:crypto';

type PrismaLike = {
  errorEvent: {
    create: (args: { data: Record<string, unknown> }) => Promise<unknown>;
  };
};

function hashFingerprint(parts: Array<string | undefined>): string {
  const joined = parts.filter(Boolean).join('|') || 'unknown';
  return createHash('sha1').update(joined).digest('hex').slice(0, 24);
}

function extractString(value: unknown): string | undefined {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return undefined;
}

export interface PersistedErrorInput {
  surface?: string;
  level?: string;
  error: unknown;
  userId?: string;
  tags?: Record<string, string | number | boolean | null | undefined>;
  extras?: Record<string, unknown>;
  fingerprintParts?: string[];
}

export async function persistErrorEvent(input: PersistedErrorInput): Promise<void> {
  try {
    // Only persist from server/edge runtimes where a prisma client is available.
    // Edge runtime may not have access to Prisma Postgres driver — callers should
    // ensure they only invoke this from Node.
    if (typeof window !== 'undefined') return;

    // Lazy-require so bundlers that can't statically resolve prisma don't break.
    const mod = await import('@/lib/db');
    const prisma = mod.prisma as unknown as PrismaLike | undefined;
    if (!prisma?.errorEvent) return;

    const err = input.error;
    const message =
      err instanceof Error
        ? err.message
        : typeof err === 'string'
          ? err
          : (() => {
              try {
                return JSON.stringify(err);
              } catch {
                return 'Unknown error';
              }
            })();
    const errorName = err instanceof Error ? err.name : undefined;
    const stack = err instanceof Error ? err.stack?.slice(0, 8000) : undefined;

    const tags = input.tags ?? {};
    const provider =
      extractString(tags['generation.provider']) ??
      extractString(tags['webhook.provider']) ??
      extractString(tags['external.service']);
    const model = extractString(tags['generation.model']);
    const eventType = extractString(tags['webhook.event_type']);
    const endpoint = extractString(tags['external.endpoint']);
    const statusCodeRaw = tags['external.status'];
    const statusCode =
      typeof statusCodeRaw === 'number'
        ? statusCodeRaw
        : typeof statusCodeRaw === 'string' && /^\d+$/.test(statusCodeRaw)
          ? Number(statusCodeRaw)
          : null;

    const fingerprint = hashFingerprint(
      input.fingerprintParts?.length
        ? input.fingerprintParts
        : [input.surface, errorName, message?.slice(0, 80)]
    );

    const flatTags: Record<string, string> = {};
    for (const [k, v] of Object.entries(tags)) {
      if (v === undefined || v === null) continue;
      flatTags[k] = String(v);
    }

    await prisma.errorEvent.create({
      data: {
        surface: input.surface ?? 'unknown',
        level: input.level ?? 'error',
        message: message.slice(0, 1000),
        fingerprint,
        errorName: errorName ?? null,
        stack: stack ?? null,
        userId: input.userId ?? null,
        provider: provider ?? null,
        model: model ?? null,
        eventType: eventType ?? null,
        endpoint: endpoint ?? null,
        statusCode,
        tags: flatTags,
        extras: (input.extras ?? {}) as Record<string, unknown>,
        environment:
          process.env.SENTRY_ENVIRONMENT ||
          process.env.VERCEL_ENV ||
          process.env.NODE_ENV ||
          null,
        release: process.env.SENTRY_RELEASE || process.env.NEXT_PUBLIC_SENTRY_RELEASE || null,
      },
    });
  } catch {
    // Swallow — monitoring storage must never break the caller.
  }
}

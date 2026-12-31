/**
 * Provider-safe error sanitization.
 *
 * Everything we return to end users flows through here so we never leak:
 *   - provider names (Replicate, OpenAI, Anthropic, Gemini, Google, BFL, FAL,
 *     OpenRouter, Vision API, Atlas Cloud, Whop, Clerk, Runway, etc.)
 *   - our own API key/quota state
 *   - stack traces or internal file paths
 *   - raw upstream error bodies
 *
 * The raw error still gets logged server-side for debugging.
 *
 * Usage:
 *   try { ... } catch (err) {
 *     const safe = sanitizeProviderError(err, { context: 'generate' });
 *     return NextResponse.json({ error: safe.message }, { status: safe.status });
 *   }
 */

import { NextResponse } from 'next/server';

// ── Friendly copy library ─────────────────────────────────────────

export const FRIENDLY_ERRORS = {
  // Service-side capacity problems the user can't fix
  serviceBusy:
    "We're experiencing high demand right now. Please try again in a few minutes.",
  serviceUnavailable:
    "Something's off on our end. Please try again in a few minutes — if it keeps happening, contact support.",
  providerCreditsOut:
    "Your AI provider account couldn't run this request. Please check the balance and billing on your provider account, then try again.",
  timeout:
    "That took longer than expected. Please try again.",
  rateLimited:
    "You're going a little too fast — please wait a moment and try again.",

  // User-recoverable
  contentFlagged:
    "We couldn't process that request. Please try rephrasing or using a different image.",
  inputTooLarge:
    "The input is too large. Please use a smaller file or shorter prompt.",
  invalidInput:
    "Something about that request wasn't quite right. Please check your inputs and try again.",
  /** Legacy key (kept for callers). There are no credits: point at key setup. */
  insufficientUserCredits:
    "This needs your own AI key. Add your AI keys to continue.",

  // Auth
  unauthenticated: "Please sign in to continue.",
  forbidden: "You don't have access to this action.",

  // Generic last-resort
  generic:
    "Something went wrong. Please try again — if it keeps happening, contact support.",
} as const;

// ── Provider keywords we strip from any user-visible message ──────

const PROVIDER_KEYWORDS = [
  'replicate',
  'openai',
  'openrouter',
  'anthropic',
  'claude',
  'gemini',
  'google ai',
  'google cloud',
  'google vertex',
  'vertex ai',
  'vision api',
  'bfl',
  'black forest',
  'flux.1',
  'fal.ai',
  'fal ',
  'runway',
  'atlas cloud',
  'whop',
  'clerk',
  'svix',
  'stripe',
  'elevenlabs',
  'eleven labs',
  'deepgram',
  'pinecone',
  'supabase',
  'prisma',
  'postgres',
  'redis',
];

/** True if the string mentions any upstream provider by name. */
function mentionsProvider(s: string): boolean {
  const lower = s.toLowerCase();
  return PROVIDER_KEYWORDS.some((k) => lower.includes(k));
}

// ── Classification ───────────────────────────────────────────────

export type ErrorCategory =
  | 'rate_limit'
  | 'provider_credits'
  | 'service_unavailable'
  | 'timeout'
  | 'content_flagged'
  | 'input_too_large'
  | 'invalid_input'
  | 'user_credits'
  | 'auth'
  | 'forbidden'
  | 'unknown';

export interface SanitizedError {
  message: string;
  category: ErrorCategory;
  status: number;
  /** True if the original error mentioned a provider name (for logging/alerting). */
  leaked: boolean;
}

interface SanitizeOptions {
  /** Short tag for logs — "generate", "video", "face-swap", etc. */
  context?: string;
  /** Explicit user-friendly override; skips classification entirely. */
  userMessage?: string;
  /** Explicit HTTP status override. */
  status?: number;
}

// ── Pattern matchers ─────────────────────────────────────────────

const PATTERNS: Array<{
  match: RegExp;
  category: ErrorCategory;
  message: string;
  status: number;
}> = [
  // Balance/billing/quota problems on the user's own provider account
  {
    match: /(out\s*of\s*credits|insufficient\s*(funds|balance|credits?)|billing\s*(issue|limit)|quota\s*(exceeded|limit)|account\s*(suspended|disabled)|payment\s*required)/i,
    category: 'provider_credits',
    message: FRIENDLY_ERRORS.providerCreditsOut,
    status: 503,
  },
  // Too many requests / rate limit
  {
    match: /(rate\s*limit|too\s*many\s*requests|429)/i,
    category: 'rate_limit',
    message: FRIENDLY_ERRORS.rateLimited,
    status: 429,
  },
  // Timeout / deadline
  {
    match: /(timeout|timed?\s*out|deadline\s*exceeded|etimedout|econnreset)/i,
    category: 'timeout',
    message: FRIENDLY_ERRORS.timeout,
    status: 504,
  },
  // Safety / moderation / policy
  {
    match: /(safety|moderation|policy\s*violation|content\s*(policy|filter|flagged)|unsafe|nsfw|csam|blocked\s*by)/i,
    category: 'content_flagged',
    message: FRIENDLY_ERRORS.contentFlagged,
    status: 400,
  },
  // Payload / token size
  {
    match: /(too\s*(large|big|long)|context\s*length|max(imum)?\s*tokens?|payload\s*too\s*large|413|request\s*entity)/i,
    category: 'input_too_large',
    message: FRIENDLY_ERRORS.inputTooLarge,
    status: 413,
  },
  // Upstream 5xx service issues
  {
    match: /(service\s*unavailable|bad\s*gateway|internal\s*server\s*error|gateway\s*timeout|50[234]\s|502|503|504|ENOTFOUND|ECONNREFUSED)/i,
    category: 'service_unavailable',
    message: FRIENDLY_ERRORS.serviceBusy,
    status: 503,
  },
  // Auth (upstream provider auth failure == our problem, not the user's)
  {
    match: /(api\s*key|unauthorized|forbidden|401|403|invalid\s*token|auth)/i,
    category: 'service_unavailable',
    message: FRIENDLY_ERRORS.serviceUnavailable,
    status: 503,
  },
];

// ── Extract a reasonable source string from an unknown value ─────

function extractMessage(err: unknown): string {
  if (!err) return '';
  if (typeof err === 'string') return err;
  if (err instanceof Error) return `${err.name}: ${err.message}`;
  if (typeof err === 'object') {
    const anyErr = err as Record<string, unknown>;
    const parts: string[] = [];
    if (typeof anyErr.message === 'string') parts.push(anyErr.message);
    if (typeof anyErr.error === 'string') parts.push(anyErr.error);
    if (typeof anyErr.detail === 'string') parts.push(anyErr.detail);
    if (typeof anyErr.status === 'number') parts.push(String(anyErr.status));
    if (parts.length > 0) return parts.join(' ');
    try {
      return JSON.stringify(err);
    } catch {
      return '';
    }
  }
  return String(err);
}

// ── Main entry point ─────────────────────────────────────────────

export function sanitizeProviderError(
  err: unknown,
  options: SanitizeOptions = {},
): SanitizedError {
  const raw = extractMessage(err);
  const leaked = mentionsProvider(raw);

  // Always log the real thing server-side with the full context.
  // We deliberately log before any early return so nothing slips past observability.
  const logTag = options.context ? `[${options.context}]` : '[error]';
  console.error(`${logTag} upstream error:`, err);

  // Explicit override from caller — still log, still sanitize the copy.
  if (options.userMessage) {
    return {
      message: options.userMessage,
      category: 'unknown',
      status: options.status ?? 500,
      leaked,
    };
  }

  // Classify against known patterns.
  for (const p of PATTERNS) {
    if (p.match.test(raw)) {
      return {
        message: p.message,
        category: p.category,
        status: options.status ?? p.status,
        leaked,
      };
    }
  }

  // No pattern matched — fall back to the generic copy.
  return {
    message: FRIENDLY_ERRORS.generic,
    category: 'unknown',
    status: options.status ?? 500,
    leaked,
  };
}

/**
 * Convenience helper that returns a NextResponse.json() ready to be returned
 * from a route handler.
 */
export function errorResponse(
  err: unknown,
  options: SanitizeOptions = {},
): NextResponse {
  const safe = sanitizeProviderError(err, options);
  return NextResponse.json({ error: safe.message }, { status: safe.status });
}

/**
 * User-input errors that should be surfaced as-is (e.g. "Please upload an
 * image first") — skips sanitization but guarantees no provider names leak.
 */
export function userInputError(message: string, status = 400): NextResponse {
  const safe = mentionsProvider(message) ? FRIENDLY_ERRORS.invalidInput : message;
  return NextResponse.json({ error: safe }, { status });
}

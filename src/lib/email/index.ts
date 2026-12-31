/**
 * Transactional Email — top-level exports + provider factory.
 *
 * Choose provider via EMAIL_PROVIDER env ('resend' | 'postmark' | 'console').
 * If unset, we pick the first provider with configured credentials, falling
 * back to the console sink so local dev still exercises the full codepath.
 *
 * ══════════════════════════════════════════════════════════════════════
 * REQUIRED ENVIRONMENT VARIABLES
 * ══════════════════════════════════════════════════════════════════════
 *   EMAIL_PROVIDER           'resend' | 'postmark' | 'console'   (optional, auto-detects)
 *   RESEND_API_KEY           Resend API key                       (resend only)
 *   POSTMARK_SERVER_TOKEN    Postmark server token                (postmark only)
 *   POSTMARK_MESSAGE_STREAM  Postmark stream                      (optional, default 'outbound')
 *   EMAIL_FROM               e.g. 'flypic <no-reply@flypic.ai>'   (default 'flypic <no-reply@flypic.ai>')
 *   APP_URL / NEXT_PUBLIC_APP_URL  Used for CTA links            (default 'https://flypic.ai')
 *   CRON_SECRET              Bearer secret for /api/cron/* routes (existing convention)
 *
 * ══════════════════════════════════════════════════════════════════════
 * CRON SCHEDULE (registered in vercel.json)
 * ══════════════════════════════════════════════════════════════════════
 *   /api/cron/email-queue       every 5 min — retries any queued EmailLog
 *   /api/cron/weekly-summary    Mondays 14:00 UTC — weekly digest
 */

import type { EmailProvider, EmailProviderName } from './types';
import { ResendProvider } from './providers/resend';
import { PostmarkProvider } from './providers/postmark';
import { LoopsProvider } from './providers/loops';
import { SmtpProvider } from './providers/smtp';
import { ConsoleProvider } from './providers/console';

let cached: EmailProvider | null = null;

export function getEmailProvider(): EmailProvider {
  if (cached) return cached;
  cached = createProvider();
  return cached;
}

/** Reset the memoized provider — used by tests and when env changes at runtime. */
export function __resetEmailProviderForTests() {
  cached = null;
}

function createProvider(): EmailProvider {
  const requested = (process.env.EMAIL_PROVIDER || '').toLowerCase() as EmailProviderName | '';

  const tryResend = () => (process.env.RESEND_API_KEY ? new ResendProvider() : null);
  const tryPostmark = () => (process.env.POSTMARK_SERVER_TOKEN ? new PostmarkProvider() : null);
  const tryLoops = () => (process.env.LOOPS_API_KEY ? new LoopsProvider() : null);
  const trySmtp = () => (process.env.SMTP_HOST && process.env.SMTP_USER ? new SmtpProvider() : null);

  try {
    if (requested === 'resend') {
      const p = tryResend();
      if (p) return p;
    }
    if (requested === 'postmark') {
      const p = tryPostmark();
      if (p) return p;
    }
    if (requested === 'loops') {
      const p = tryLoops();
      if (p) return p;
    }
    if (requested === 'smtp') {
      const p = trySmtp();
      if (p) return p;
    }
    if (requested === 'console') {
      return new ConsoleProvider();
    }

    // Auto-detect: prefer SMTP > Resend > Postmark > Loops > Console
    const smtp = trySmtp();
    if (smtp) return smtp;
    const resend = tryResend();
    if (resend) return resend;
    const postmark = tryPostmark();
    if (postmark) return postmark;
    const loops = tryLoops();
    if (loops) return loops;
  } catch (err) {
    console.error('[email] Failed to init provider, falling back to console:', err);
  }

  console.warn(
    '[email] No RESEND_API_KEY or POSTMARK_SERVER_TOKEN found — using console provider. Emails will NOT be delivered.'
  );
  return new ConsoleProvider();
}

export * from './types';
export { enqueueEmail, processEmailQueue, sendNow } from './queue';
export {
  sendWelcomeEmail,
  sendPaymentReceiptEmail,
  sendLowCreditEmail,
  sendWeeklySummaryEmail,
  checkLowCreditThreshold,
  sendSupportReplyEmail,
  sendBugUpdateEmail,
  sendAnnouncementEmail,
} from './service';
export { syncContactToLoops, triggerLoopsEvent } from './providers/loops';

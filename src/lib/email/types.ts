/**
 * Transactional Email — provider-agnostic types
 *
 * All providers implement the same `EmailProvider` interface so the service
 * layer never knows whether Resend, Postmark, or the console sink is active.
 */

export type EmailProviderName = 'resend' | 'postmark' | 'loops' | 'smtp' | 'console';

export type EmailTemplate =
  | 'welcome'
  | 'payment-receipt'
  | 'credits-low'
  | 'weekly-summary'
  | 'support-reply'
  | 'bug-update'
  | 'announcement';

export interface EmailMessage {
  to: string;
  from?: string;
  replyTo?: string;
  subject: string;
  html: string;
  text: string;
  /** Provider tag / stream for deliverability analytics */
  tag?: string;
  /** Arbitrary metadata forwarded to the provider when supported */
  metadata?: Record<string, string>;
  /** Idempotency key — senders set this to prevent dup sends on retry */
  idempotencyKey?: string;
}

export interface SendResult {
  success: boolean;
  providerMessageId?: string;
  error?: string;
  /** True when the caller should schedule another attempt. 4xx validation errors should set false. */
  retriable?: boolean;
}

export interface EmailProvider {
  readonly name: EmailProviderName;
  send(message: EmailMessage): Promise<SendResult>;
}

import type { EmailMessage, EmailProvider, SendResult } from '../types';

/**
 * Resend provider — https://resend.com/docs/api-reference/emails/send-email
 *
 * Implemented with fetch to avoid adding a hard SDK dependency; the Resend SDK
 * is a thin wrapper around the same REST endpoint.
 */
export class ResendProvider implements EmailProvider {
  readonly name = 'resend' as const;

  private readonly apiKey: string;
  private readonly defaultFrom: string;

  constructor() {
    const key = process.env.RESEND_API_KEY;
    if (!key) {
      throw new Error('RESEND_API_KEY is not set');
    }
    this.apiKey = key;
    this.defaultFrom = process.env.EMAIL_FROM || 'flypic <no-reply@flypic.ai>';
  }

  async send(message: EmailMessage): Promise<SendResult> {
    const body: Record<string, unknown> = {
      from: message.from || this.defaultFrom,
      to: [message.to],
      subject: message.subject,
      html: message.html,
      text: message.text,
    };
    if (message.replyTo) body.reply_to = message.replyTo;
    if (message.tag) body.tags = [{ name: 'template', value: message.tag }];
    if (message.metadata) body.headers = { 'X-Entity-Ref-ID': message.idempotencyKey || '' };

    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
          ...(message.idempotencyKey ? { 'Idempotency-Key': message.idempotencyKey } : {}),
        },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const text = await res.text().catch(() => '');
        // 4xx = permanent (invalid address/body); 429/5xx = retriable
        const retriable = res.status === 429 || res.status >= 500;
        return {
          success: false,
          error: `Resend ${res.status}: ${text.slice(0, 500)}`,
          retriable,
        };
      }

      const json = (await res.json().catch(() => ({}))) as { id?: string };
      return { success: true, providerMessageId: json.id };
    } catch (err) {
      return {
        success: false,
        error: err instanceof Error ? err.message : String(err),
        retriable: true,
      };
    }
  }
}

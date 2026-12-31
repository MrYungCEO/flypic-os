import type { EmailMessage, EmailProvider, SendResult } from '../types';

/**
 * Postmark provider — https://postmarkapp.com/developer/user-guide/send-email-with-api
 */
export class PostmarkProvider implements EmailProvider {
  readonly name = 'postmark' as const;

  private readonly serverToken: string;
  private readonly defaultFrom: string;
  private readonly messageStream: string;

  constructor() {
    const token = process.env.POSTMARK_SERVER_TOKEN;
    if (!token) {
      throw new Error('POSTMARK_SERVER_TOKEN is not set');
    }
    this.serverToken = token;
    this.defaultFrom = process.env.EMAIL_FROM || 'flypic <no-reply@flypic.ai>';
    this.messageStream = process.env.POSTMARK_MESSAGE_STREAM || 'outbound';
  }

  async send(message: EmailMessage): Promise<SendResult> {
    const body: Record<string, unknown> = {
      From: message.from || this.defaultFrom,
      To: message.to,
      Subject: message.subject,
      HtmlBody: message.html,
      TextBody: message.text,
      MessageStream: this.messageStream,
      TrackOpens: true,
      TrackLinks: 'HtmlAndText',
    };
    if (message.replyTo) body.ReplyTo = message.replyTo;
    if (message.tag) body.Tag = message.tag;
    if (message.metadata) body.Metadata = message.metadata;

    try {
      const res = await fetch('https://api.postmarkapp.com/email', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          'X-Postmark-Server-Token': this.serverToken,
        },
        body: JSON.stringify(body),
      });

      const json = (await res.json().catch(() => ({}))) as {
        MessageID?: string;
        ErrorCode?: number;
        Message?: string;
      };

      if (!res.ok || (json.ErrorCode && json.ErrorCode !== 0)) {
        // Postmark error codes: 300/400/405/406/10 etc are permanent; 500+/429 retriable.
        // Conservative default: retry on 5xx and 429, otherwise permanent.
        const retriable = res.status === 429 || res.status >= 500;
        return {
          success: false,
          error: `Postmark ${res.status}${json.ErrorCode ? `/${json.ErrorCode}` : ''}: ${json.Message || ''}`.trim(),
          retriable,
        };
      }

      return { success: true, providerMessageId: json.MessageID };
    } catch (err) {
      return {
        success: false,
        error: err instanceof Error ? err.message : String(err),
        retriable: true,
      };
    }
  }
}

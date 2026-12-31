import type { EmailMessage, EmailProvider, SendResult } from '../types';

/**
 * Console provider — used when no email API key is configured (dev/CI).
 * Logs the outbound message to stdout and reports success. This keeps the
 * lifecycle wiring honest even in local dev.
 */
export class ConsoleProvider implements EmailProvider {
  readonly name = 'console' as const;

  async send(message: EmailMessage): Promise<SendResult> {
    console.log(
      `\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
        `[email:console] ${message.tag || 'untagged'}\n` +
        `  To:      ${message.to}\n` +
        `  From:    ${message.from || process.env.EMAIL_FROM || 'no-reply@flypic.ai'}\n` +
        `  Subject: ${message.subject}\n` +
        `  Text:\n${indent(message.text, 4)}\n` +
        `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`
    );
    return { success: true, providerMessageId: `console_${Date.now()}` };
  }
}

function indent(s: string, spaces: number): string {
  const pad = ' '.repeat(spaces);
  return s
    .split('\n')
    .map((line) => pad + line)
    .join('\n');
}

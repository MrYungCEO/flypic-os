/**
 * Dunning — email dispatch wrapper.
 *
 * Renders the template, sends via the configured provider, and logs the
 * attempt to the DunningEmail table. Failures are swallowed (and logged)
 * so they never break the retry pipeline — the next cron pass can retry.
 */

import { prisma } from '@/lib/db';
import { getEmailProvider } from '@/lib/email';
import { renderDunningEmail, type DunningEmailType, type DunningEmailVars } from './templates';

export async function sendDunningEmail(args: {
  failedPaymentId: string;
  userId: string;
  recipient: string;
  type: DunningEmailType;
  vars: DunningEmailVars;
}): Promise<{ ok: boolean; error?: string }> {
  const { failedPaymentId, userId, recipient, type, vars } = args;

  const { subject, html, text } = renderDunningEmail(type, vars);

  try {
    const provider = getEmailProvider();
    const result = await provider.send({
      to: recipient,
      subject,
      html,
      text,
      tag: `dunning.${type}`,
      idempotencyKey: `dunning:${failedPaymentId}:${type}`,
      metadata: { failedPaymentId, type },
    });

    await prisma.dunningEmail.create({
      data: {
        failedPaymentId,
        userId,
        emailType: type,
        subject,
        recipient,
        status: result.success ? 'sent' : 'failed',
        providerMessageId: result.providerMessageId,
        error: result.error,
      },
    });

    return { ok: result.success, error: result.error };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[dunning] sendDunningEmail failed:', message);
    try {
      await prisma.dunningEmail.create({
        data: {
          failedPaymentId,
          userId,
          emailType: type,
          subject,
          recipient,
          status: 'failed',
          error: message,
        },
      });
    } catch {
      // ignore — logging failure shouldn't cascade
    }
    return { ok: false, error: message };
  }
}

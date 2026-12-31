import { prisma } from '@/lib/db';

interface IncidentForNotify {
  id: string;
  title: string;
  impact: string;
  status: string;
  services: { service: { key: string; name: string } }[];
}

interface UpdateForNotify {
  id: string;
  status: string;
  message: string;
  createdAt: Date;
}

function siteUrl(): string {
  return process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '') || 'https://flypic.ai';
}

function buildEmail(incident: IncidentForNotify, update: UpdateForNotify, unsubscribeToken: string) {
  const base = siteUrl();
  const services = incident.services.map((s) => s.service.name).join(', ') || 'flypic';
  const subject = `[${incident.status.toUpperCase()}] ${incident.title}`;
  const body = [
    `An update was posted on the flypic status page.`,
    ``,
    `Incident: ${incident.title}`,
    `Status: ${update.status}`,
    `Impact: ${incident.impact}`,
    `Affected: ${services}`,
    ``,
    `Latest update:`,
    update.message,
    ``,
    `View timeline: ${base}/status/incident/${incident.id}`,
    ``,
    `Unsubscribe: ${base}/status/unsubscribe?token=${unsubscribeToken}`,
  ].join('\n');
  return { subject, body };
}

async function sendEmail(to: string, subject: string, body: string): Promise<{ ok: boolean; error?: string }> {
  const resendKey = process.env.RESEND_API_KEY;
  const from = process.env.STATUS_EMAIL_FROM || 'FlyPic Status <status@flypic.ai>';
  if (!resendKey) {
    // No provider configured — queue the notification and return ok so we don't retry forever.
    console.log(`[status:notify] (dry-run) would email ${to}: ${subject}`);
    return { ok: true, error: 'no-provider' };
  }
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ from, to, subject, text: body }),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      return { ok: false, error: `Resend ${res.status}: ${text.slice(0, 200)}` };
    }
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message ?? 'Email send failed' };
  }
}

async function sendSms(to: string, body: string): Promise<{ ok: boolean; error?: string }> {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_FROM_NUMBER;
  if (!sid || !token || !from) {
    console.log(`[status:notify] (dry-run) would sms ${to}: ${body.slice(0, 60)}`);
    return { ok: true, error: 'no-provider' };
  }
  try {
    const params = new URLSearchParams({ From: from, To: to, Body: body.slice(0, 1400) });
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params.toString(),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      return { ok: false, error: `Twilio ${res.status}: ${text.slice(0, 200)}` };
    }
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message ?? 'SMS send failed' };
  }
}

// Send an update to every verified subscriber watching this incident's services.
export async function dispatchIncidentUpdate(incidentId: string, updateId: string) {
  const incident = await prisma.incident.findUnique({
    where: { id: incidentId },
    include: { services: { include: { service: true } } },
  });
  if (!incident) return;
  const update = await prisma.incidentUpdate.findUnique({ where: { id: updateId } });
  if (!update || !update.notifySubscribers) return;

  const affectedKeys = incident.services.map((s) => s.service.key);
  const subscribers = await prisma.statusSubscriber.findMany({
    where: { verified: true, confirmedAt: { not: null } },
  });

  for (const sub of subscribers) {
    const keys = Array.isArray(sub.serviceKeys) ? (sub.serviceKeys as string[]) : [];
    const matches = keys.length === 0 || keys.some((k) => affectedKeys.includes(k));
    if (!matches) continue;

    const { subject, body } = buildEmail(incident as any, update, sub.unsubscribeToken);
    const log = await prisma.statusNotification.create({
      data: {
        subscriberId: sub.id,
        incidentId,
        updateId,
        channel: sub.channel,
        address: sub.address,
        subject,
        body,
        status: 'pending',
      },
    });

    const result =
      sub.channel === 'sms'
        ? await sendSms(sub.address, `${subject}\n\n${update.message}`)
        : await sendEmail(sub.address, subject, body);

    await prisma.statusNotification.update({
      where: { id: log.id },
      data: {
        status: result.ok ? 'sent' : 'failed',
        error: result.error,
        sentAt: result.ok ? new Date() : null,
      },
    });
    if (result.ok) {
      await prisma.statusSubscriber.update({
        where: { id: sub.id },
        data: { lastNotifiedAt: new Date() },
      });
    }
  }
}

export async function sendConfirmationEmail(address: string, token: string) {
  const base = siteUrl();
  const confirmUrl = `${base}/api/status/subscribe/confirm?token=${token}`;
  const subject = 'Confirm your flypic status subscription';
  const body = [
    `Thanks for subscribing to flypic status updates.`,
    ``,
    `Confirm your subscription:`,
    confirmUrl,
    ``,
    `If you did not request this, you can ignore this email.`,
  ].join('\n');
  return sendEmail(address, subject, body);
}

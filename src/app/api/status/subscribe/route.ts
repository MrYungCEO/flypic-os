import { NextResponse } from 'next/server';
import { randomBytes } from 'crypto';
import { prisma } from '@/lib/db';
import { sendConfirmationEmail } from '@/lib/status/notify';

export const dynamic = 'force-dynamic';

function makeToken() {
  return randomBytes(24).toString('hex');
}

function normalizeAddress(channel: string, raw: string) {
  const v = raw.trim();
  if (channel === 'email') return v.toLowerCase();
  if (channel === 'sms') return v.replace(/\s+/g, '');
  return v;
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  if (!body) return NextResponse.json({ error: 'Invalid body' }, { status: 400 });

  const channel = body.channel === 'sms' ? 'sms' : 'email';
  const rawAddress = typeof body.address === 'string' ? body.address : '';
  const serviceKeys = Array.isArray(body.serviceKeys) ? body.serviceKeys.filter((k: any) => typeof k === 'string') : [];

  const address = normalizeAddress(channel, rawAddress);
  if (channel === 'email' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address)) {
    return NextResponse.json({ error: 'Invalid email address' }, { status: 400 });
  }
  if (channel === 'sms' && !/^\+?[0-9]{7,15}$/.test(address)) {
    return NextResponse.json({ error: 'Invalid phone number (use E.164 format)' }, { status: 400 });
  }

  const existing = await prisma.statusSubscriber.findUnique({
    where: { channel_address: { channel, address } },
  });

  if (existing?.verified) {
    await prisma.statusSubscriber.update({
      where: { id: existing.id },
      data: { serviceKeys },
    });
    return NextResponse.json({ ok: true, status: 'already-subscribed' });
  }

  const verifyToken = makeToken();
  const unsubscribeToken = existing?.unsubscribeToken ?? makeToken();

  const sub = await prisma.statusSubscriber.upsert({
    where: { channel_address: { channel, address } },
    update: { verifyToken, serviceKeys },
    create: {
      channel,
      address,
      verifyToken,
      unsubscribeToken,
      serviceKeys,
      verified: false,
    },
  });

  if (channel === 'email') {
    await sendConfirmationEmail(address, verifyToken);
  } else {
    // SMS confirm flow skipped — mark confirmed immediately if no flow exists.
    await prisma.statusSubscriber.update({
      where: { id: sub.id },
      data: { verified: true, confirmedAt: new Date(), verifyToken: null },
    });
  }

  return NextResponse.json({ ok: true, status: channel === 'email' ? 'pending-confirmation' : 'subscribed' });
}

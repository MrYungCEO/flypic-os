import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';

export const dynamic = 'force-dynamic';

async function unsubscribeByToken(token: string | null) {
  const base = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '') || '';
  if (!token) return NextResponse.redirect(`${base}/status?unsubscribe=invalid`);
  const sub = await prisma.statusSubscriber.findUnique({ where: { unsubscribeToken: token } });
  if (!sub) return NextResponse.redirect(`${base}/status?unsubscribe=invalid`);
  await prisma.statusSubscriber.delete({ where: { id: sub.id } });
  return NextResponse.redirect(`${base}/status?unsubscribe=done`);
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  return unsubscribeByToken(url.searchParams.get('token'));
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  return unsubscribeByToken(body?.token ?? null);
}

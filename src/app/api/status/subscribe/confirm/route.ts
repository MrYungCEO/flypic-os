import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const token = url.searchParams.get('token');
  const base = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '') || '';

  if (!token) {
    return NextResponse.redirect(`${base}/status?subscribe=invalid`);
  }
  const sub = await prisma.statusSubscriber.findUnique({ where: { verifyToken: token } });
  if (!sub) {
    return NextResponse.redirect(`${base}/status?subscribe=invalid`);
  }
  await prisma.statusSubscriber.update({
    where: { id: sub.id },
    data: { verified: true, confirmedAt: new Date(), verifyToken: null },
  });
  return NextResponse.redirect(`${base}/status?subscribe=confirmed`);
}

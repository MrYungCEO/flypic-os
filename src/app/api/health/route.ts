import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';

export const dynamic = 'force-dynamic';

/**
 * Lightweight liveness probe. Safe to hit from anywhere — returns 200 if the
 * app is up and the database is reachable. External uptime monitors and our
 * own internal health probe call this.
 */
export async function GET() {
  const started = Date.now();
  try {
    await prisma.$queryRaw`SELECT 1`;
    return NextResponse.json(
      {
        ok: true,
        uptimeMs: typeof process !== 'undefined' ? Math.round(process.uptime() * 1000) : null,
        latencyMs: Date.now() - started,
        env: process.env.APP_ENV || process.env.VERCEL_ENV || process.env.NODE_ENV || 'unknown',
      },
      { status: 200 }
    );
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: (err as Error)?.message ?? 'db unreachable' },
      { status: 503 }
    );
  }
}

export async function HEAD() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return new NextResponse(null, { status: 200 });
  } catch {
    return new NextResponse(null, { status: 503 });
  }
}

import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * Process liveness for the container platform (Fly [checks]). Deliberately
 * touches nothing external — a database blip must not take the only machine
 * out of rotation. Use /api/health for the DB-backed readiness probe.
 */
export async function GET() {
  return NextResponse.json({ ok: true, uptimeMs: Math.round(process.uptime() * 1000) });
}

export async function HEAD() {
  return new NextResponse(null, { status: 200 });
}

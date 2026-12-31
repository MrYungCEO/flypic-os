import { NextResponse } from 'next/server';
import { timingSafeEqual } from 'crypto';

/**
 * Guard for /api/cron/* routes. The scheduler (scripts/cron-runner.mjs) sends
 * `Authorization: Bearer <CRON_SECRET>`; `x-cron-secret` is accepted too.
 *
 * In production the secret is mandatory — a missing CRON_SECRET fails closed
 * rather than leaving the routes open. In local dev with no secret set the
 * routes stay callable.
 *
 * Returns a response to send back when the request is rejected, else null.
 */
export function rejectUnauthorizedCron(request: Request): NextResponse | null {
  const secret = process.env.CRON_SECRET;

  if (!secret) {
    if (process.env.NODE_ENV === 'production') {
      return NextResponse.json({ error: 'CRON_SECRET is not configured' }, { status: 503 });
    }
    return null;
  }

  const bearer = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  const provided = bearer || request.headers.get('x-cron-secret') || '';

  const a = Buffer.from(provided);
  const b = Buffer.from(secret);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  return null;
}

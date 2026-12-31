import { NextResponse } from 'next/server';
import { getPublicSnapshot } from '@/lib/status/service';

export const dynamic = 'force-dynamic';

// Lightweight public snapshot consumed by the status badge and external embeds.
// CORS-enabled so it can be dropped into any page.
export async function GET(request: Request) {
  const url = new URL(request.url);
  const days = Math.min(parseInt(url.searchParams.get('days') || '90', 10) || 90, 180);
  const snapshot = await getPublicSnapshot(days);
  return NextResponse.json(snapshot, {
    headers: {
      'Cache-Control': 'public, max-age=30, s-maxage=30',
      'Access-Control-Allow-Origin': '*',
    },
  });
}

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,OPTIONS',
      'Access-Control-Allow-Headers': 'content-type',
    },
  });
}

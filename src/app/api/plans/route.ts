/**
 * FlyPic Plans API
 *
 * Returns the SELLABLE plans: Free, Starter ($9/mo), Pro ($29/mo). The
 * archived Creator/Studio plans are never listed (existing subscribers keep
 * Pro access via the webhook mapping in src/lib/plans/features.ts).
 */

import { NextResponse } from 'next/server';
import { buildPlanList } from '@/lib/plans/catalog';
import { whopProvider } from '@/lib/payments/providers/whop';

export async function GET() {
  try {
    return NextResponse.json({ plans: buildPlanList(whopProvider.getAllPlans()) });
  } catch (error) {
    console.error('[Plans API] Error:', error);
    return NextResponse.json({ error: 'Failed to fetch plans' }, { status: 500 });
  }
}

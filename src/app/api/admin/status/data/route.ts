import { NextResponse } from 'next/server';
import { loadAdminStatusData } from '@/app/admin/statusActions';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const data = await loadAdminStatusData();
    return NextResponse.json(data);
  } catch (err: any) {
    return NextResponse.json({ error: err?.message ?? 'Forbidden' }, { status: 403 });
  }
}

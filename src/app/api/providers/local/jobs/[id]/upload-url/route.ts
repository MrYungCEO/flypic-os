import { NextResponse } from 'next/server';
import { localCallerUserId } from '@/lib/local-provider/auth';
import { localJobUploadUrl } from '@/lib/provider-jobs/local';

export const dynamic = 'force-dynamic';

/** Presigned PUT for the job output: { workerId, leaseId, contentType, size } → { uploadUrl, headers, outputUrl }. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
    const userId = await localCallerUserId(req);
    const { id } = await params;
    const body = await req.json().catch(() => null);
    const { status, body: out } = await localJobUploadUrl(userId, id, body);
    return NextResponse.json(out, { status, headers: { 'Cache-Control': 'no-store' } });
}

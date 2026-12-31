import { rejectUnauthorizedCron } from '@/lib/cron-auth';
import { NextResponse } from 'next/server';
import { executeDueScheduledWorkflows } from '@/app/admin/scheduledWorkflowActions';

// This endpoint is designed to be called by a cron job (e.g., Vercel Cron)
// Configure in vercel.json with { "crons": [{ "path": "/api/cron/execute-scheduled", "schedule": "*/5 * * * *" }] }

export async function GET(request: Request) {
    const unauthorized = rejectUnauthorizedCron(request);
    if (unauthorized) return unauthorized;

    try {
        const result = await executeDueScheduledWorkflows();
        return NextResponse.json({
            success: true,
            message: `Executed ${result.executed} of ${result.total} scheduled workflows`,
            ...result,
        });
    } catch (error: any) {
        console.error('Cron execution error:', error);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}

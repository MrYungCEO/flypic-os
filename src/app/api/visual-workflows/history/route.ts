import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import {
  saveWorkflowExecution,
  getWorkflowExecutions,
  getExecutionDetails,
} from '@/app/admin/executionActions';

// CORS headers
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 200, headers: corsHeaders });
}

// GET - Get execution history for a workflow
export async function GET(request: Request) {
  try {
    const { userId } = await auth();

    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: corsHeaders });
    }

    const url = new URL(request.url);
    const workflowId = url.searchParams.get('workflowId');
    const executionId = url.searchParams.get('executionId');

    // Get specific execution details
    if (executionId) {
      const details = await getExecutionDetails(executionId);
      return NextResponse.json(details, { headers: corsHeaders });
    }

    // Get all executions for a workflow
    if (workflowId) {
      const executions = await getWorkflowExecutions(workflowId);
      return NextResponse.json({ executions }, { headers: corsHeaders });
    }

    return NextResponse.json(
      { error: 'workflowId or executionId is required' },
      { status: 400, headers: corsHeaders }
    );
  } catch (error: any) {
    console.error('Execution history GET error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to fetch history' },
      { status: 500, headers: corsHeaders }
    );
  }
}

// POST - Save execution history
export async function POST(request: Request) {
  try {
    const { userId } = await auth();

    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: corsHeaders });
    }

    const body = await request.json();
    const {
      workflowId,
      workflowName,
      nodes,
      connections,
      executionData,
      status,
      error,
      startTime,
      endTime,
    } = body;

    if (!workflowId || !workflowName) {
      return NextResponse.json(
        { error: 'workflowId and workflowName are required' },
        { status: 400, headers: corsHeaders }
      );
    }

    const result = await saveWorkflowExecution({
      workflowId,
      workflowName,
      nodes,
      connections,
      executionData,
      status,
      error,
      startTime: startTime ? new Date(startTime) : new Date() as any,
      endTime: endTime ? new Date(endTime) : new Date() as any,
    });

    return NextResponse.json(result, { headers: corsHeaders });
  } catch (error: any) {
    console.error('Execution history POST error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to save execution' },
      { status: 500, headers: corsHeaders }
    );
  }
}

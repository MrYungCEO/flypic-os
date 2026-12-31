import { NextResponse } from 'next/server';
import { requireFeature } from '@/lib/plans/guard';
import { auth } from '@clerk/nextjs/server';
import {
  executeNode,
  executeVisualWorkflow,
  WorkflowNode,
} from '@/app/admin/visualWorkflowActions';
import { logPlatformEvent } from '@/lib/audit';

// CORS headers
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 200, headers: corsHeaders });
}

// POST - Execute a node or workflow
export async function POST(request: Request) {
  try {
    const { userId } = await auth();

    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: corsHeaders });
    }

    const gate = await requireFeature('workflows', { userId, headers: corsHeaders });
    if (!gate.ok) return gate.response;

    const body = await request.json();
    const { action, node, nodes, connections, inputData } = body;

    // Execute single node
    if (action === 'executeNode' && node) {
      console.log('[Execute] Running node:', node.id, node.type);
      const result = await executeNode(node as WorkflowNode, inputData || {});
      console.log('[Execute] Node result:', node.id, result.success);

      if (result.success) {
        logPlatformEvent({
          action: 'workflow.executed',
          entityType: 'workflow',
          entityId: node.id,
          userId,
          newValue: { type: 'node', nodeType: node.type },
        }).catch(() => {});
      }

      return NextResponse.json(result, { headers: corsHeaders });
    }

    // Execute full workflow
    if (action === 'executeWorkflow' && nodes && connections) {
      const result = await executeVisualWorkflow(nodes, connections);

      if (result.success) {
        logPlatformEvent({
          action: 'workflow.executed',
          entityType: 'workflow',
          userId,
          newValue: { type: 'workflow', nodeCount: nodes.length },
        }).catch(() => {});
      }

      return NextResponse.json(result, { headers: corsHeaders });
    }

    return NextResponse.json(
      { error: 'Invalid action or missing parameters' },
      { status: 400, headers: corsHeaders }
    );
  } catch (error: any) {
    console.error('Workflow execute error:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Execution failed' },
      { status: 500, headers: corsHeaders }
    );
  }
}

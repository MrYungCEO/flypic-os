import { NextResponse } from 'next/server';
import { requireFeature } from '@/lib/plans/guard';
import { auth } from '@clerk/nextjs/server';
import {
  getUserVisualWorkflows,
  getPublicVisualWorkflows,
  saveVisualWorkflow,
} from '@/app/admin/visualWorkflowActions';

// CORS headers
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 200, headers: corsHeaders });
}

// GET - List user's visual workflows
export async function GET(request: Request) {
  try {
    const { userId } = await auth();

    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: corsHeaders });
    }

    const [personalWorkflows, publicWorkflows] = await Promise.all([
      getUserVisualWorkflows(),
      getPublicVisualWorkflows(),
    ]);

    // Merge and deduplicate
    const workflowMap = new Map();
    
    personalWorkflows.forEach((w: any) => {
      workflowMap.set(w.id, { ...w, isMine: true });
    });

    publicWorkflows.forEach((w: any) => {
      if (!workflowMap.has(w.id)) {
        workflowMap.set(w.id, { ...w, isMine: false });
      }
    });

    const workflows = Array.from(workflowMap.values()).sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );

    return NextResponse.json({ workflows }, { headers: corsHeaders });
  } catch (error: any) {
    console.error('Visual workflows GET error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to fetch workflows' },
      { status: 500, headers: corsHeaders }
    );
  }
}

// POST - Create new visual workflow
export async function POST(request: Request) {
  try {
    const { userId } = await auth();

    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: corsHeaders });
    }

    const gate = await requireFeature('visualWorkflows', { userId, headers: corsHeaders });
    if (!gate.ok) return gate.response;

    const body = await request.json();
    const { name, description, nodes, connections, isPublic } = body;

    if (!name || !nodes) {
      return NextResponse.json(
        { error: 'Name and nodes are required' },
        { status: 400, headers: corsHeaders }
      );
    }

    const workflow = await saveVisualWorkflow({
      name,
      description,
      nodes,
      connections: connections || [],
      isPublic: isPublic || false,
    });

    return NextResponse.json(workflow, { headers: corsHeaders });
  } catch (error: any) {
    console.error('Visual workflows POST error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to create workflow' },
      { status: 500, headers: corsHeaders }
    );
  }
}

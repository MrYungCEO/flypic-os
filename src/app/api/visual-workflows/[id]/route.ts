import { NextResponse } from 'next/server';
import { requireFeature } from '@/lib/plans/guard';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

// CORS headers
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, PUT, DELETE, PATCH, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 200, headers: corsHeaders });
}

// GET - Fetch single workflow by ID
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const { userId } = await auth();

    if (!userId) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401, headers: corsHeaders }
      );
    }

    const workflow = await prisma.visualWorkflow.findFirst({
      where: {
        id,
        OR: [
          { userId },
          { isPublic: true },
        ],
      },
    });

    if (!workflow) {
      return NextResponse.json(
        { error: 'Workflow not found' },
        { status: 404, headers: corsHeaders }
      );
    }

    // Parse JSON fields
    let nodes = workflow.nodes;
    let connections = workflow.connections;
    
    if (typeof nodes === 'string') {
      try { nodes = JSON.parse(nodes); } catch (e) { nodes = []; }
    }
    if (typeof connections === 'string') {
      try { connections = JSON.parse(connections); } catch (e) { connections = []; }
    }

    return NextResponse.json({
      id: workflow.id,
      name: workflow.name,
      description: workflow.description,
      nodes,
      connections,
      isPublic: workflow.isPublic,
      userId: workflow.userId,
      createdAt: workflow.createdAt,
      updatedAt: workflow.updatedAt,
    }, { headers: corsHeaders });
  } catch (error: any) {
    console.error('Visual workflow GET error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to fetch workflow' },
      { status: 500, headers: corsHeaders }
    );
  }
}

// PUT - Update workflow
export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const { userId } = await auth();

    if (!userId) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401, headers: corsHeaders }
      );
    }

    const gate = await requireFeature('visualWorkflows', { userId, headers: corsHeaders });
    if (!gate.ok) return gate.response;

    // Verify ownership
    const existing = await prisma.visualWorkflow.findFirst({
      where: { id, userId },
    });

    if (!existing) {
      return NextResponse.json(
        { error: 'Workflow not found or unauthorized' },
        { status: 404, headers: corsHeaders }
      );
    }

    const body = await request.json();
    const { name, description, nodes, connections, isPublic } = body;

    const workflow = await prisma.visualWorkflow.update({
      where: { id },
      data: {
        name: name || existing.name,
        description: description !== undefined ? description : existing.description,
        nodes: nodes ? JSON.stringify(nodes) : (existing.nodes as any),
        connections: connections ? JSON.stringify(connections) : (existing.connections as any),
        isPublic: isPublic !== undefined ? isPublic : existing.isPublic,
        updatedAt: new Date(),
      },
    });

    return NextResponse.json({
      id: workflow.id,
      name: workflow.name,
      description: workflow.description,
      isPublic: workflow.isPublic,
      updatedAt: workflow.updatedAt,
    }, { headers: corsHeaders });
  } catch (error: any) {
    console.error('Visual workflow PUT error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to update workflow' },
      { status: 500, headers: corsHeaders }
    );
  }
}

// DELETE - Delete workflow
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const { userId } = await auth();

    if (!userId) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401, headers: corsHeaders }
      );
    }

    // Verify ownership
    const existing = await prisma.visualWorkflow.findFirst({
      where: { id, userId },
    });

    if (!existing) {
      return NextResponse.json(
        { error: 'Workflow not found or unauthorized' },
        { status: 404, headers: corsHeaders }
      );
    }

    await prisma.visualWorkflow.delete({
      where: { id },
    });

    return NextResponse.json({ success: true }, { headers: corsHeaders });
  } catch (error: any) {
    console.error('Visual workflow DELETE error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to delete workflow' },
      { status: 500, headers: corsHeaders }
    );
  }
}

// PATCH - Toggle public/private
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const { userId } = await auth();

    if (!userId) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401, headers: corsHeaders }
      );
    }

    // Verify ownership
    const existing = await prisma.visualWorkflow.findFirst({
      where: { id, userId },
    });

    if (!existing) {
      return NextResponse.json(
        { error: 'Workflow not found or unauthorized' },
        { status: 404, headers: corsHeaders }
      );
    }

    const body = await request.json();
    const { isPublic } = body;

    const workflow = await prisma.visualWorkflow.update({
      where: { id },
      data: {
        isPublic: isPublic !== undefined ? isPublic : !existing.isPublic,
        updatedAt: new Date(),
      },
    });

    return NextResponse.json({
      id: workflow.id,
      isPublic: workflow.isPublic,
    }, { headers: corsHeaders });
  } catch (error: any) {
    console.error('Visual workflow PATCH error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to update workflow' },
      { status: 500, headers: corsHeaders }
    );
  }
}

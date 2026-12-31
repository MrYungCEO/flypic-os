import { NextResponse } from 'next/server';
import { requireFeature } from '@/lib/plans/guard';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';
import { getEnabledWorkflows } from '@/app/admin/workflowActions';
import { getUserVisualWorkflows } from '@/app/admin/visualWorkflowActions';
import { getUpcomingScheduledWorkflows } from '@/app/admin/scheduledWorkflowActions';

export async function GET(request: Request) {
  try {
    const { userId } = await auth();

    // Fetch template workflows (public/enabled ones)
    let templateWorkflows: any[] = [];
    try {
      templateWorkflows = await getEnabledWorkflows();
    } catch (e) {
      console.error('Error fetching template workflows:', e);
    }

    // Fetch user's visual workflows if authenticated
    let visualWorkflows: any[] = [];
    if (userId) {
      try {
        visualWorkflows = await getUserVisualWorkflows();
      } catch (e) {
        console.error('Error fetching visual workflows:', e);
      }
    }

    // Fetch scheduled workflows if authenticated
    let scheduledWorkflows: any[] = [];
    if (userId) {
      try {
        scheduledWorkflows = await getUpcomingScheduledWorkflows(10);
      } catch (e) {
        console.error('Error fetching scheduled workflows:', e);
      }
    }

    return NextResponse.json({
      workflows: templateWorkflows.map(w => ({
        id: w.id,
        name: w.name,
        description: w.description,
        category: w.category || 'general',
        thumbnail: w.thumbnail || null,
        outputCount: w.outputCount || 1,
        outputType: w.outputType || 'image',
        inputs: w.inputs || [],
      })),
      visualWorkflows: visualWorkflows.map(vw => ({
        id: vw.id,
        name: vw.name,
        description: vw.description,
        createdAt: vw.createdAt,
        updatedAt: vw.updatedAt,
        isPublic: vw.isPublic,
      })),
      scheduledWorkflows: scheduledWorkflows.map(sw => ({
        id: sw.id,
        workflowId: sw.workflowId,
        workflowName: sw.workflowName,
        scheduledAt: sw.scheduledAt,
        status: sw.status,
      })),
    });
  } catch (error: any) {
    console.error('Workflows API error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to fetch workflows' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const { userId } = await auth();
    
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { action, workflowId, formData, scheduledAt } = body;

    if (action === 'execute') {
      const gate = await requireFeature('workflows', { userId });
      if (!gate.ok) return gate.response;

      // Execute workflow logic - placeholder
      return NextResponse.json({
        success: true,
        message: 'Workflow execution started',
        executionId: `exec_${Date.now()}`,
      });
    }

    if (action === 'schedule') {
      const gate = await requireFeature('scheduledWorkflows', { userId });
      if (!gate.ok) return gate.response;

      // Schedule workflow logic - placeholder
      return NextResponse.json({
        success: true,
        message: 'Workflow scheduled',
        scheduleId: `sched_${Date.now()}`,
      });
    }

    return NextResponse.json(
      { error: 'Invalid action' },
      { status: 400 }
    );
  } catch (error: any) {
    console.error('Workflows POST error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to process request' },
      { status: 500 }
    );
  }
}

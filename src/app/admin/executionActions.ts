'use server';

import { prisma } from '@/lib/db';
import { currentUser } from '@clerk/nextjs/server';

// Save execution result
export async function saveWorkflowExecution(data: {
    workflowId?: string;
    workflowName: string;
    nodes: any[];
    connections: any[];
    executionData: any; // The full execution results map
    status: 'success' | 'error';
    startTime: number;
    endTime: number;
    error?: string;
}) {
    const user = await currentUser();
    if (!user) return null; // Or throw, but for background save we might be lenient

    try {
        const duration = data.endTime - data.startTime;

        const execution = await prisma.workflowExecution.create({
            data: {
                userId: user.id,
                workflowId: data.workflowId || null,
                workflowName: data.workflowName,
                status: data.status,
                startTime: new Date(data.startTime),
                endTime: new Date(data.endTime),
                duration,
                nodes: data.nodes,
                connections: data.connections,
                executionData: data.executionData,
                error: data.error
            }
        });
        return execution;
    } catch (error) {
        console.error("Failed to save execution history:", error);
        return null;
    }
}

// Get recent executions for a workflow (or all if no ID)
export async function getWorkflowExecutions(workflowId?: string, limit: number = 20) {
    const user = await currentUser();
    if (!user) return [];

    try {
        const whereClause: any = { userId: user.id };
        if (workflowId) {
            whereClause.workflowId = workflowId;
        }

        const executions = await prisma.workflowExecution.findMany({
            where: whereClause,
            orderBy: { startTime: 'desc' },
            take: limit,
            select: {
                id: true,
                status: true,
                startTime: true,
                duration: true,
                workflowName: true,
                error: true
                // Exclude heavy fields for list view
            }
        });
        return executions;
    } catch (error) {
        console.error("Failed to fetch executions:", error);
        return [];
    }
}

// Get full details of a specific execution
export async function getExecutionDetails(id: string) {
    const user = await currentUser();
    if (!user) return null;

    try {
        const execution = await prisma.workflowExecution.findUnique({
            where: { id },
        });

        if (!execution || execution.userId !== user.id) return null;
        return execution;
    } catch (error) {
        console.error("Failed to fetch execution details:", error);
        return null;
    }
}

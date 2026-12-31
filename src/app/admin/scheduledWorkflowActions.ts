'use server';

import { prisma } from '@/lib/db';
import { assertFeatureForUser } from '@/lib/plans/guard';
import { currentUser } from '@clerk/nextjs/server';
import { revalidatePath } from 'next/cache';

// Safe access to model
const getScheduledWorkflowDelegate = () => {
    const p = prisma as any;
    if (!p.scheduledWorkflow) {
        console.warn('ScheduledWorkflow model not available. Run: npx prisma generate');
        return null;
    }
    return p.scheduledWorkflow;
};

const getWorkflowDelegate = () => {
    const p = prisma as any;
    return p.workflow || null;
};

// Get user's scheduled workflows
export async function getScheduledWorkflows() {
    const user = await currentUser();
    if (!user) throw new Error("Unauthorized");

    const delegate = getScheduledWorkflowDelegate();
    if (!delegate) return [];

    const schedules = await delegate.findMany({
        where: { userId: user.id },
        orderBy: { scheduledAt: 'asc' },
    });
    return schedules;
}

// Get upcoming scheduled workflows (for dashboard preview)
export async function getUpcomingScheduledWorkflows(limit: number = 5) {
    const user = await currentUser();
    if (!user) return [];

    const delegate = getScheduledWorkflowDelegate();
    if (!delegate) return [];

    const now = new Date();
    const schedules = await delegate.findMany({
        where: {
            userId: user.id,
            status: 'pending',
            scheduledAt: { gte: now },
        },
        orderBy: { scheduledAt: 'asc' },
        take: limit,
    });
    return schedules;
}

// Get scheduled workflows for a date range (for calendar)
export async function getScheduledWorkflowsByRange(startDate: Date, endDate: Date) {
    const user = await currentUser();
    if (!user) return [];

    const delegate = getScheduledWorkflowDelegate();
    if (!delegate) return [];

    const schedules = await delegate.findMany({
        where: {
            userId: user.id,
            scheduledAt: {
                gte: startDate,
                lte: endDate,
            },
        },
        orderBy: { scheduledAt: 'asc' },
        select: {
            id: true,
            userId: true,
            workflowId: true,
            workflowName: true,
            workflowType: true,
            // formData: true, // Excluding this as well since it may contain base64 images causing 5MB limit
            scheduledAt: true,
            status: true,
            errorMessage: true,
            executedAt: true,
            createdAt: true,
            // Exclude heavy fields (executionProgress, result) to prevent 5MB limit error
        }
    });
    return schedules;
}

// Schedule a workflow
export async function scheduleWorkflow(data: {
    workflowId: string;
    workflowName: string;
    workflowType?: 'template' | 'visual';
    formData: Record<string, any>;
    scheduledAt: Date;
    repeatCount?: number;
}) {
    const user = await currentUser();
    if (!user) throw new Error("Unauthorized");

    // "Run now" from the Workflows page also lands here (it creates a tracking
    // row scheduled for the current moment). Only a genuinely future or
    // repeated run needs the `scheduledWorkflows` feature; an immediate run
    // needs `workflows`.
    const isFutureRun = new Date(data.scheduledAt).getTime() - Date.now() > 2 * 60_000;
    const isScheduling = isFutureRun || (data.repeatCount || 1) > 1;
    await assertFeatureForUser(user.id, isScheduling ? 'scheduledWorkflows' : 'workflows');

    const delegate = getScheduledWorkflowDelegate();
    if (!delegate) throw new Error("Model not available");

    const count = data.repeatCount || 1;
    const createdSchedules = [];

    // Create schedules in parallel promises for efficiency if count > 1
    const promises = [];
    for (let i = 0; i < count; i++) {
        promises.push(
            delegate.create({
                data: {
                    userId: user.id,
                    workflowId: data.workflowId,
                    workflowName: data.workflowName,
                    workflowType: data.workflowType || 'template',
                    formData: data.formData,
                    scheduledAt: data.scheduledAt,
                    status: 'pending',
                },
            })
        );
    }

    const results = await Promise.all(promises);

    revalidatePath('/app');
    // Return the first one or all? The caller usually expects one object, but for batch it might change.
    // For now, return the first one to maintain compatibility, or maybe just the array.
    // The existing calls expect a single object return.
    return results[0];
}

// Update a scheduled workflow
export async function updateScheduledWorkflow(id: string, data: {
    formData?: Record<string, any>;
    scheduledAt?: Date;
}) {
    const user = await currentUser();
    if (!user) throw new Error("Unauthorized");

    const delegate = getScheduledWorkflowDelegate();
    if (!delegate) throw new Error("Model not available");

    const schedule = await delegate.update({
        where: { id },
        data: {
            ...(data.formData && { formData: data.formData }),
            ...(data.scheduledAt && { scheduledAt: data.scheduledAt }),
        },
    });

    revalidatePath('/app');
    return schedule;
}

// Delete a scheduled workflow
export async function deleteScheduledWorkflow(id: string) {
    const user = await currentUser();
    if (!user) throw new Error("Unauthorized");

    const delegate = getScheduledWorkflowDelegate();
    if (!delegate) throw new Error("Model not available");

    try {
        await delegate.delete({ where: { id } });
    } catch (error: any) {
        // If record not found (P2025), consider it success (already deleted)
        if (error.code === 'P2025' || error.message?.includes('Record to delete does not exist')) {
            console.warn(`Attempted to delete missing schedule ${id}, ignoring.`);
        } else {
            throw error;
        }
    }

    revalidatePath('/app');
    return { success: true };
}

// Get single scheduled workflow by ID (for real-time preview)
export async function getScheduledWorkflowById(id: string) {
    const user = await currentUser();
    if (!user) throw new Error("Unauthorized");

    const delegate = getScheduledWorkflowDelegate();
    if (!delegate) return null;

    return await delegate.findUnique({ where: { id } });
}

// Update execution progress (for real-time node tracking)
export async function updateExecutionProgress(id: string, progress: {
    currentNode?: string | null;
    completedNodes: string[];
    nodeResults: Record<string, any>;
    nodeErrors?: Record<string, string>;
}) {
    const delegate = getScheduledWorkflowDelegate();
    if (!delegate) throw new Error("Model not available");

    await delegate.update({
        where: { id },
        data: { executionProgress: progress },
    });
}

// Mark scheduled workflow as completed or failed
export async function completeScheduledWorkflow(id: string, success: boolean, result?: any, errorMessage?: string) {
    const delegate = getScheduledWorkflowDelegate();
    if (!delegate) throw new Error("Model not available");

    await delegate.update({
        where: { id },
        data: {
            status: success ? 'completed' : 'failed',
            result: result || null,
            errorMessage: errorMessage || null,
            executedAt: new Date(),
        },
    });
}

// Run scheduled workflow immediately (manual trigger)
export async function runScheduledWorkflowNow(id: string) {
    const user = await currentUser();
    if (!user) throw new Error("Unauthorized");
    await assertFeatureForUser(user.id, 'scheduledWorkflows');

    const delegate = getScheduledWorkflowDelegate();
    if (!delegate) throw new Error("Model not available");

    const schedule = await delegate.findUnique({ where: { id } });
    if (!schedule || schedule.userId !== user.id) {
        throw new Error("Schedule not found");
    }

    // Mark as running
    await delegate.update({
        where: { id },
        data: {
            status: 'running',
            executionProgress: { currentNode: null, completedNodes: [], nodeResults: {} }
        },
    });

    return { started: true, scheduleId: id };
}

// Execute due scheduled workflows (for cron)
export async function executeDueScheduledWorkflows() {
    const delegate = getScheduledWorkflowDelegate();
    const workflowDelegate = getWorkflowDelegate();
    if (!delegate || !workflowDelegate) return { executed: 0 };

    const now = new Date();

    // Find pending workflows that are due
    const dueSchedules = await delegate.findMany({
        where: {
            status: 'pending',
            scheduledAt: { lte: now },
        },
    });

    let executed = 0;

    for (const schedule of dueSchedules) {
        try {
            // Mark as running
            await delegate.update({
                where: { id: schedule.id },
                data: { status: 'running' },
            });

            // Retrieve Scheduled Workflow to check type (it's already in 'schedule' variable)

            if (schedule.workflowType === 'visual') {
                // Execute Visual Workflow directly
                // We import dynamically to avoid circular dependencies if any
                const { executeVisualWorkflowWithProgress } = await import('./visualWorkflowActions');

                // executed in background to prevent hanging the cron job
                executeVisualWorkflowWithProgress(schedule.workflowId, schedule.id)
                    .catch(err => console.error(`Background execution failed for ${schedule.id}:`, err));

                // We assume it started successfully
                executed++;

            } else {
                // LEGACY Template Workflow Logic
                const workflow = await workflowDelegate.findUnique({
                    where: { id: schedule.workflowId },
                });

                if (!workflow || !workflow.enabled) {
                    await delegate.update({
                        where: { id: schedule.id },
                        data: { status: 'failed', errorMessage: 'Workflow not found or disabled' },
                    });
                    continue;
                }

                // Execute webhook
                const response = await fetch(workflow.webhookUrl, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        userId: schedule.userId,
                        workflowId: workflow.id,
                        workflowName: workflow.name,
                        inputs: schedule.formData,
                        scheduled: true,
                        scheduledAt: schedule.scheduledAt,
                    }),
                });

                if (!response.ok) {
                    throw new Error(`Webhook returned ${response.status}`);
                }

                const result = await response.json();

                await delegate.update({
                    where: { id: schedule.id },
                    data: {
                        status: 'completed',
                        result: result,
                        executedAt: new Date(),
                    },
                });

                executed++;
            }
        } catch (error: any) {
            await delegate.update({
                where: { id: schedule.id },
                data: {
                    status: 'failed',
                    errorMessage: error.message,
                    executedAt: new Date(),
                },
            });
        }
    }

    return { executed, total: dueSchedules.length };
}

// Force stop all running and pending workflows
export async function forceStopAllWorkflows() {
    const user = await currentUser();
    if (!user) throw new Error("Unauthorized");

    const delegate = getScheduledWorkflowDelegate();
    if (!delegate) throw new Error("Model not available");

    // Update all running workflows to failed
    const runningResult = await delegate.updateMany({
        where: {
            userId: user.id,
            status: 'running',
        },
        data: {
            status: 'failed',
            errorMessage: 'Force stopped by user',
            executedAt: new Date(),
        },
    });

    // Update all pending workflows to failed
    const pendingResult = await delegate.updateMany({
        where: {
            userId: user.id,
            status: 'pending',
        },
        data: {
            status: 'failed',
            errorMessage: 'Force stopped by user',
            executedAt: new Date(),
        },
    });

    revalidatePath('/app');

    return {
        stoppedRunning: runningResult.count,
        stoppedPending: pendingResult.count,
    };
}

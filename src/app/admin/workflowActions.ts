'use server';

import { prisma } from '@/lib/db';
import { assertFeatureForUser } from '@/lib/plans/guard';
import { currentUser } from '@clerk/nextjs/server';
import { revalidatePath } from 'next/cache';

// Type definitions
export interface WorkflowInputData {
    id?: string;
    fieldName: string;
    fieldType: string;
    label: string;
    placeholder?: string;
    required: boolean;
    options?: string[];
    orderIndex: number;
}

export interface WorkflowData {
    id?: string;
    name: string;
    description?: string | null;
    webhookUrl: string;
    outputType?: string;
    outputCount?: number;
    icon?: string;
    category?: string;
    enabled?: boolean;
    thumbnail?: string | null;
    inputs?: WorkflowInputData[];
}

// Safe access to workflow models
const getWorkflowDelegate = () => {
    const p = prisma as any;
    if (!p.workflow) {
        console.warn('Workflow model not available. Run: npx prisma generate');
        return null;
    }
    return p.workflow;
};

const getWorkflowInputDelegate = () => {
    const p = prisma as any;
    if (!p.workflowInput) {
        console.warn('WorkflowInput model not available. Run: npx prisma generate');
        return null;
    }
    return p.workflowInput;
};

// Get all workflows (for admin)
export async function getWorkflows() {
    const user = await currentUser();
    if (!user) throw new Error("Unauthorized");

    const delegate = getWorkflowDelegate();
    if (!delegate) return [];

    const workflows = await delegate.findMany({
        orderBy: { createdAt: 'desc' },
        include: { inputs: { orderBy: { orderIndex: 'asc' } } },
    });
    return workflows;
}

// Get only enabled workflows (for public display)
export async function getEnabledWorkflows() {
    const delegate = getWorkflowDelegate();
    if (!delegate) return [];

    const workflows = await delegate.findMany({
        where: { enabled: true },
        orderBy: { createdAt: 'desc' },
        include: { inputs: { orderBy: { orderIndex: 'asc' } } },
    });
    return workflows;
}

// Get single workflow by ID with inputs
export async function getWorkflowById(id: string) {
    const delegate = getWorkflowDelegate();
    if (!delegate) return null;

    const workflow = await delegate.findUnique({
        where: { id },
        include: { inputs: { orderBy: { orderIndex: 'asc' } } },
    });
    return workflow;
}

// Create a new workflow
export async function createWorkflow(data: WorkflowData) {
    const user = await currentUser();
    if (!user) throw new Error("Unauthorized");

    const delegate = getWorkflowDelegate();
    if (!delegate) throw new Error("Workflow model not available");

    const { inputs, ...workflowData } = data;

    const workflow = await delegate.create({
        data: {
            name: workflowData.name,
            description: workflowData.description,
            webhookUrl: workflowData.webhookUrl,
            outputType: workflowData.outputType || 'images',
            outputCount: workflowData.outputCount || 1,
            icon: workflowData.icon || 'Sparkles',
            category: workflowData.category || 'generation',
            enabled: workflowData.enabled ?? true,
            thumbnail: workflowData.thumbnail,
            createdBy: user.id,
            inputs: inputs ? {
                create: inputs.map((input, index) => ({
                    fieldName: input.fieldName,
                    fieldType: input.fieldType,
                    label: input.label,
                    placeholder: input.placeholder,
                    required: input.required,
                    options: input.options || [],
                    orderIndex: index,
                })),
            } : undefined,
        },
        include: { inputs: true },
    });

    revalidatePath('/admin');
    revalidatePath('/app');
    return workflow;
}

// Update an existing workflow
export async function updateWorkflow(id: string, data: Partial<WorkflowData>) {
    const user = await currentUser();
    if (!user) throw new Error("Unauthorized");

    const delegate = getWorkflowDelegate();
    const inputDelegate = getWorkflowInputDelegate();
    if (!delegate || !inputDelegate) throw new Error("Workflow model not available");

    const { inputs, ...workflowData } = data;

    // Update workflow
    await delegate.update({
        where: { id },
        data: {
            ...(workflowData.name && { name: workflowData.name }),
            ...(workflowData.description !== undefined && { description: workflowData.description }),
            ...(workflowData.webhookUrl && { webhookUrl: workflowData.webhookUrl }),
            ...(workflowData.outputType && { outputType: workflowData.outputType }),
            ...(workflowData.outputCount !== undefined && { outputCount: workflowData.outputCount }),
            ...(workflowData.icon && { icon: workflowData.icon }),
            ...(workflowData.category && { category: workflowData.category }),
            ...(workflowData.enabled !== undefined && { enabled: workflowData.enabled }),
            ...(workflowData.thumbnail !== undefined && { thumbnail: workflowData.thumbnail }),
        },
    });

    // If inputs provided, replace all inputs
    if (inputs !== undefined) {
        await inputDelegate.deleteMany({ where: { workflowId: id } });

        if (inputs.length > 0) {
            await inputDelegate.createMany({
                data: inputs.map((input, index) => ({
                    workflowId: id,
                    fieldName: input.fieldName,
                    fieldType: input.fieldType,
                    label: input.label,
                    placeholder: input.placeholder,
                    required: input.required,
                    options: input.options || [],
                    orderIndex: index,
                })),
            });
        }
    }

    const updated = await delegate.findUnique({
        where: { id },
        include: { inputs: { orderBy: { orderIndex: 'asc' } } },
    });

    revalidatePath('/admin');
    revalidatePath('/app');
    return updated;
}

// Delete a workflow
export async function deleteWorkflow(id: string) {
    const user = await currentUser();
    if (!user) throw new Error("Unauthorized");

    const delegate = getWorkflowDelegate();
    if (!delegate) throw new Error("Workflow model not available");

    await delegate.delete({ where: { id } });

    revalidatePath('/admin');
    revalidatePath('/app');
    return { success: true };
}

// Toggle enabled status
export async function toggleWorkflowEnabled(id: string) {
    const user = await currentUser();
    if (!user) throw new Error("Unauthorized");

    const delegate = getWorkflowDelegate();
    if (!delegate) throw new Error("Workflow model not available");

    const workflow = await delegate.findUnique({ where: { id } });
    if (!workflow) throw new Error("Workflow not found");

    const updated = await delegate.update({
        where: { id },
        data: { enabled: !workflow.enabled },
    });

    revalidatePath('/admin');
    revalidatePath('/app');
    return updated;
}

// Execute workflow (call webhook)
export async function executeWorkflow(workflowId: string, formData: Record<string, any>) {
    const user = await currentUser();
    if (!user) throw new Error("Unauthorized");
    await assertFeatureForUser(user.id, 'workflows');

    const delegate = getWorkflowDelegate();
    if (!delegate) throw new Error("Workflow model not available");

    const workflow = await delegate.findUnique({
        where: { id: workflowId },
        include: { inputs: true },
    });

    if (!workflow) throw new Error("Workflow not found");
    if (!workflow.enabled) throw new Error("Workflow is disabled");

    // Call the webhook
    try {
        const response = await fetch(workflow.webhookUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                userId: user.id,
                workflowId: workflow.id,
                workflowName: workflow.name,
                inputs: formData,
            }),
        });

        if (!response.ok) {
            throw new Error(`Webhook returned ${response.status}`);
        }

        const result = await response.json();
        return { success: true, data: result };
    } catch (error: any) {
        console.error('Workflow execution error:', error);
        throw new Error(`Failed to execute workflow: ${error.message}`);
    }
}

import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

// POST /api/templates/[id]/clone - Clone a template to user's workflows
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
    try {
        const { id } = await params;
        const { userId } = await auth();
        
        if (!userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        // Get the template with its workflow
        const template = await prisma.workflowTemplate.findUnique({
            where: { id },
            include: {
                workflow: true
            }
        });

        if (!template) {
            return NextResponse.json({ error: 'Template not found' }, { status: 404 });
        }

        // Check access - must be public or owned by user
        if (!template.isPublic && template.userId !== userId) {
            return NextResponse.json({ error: 'Access denied' }, { status: 403 });
        }

        // Create a new workflow cloned from the template
        const clonedWorkflow = await prisma.visualWorkflow.create({
            data: {
                userId,
                name: `${template.title} (cloned)`,
                description: template.description || template.workflow.description,
                nodes: template.workflow.nodes as any,
                connections: template.workflow.connections as any,
                isPublic: false,
                fromTemplateId: template.id,
            }
        });

        // Increment usage count
        await prisma.workflowTemplate.update({
            where: { id },
            data: { usageCount: { increment: 1 } }
        });

        return NextResponse.json({ 
            success: true,
            workflow: clonedWorkflow,
            message: `Cloned "${template.title}" to your workflows`
        });
    } catch (error: any) {
        console.error('Failed to clone template:', error);
        return NextResponse.json({ error: 'Failed to clone template' }, { status: 500 });
    }
}

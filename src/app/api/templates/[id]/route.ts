import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

// GET /api/templates/[id] - Get a single template
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
    try {
        const { id } = await params;
        const { userId } = await auth();

        const template = await prisma.workflowTemplate.findUnique({
            where: { id },
            include: {
                user: { select: { id: true, displayName: true, avatarUrl: true } },
                workflow: { select: { id: true, name: true, description: true, nodes: true, connections: true } }
            }
        });

        if (!template) {
            return NextResponse.json({ error: 'Template not found' }, { status: 404 });
        }

        // Check access - public or owned by user
        if (!template.isPublic && template.userId !== userId) {
            return NextResponse.json({ error: 'Access denied' }, { status: 403 });
        }

        return NextResponse.json({ template });
    } catch (error: any) {
        console.error('Failed to fetch template:', error);
        return NextResponse.json({ error: 'Failed to fetch template' }, { status: 500 });
    }
}

// PATCH /api/templates/[id] - Update template details
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
    try {
        const { id } = await params;
        const { userId } = await auth();
        
        if (!userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        // Verify ownership
        const existing = await prisma.workflowTemplate.findFirst({
            where: { id, userId }
        });

        if (!existing) {
            return NextResponse.json({ error: 'Template not found or not owned by user' }, { status: 404 });
        }

        const body = await req.json();
        const { title, description, thumbnailUrl, thumbnailType, isPublic, category, tags } = body;

        const template = await prisma.workflowTemplate.update({
            where: { id },
            data: {
                ...(title !== undefined && { title }),
                ...(description !== undefined && { description }),
                ...(thumbnailUrl !== undefined && { thumbnailUrl }),
                ...(thumbnailType !== undefined && { thumbnailType }),
                ...(isPublic !== undefined && { isPublic }),
                ...(category !== undefined && { category }),
                ...(tags !== undefined && { tags }),
            },
            include: {
                user: { select: { id: true, displayName: true, avatarUrl: true } },
                workflow: { select: { id: true, name: true } }
            }
        });

        return NextResponse.json({ template });
    } catch (error: any) {
        console.error('Failed to update template:', error);
        return NextResponse.json({ error: 'Failed to update template' }, { status: 500 });
    }
}

// DELETE /api/templates/[id] - Delete a template
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
    try {
        const { id } = await params;
        const { userId } = await auth();
        
        if (!userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        // Verify ownership
        const existing = await prisma.workflowTemplate.findFirst({
            where: { id, userId }
        });

        if (!existing) {
            return NextResponse.json({ error: 'Template not found or not owned by user' }, { status: 404 });
        }

        await prisma.workflowTemplate.delete({ where: { id } });

        return NextResponse.json({ success: true });
    } catch (error: any) {
        console.error('Failed to delete template:', error);
        return NextResponse.json({ error: 'Failed to delete template' }, { status: 500 });
    }
}

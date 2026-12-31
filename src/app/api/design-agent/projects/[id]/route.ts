import { auth } from '@clerk/nextjs/server';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';

interface RouteParams {
    params: Promise<{ id: string }>;
}

// GET /api/design-agent/projects/[id] - Get project with images
export async function GET(request: Request, { params }: RouteParams) {
    const { userId } = await auth();
    const { id } = await params;
    
    if (!userId) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const project = await prisma.project.findFirst({
            where: { id, userId },
            include: {
                generations: {
                    orderBy: { createdAt: 'desc' },
                    take: 50,
                    select: {
                        id: true,
                        prompt: true,
                        imageUrl: true,
                        createdAt: true,
                    },
                },
                _count: { select: { generations: true } },
            },
        });

        if (!project) {
            return NextResponse.json({ error: 'Project not found' }, { status: 404 });
        }

        return NextResponse.json({
            project: {
                id: project.id,
                name: project.name,
                description: project.description,
                color: project.color || '#8B5CF6',
                coverImage: project.coverImage,
                imageCount: project._count.generations,
                images: project.generations.map(g => ({
                    id: g.id,
                    url: g.imageUrl,
                    prompt: g.prompt,
                    createdAt: g.createdAt.toISOString(),
                })),
                createdAt: project.createdAt.toISOString(),
                updatedAt: project.updatedAt.toISOString(),
            },
        });
    } catch (error) {
        console.error('Failed to fetch project:', error);
        return NextResponse.json({ error: 'Failed to fetch project' }, { status: 500 });
    }
}

// PATCH /api/design-agent/projects/[id] - Update project
export async function PATCH(request: Request, { params }: RouteParams) {
    const { userId } = await auth();
    const { id } = await params;
    
    if (!userId) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const body = await request.json();
        const { name, description, color, imageUrl } = body;

        // Verify ownership
        const existing = await prisma.project.findFirst({
            where: { id, userId },
        });

        if (!existing) {
            return NextResponse.json({ error: 'Project not found' }, { status: 404 });
        }

        // If imageUrl is provided, add that generation to this project
        if (imageUrl) {
            const updated = await prisma.generation.updateMany({
                where: { userId, imageUrl },
                data: { projectId: id },
            });
            return NextResponse.json({
                success: true,
                imagesAdded: updated.count,
            });
        }

        const project = await prisma.project.update({
            where: { id },
            data: {
                ...(name && { name: name.trim() }),
                ...(description !== undefined && { description: description?.trim() }),
                ...(color && { color }),
            },
        });

        return NextResponse.json({
            success: true,
            project: {
                id: project.id,
                name: project.name,
                description: project.description,
                color: project.color,
            },
        });
    } catch (error) {
        console.error('Failed to update project:', error);
        return NextResponse.json({ error: 'Failed to update project' }, { status: 500 });
    }
}

// DELETE /api/design-agent/projects/[id] - Delete project
export async function DELETE(request: Request, { params }: RouteParams) {
    const { userId } = await auth();
    const { id } = await params;
    
    if (!userId) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        // Verify ownership
        const project = await prisma.project.findFirst({
            where: { id, userId },
        });

        if (!project) {
            return NextResponse.json({ error: 'Project not found' }, { status: 404 });
        }

        // Unlink all generations (they become uncategorized)
        await prisma.generation.updateMany({
            where: { projectId: id },
            data: { projectId: null },
        });

        // Delete the project
        await prisma.project.delete({
            where: { id },
        });

        return NextResponse.json({ success: true });
    } catch (error) {
        console.error('Failed to delete project:', error);
        return NextResponse.json({ error: 'Failed to delete project' }, { status: 500 });
    }
}

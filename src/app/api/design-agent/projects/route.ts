import { auth } from '@clerk/nextjs/server';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';

// GET /api/design-agent/projects - List all projects
export async function GET() {
    const { userId } = await auth();
    
    if (!userId) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const projects = await prisma.project.findMany({
            where: { userId },
            orderBy: { updatedAt: 'desc' },
            include: {
                _count: { select: { generations: true } },
            },
        });

        return NextResponse.json({
            projects: projects.map(p => ({
                id: p.id,
                name: p.name,
                description: p.description,
                color: p.color || '#8B5CF6',
                coverImage: p.coverImage,
                imageCount: p._count.generations,
                createdAt: p.createdAt.toISOString(),
                updatedAt: p.updatedAt.toISOString(),
            })),
        });
    } catch (error) {
        console.error('Failed to fetch projects:', error);
        return NextResponse.json({ error: 'Failed to fetch projects' }, { status: 500 });
    }
}

// POST /api/design-agent/projects - Create a new project
export async function POST(request: Request) {
    const { userId } = await auth();
    
    if (!userId) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const body = await request.json();
        const { name, description, color } = body;

        if (!name?.trim()) {
            return NextResponse.json({ error: 'Project name is required' }, { status: 400 });
        }

        // Check for duplicate name
        const existing = await prisma.project.findFirst({
            where: {
                userId,
                name: { equals: name.trim(), mode: 'insensitive' },
            },
        });

        if (existing) {
            return NextResponse.json({ error: 'A project with this name already exists' }, { status: 400 });
        }

        const project = await prisma.project.create({
            data: {
                userId,
                name: name.trim(),
                description: description?.trim(),
                color: color || '#8B5CF6',
            },
        });

        return NextResponse.json({
            success: true,
            project: {
                id: project.id,
                name: project.name,
                description: project.description,
                color: project.color,
                imageCount: 0,
                createdAt: project.createdAt.toISOString(),
            },
        });
    } catch (error) {
        console.error('Failed to create project:', error);
        return NextResponse.json({ error: 'Failed to create project' }, { status: 500 });
    }
}

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';
import { logPlatformEvent } from '@/lib/audit';

/**
 * GET /api/projects - Get all projects with generation counts
 */
export async function GET(req: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const projects = await prisma.project.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
      include: {
        _count: {
          select: { generations: true },
        },
        generations: {
          take: 4, // For thumbnail grid
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            imageUrl: true,
          },
        },
      },
    });

    // Transform to include thumbnails
    const projectsWithThumbnails = projects.map(project => ({
      id: project.id,
      name: project.name,
      description: project.description,
      coverImage: project.coverImage,
      color: project.color,
      createdAt: project.createdAt,
      updatedAt: project.updatedAt,
      generationCount: project._count.generations,
      thumbnails: project.generations.map(g => g.imageUrl),
    }));

    // Also get count of uncategorized generations
    const uncategorizedCount = await prisma.generation.count({
      where: {
        userId,
        projectId: null,
      },
    });

    return NextResponse.json({
      projects: projectsWithThumbnails,
      uncategorizedCount,
    });
  } catch (error) {
    console.error('Get projects error:', error);
    return NextResponse.json({ error: 'Failed to get projects' }, { status: 500 });
  }
}

/**
 * POST /api/projects - Create a new project
 * 
 * Body:
 * - name: string (required)
 * - description?: string
 * - color?: string (hex color)
 */
export async function POST(req: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { name, description, color } = await req.json();

    if (!name || typeof name !== 'string' || name.trim().length === 0) {
      return NextResponse.json({ error: 'Project name is required' }, { status: 400 });
    }

    const project = await prisma.project.create({
      data: {
        userId,
        name: name.trim(),
        description: description?.trim() || null,
        color: color || null,
      },
    });

    logPlatformEvent({
      action: 'project.created',
      entityType: 'project',
      entityId: project.id,
      userId,
      newValue: { name: project.name },
    }).catch(() => {});

    return NextResponse.json({ project });
  } catch (error) {
    console.error('Create project error:', error);
    return NextResponse.json({ error: 'Failed to create project' }, { status: 500 });
  }
}

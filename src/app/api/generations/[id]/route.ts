import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth/request-auth'; // Clerk session or FlyPic OAuth bearer (scoped)
import { prisma } from '@/lib/db';
import { logPlatformEvent } from '@/lib/audit';

interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * GET /api/generations/[id] - Get a single public generation (no auth required)
 */
export async function GET(req: NextRequest, { params }: RouteParams) {
  try {
    const { id } = await params;

    const generation = await prisma.generation.findUnique({
      where: { id },
      include: {
        user: { select: { email: true, displayName: true, avatarUrl: true } },
        tags: { select: { tag: true } },
      },
    });

    if (!generation) {
      return NextResponse.json({ error: 'Generation not found' }, { status: 404 });
    }

    if (!generation.isPublic) {
      return NextResponse.json({ error: 'This generation is private' }, { status: 403 });
    }

    return NextResponse.json({
      id: generation.id,
      prompt: generation.prompt,
      imageUrl: generation.imageUrl,
      type: generation.type,
      model: generation.model,
      aspectRatio: generation.aspectRatio,
      createdAt: generation.createdAt,
      likeCount: generation.likeCount,
      user: {
        displayName: generation.user.displayName || generation.user.email?.split('@')[0] || 'Creator',
        avatarUrl: generation.user.avatarUrl,
      },
      tags: generation.tags.map(t => t.tag),
    });
  } catch (error) {
    console.error('Get generation error:', error);
    return NextResponse.json({ error: 'Failed to fetch generation' }, { status: 500 });
  }
}

/**
 * PATCH /api/generations/[id] - Update a generation
 * 
 * Body:
 * - projectId: string | null - assign to project or remove from project
 * - isPublic: boolean - change visibility
 */
export async function PATCH(req: NextRequest, { params }: RouteParams) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    const body = await req.json();

    // Verify ownership
    const existing = await prisma.generation.findFirst({
      where: { id, userId },
    });

    if (!existing) {
      return NextResponse.json({ error: 'Generation not found' }, { status: 404 });
    }

    // Build update data
    const updateData: Record<string, any> = {};

    // Handle projectId assignment
    if (body.projectId !== undefined) {
      if (body.projectId === null) {
        updateData.projectId = null;
      } else {
        // Verify project ownership
        const project = await prisma.project.findFirst({
          where: { id: body.projectId, userId },
        });

        if (!project) {
          return NextResponse.json({ error: 'Project not found' }, { status: 404 });
        }

        updateData.projectId = body.projectId;

        // Update project's updatedAt timestamp
        await prisma.project.update({
          where: { id: body.projectId },
          data: { updatedAt: new Date() },
        });
      }
    }

    // Handle visibility
    if (body.isPublic !== undefined) {
      updateData.isPublic = !!body.isPublic;
    }

    const generation = await prisma.generation.update({
      where: { id },
      data: updateData,
      include: {
        project: {
          select: {
            id: true,
            name: true,
          },
        },
      },
    });

    logPlatformEvent({
      action: 'generation.updated',
      entityType: 'generation',
      entityId: id,
      userId,
      newValue: updateData,
    }).catch(() => {});

    return NextResponse.json({ generation });
  } catch (error) {
    console.error('Update generation error:', error);
    return NextResponse.json({ error: 'Failed to update generation' }, { status: 500 });
  }
}

/**
 * DELETE /api/generations/[id] - Delete a generation
 */
export async function DELETE(req: NextRequest, { params }: RouteParams) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;

    // Verify ownership
    const existing = await prisma.generation.findFirst({
      where: { id, userId },
    });

    if (!existing) {
      return NextResponse.json({ error: 'Generation not found' }, { status: 404 });
    }

    // Delete related records first
    await prisma.like.deleteMany({ where: { generationId: id } });
    await prisma.generationTag.deleteMany({ where: { generationId: id } });

    // Delete the generation
    await prisma.generation.delete({
      where: { id },
    });

    logPlatformEvent({
      action: 'generation.deleted',
      entityType: 'generation',
      entityId: id,
      userId,
    }).catch(() => {});

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Delete generation error:', error);
    return NextResponse.json({ error: 'Failed to delete generation' }, { status: 500 });
  }
}

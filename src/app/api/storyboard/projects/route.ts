/**
 * Storyboard Projects API
 * Full CRUD for storyboard projects with database persistence
 */

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';
import { StoryboardProject, StoryboardScene, CharacterRef } from '@/types/storyboard';

// ==================== GET - List all projects ====================
export async function GET() {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const projects = await prisma.storyboardProject.findMany({
      where: { userId },
      include: {
        scenes: {
          orderBy: { index: 'asc' },
        },
        characters: true,
      },
      orderBy: { updatedAt: 'desc' },
    });

    // Transform to client format
    const transformed: StoryboardProject[] = projects.map((p) => ({
      id: p.id,
      name: p.name,
      prompt: p.prompt,
      targetDuration: p.targetDuration,
      platform: p.platform as StoryboardProject['platform'],
      aspectRatio: p.aspectRatio,
      imageStyle: p.imageStyle,
      imageBackend: p.imageBackend,
      language: p.language,
      ttsProvider: p.ttsProvider as StoryboardProject['ttsProvider'],
      ttsVoice: p.ttsVoice || '',
      ttsModel: p.ttsModel || undefined,
      script: p.script || undefined,
      status: p.status as StoryboardProject['status'],
      progress: p.progress,
      error: p.error || undefined,
      totalCreditsUsed: p.creditsUsed,
      createdAt: p.createdAt.getTime(),
      updatedAt: p.updatedAt.getTime(),
      completedAt: p.completedAt?.getTime(),
      scenes: p.scenes.map((s) => ({
        id: s.id,
        projectId: s.projectId,
        index: s.index,
        title: s.title,
        description: s.description,
        dialogue: s.dialogue || undefined,
        voiceover: s.voiceover || undefined,
        durationSeconds: s.durationSeconds,
        imagePrompt: s.imagePrompt,
        imageUrl: s.imageUrl || undefined,
        thumbnailUrl: s.thumbnailUrl || undefined,
        audioUrl: s.audioUrl || undefined,
        imageStatus: s.imageStatus as StoryboardScene['imageStatus'],
        imageError: s.imageError || undefined,
        effectPreset: s.effectPreset as StoryboardScene['effectPreset'],
        overlayPreset: s.overlayPreset as StoryboardScene['overlayPreset'],
      })),
      characters: p.characters.map((c) => ({
        id: c.id,
        name: c.name,
        description: c.description,
        referenceImageUrl: c.referenceImageUrl || undefined,
        color: c.color || undefined,
      })),
    }));

    return NextResponse.json({ projects: transformed });
  } catch (error) {
    console.error('[Storyboard API] GET error:', error);
    return NextResponse.json({ error: 'Failed to fetch projects' }, { status: 500 });
  }
}

// ==================== POST - Create new project ====================
export async function POST(request: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { project, characters = [] } = body as { 
      project: Partial<StoryboardProject>; 
      characters?: CharacterRef[];
    };

    const created = await prisma.storyboardProject.create({
      data: {
        userId,
        name: project.name || 'Untitled Project',
        prompt: project.prompt || '',
        platform: project.platform || 'youtube',
        targetDuration: project.targetDuration || 60,
        aspectRatio: project.aspectRatio || '16:9',
        imageStyle: project.imageStyle || 'cinematic',
        imageBackend: project.imageBackend || 'google/gemini-3-pro-image-preview',
        language: project.language || 'en',
        ttsProvider: project.ttsProvider || 'elevenlabs',
        ttsVoice: project.ttsVoice || null,
        ttsModel: project.ttsModel || null,
        script: project.script || null,
        status: 'draft',
        progress: 0,
        characters: {
          create: characters.map((c) => ({
            name: c.name,
            description: c.description,
            referenceImageUrl: c.referenceImageUrl,
            color: c.color,
          })),
        },
      },
      include: {
        scenes: true,
        characters: true,
      },
    });

    // Transform to client format
    const transformed: StoryboardProject = {
      id: created.id,
      name: created.name,
      prompt: created.prompt,
      targetDuration: created.targetDuration,
      platform: created.platform as StoryboardProject['platform'],
      aspectRatio: created.aspectRatio,
      imageStyle: created.imageStyle,
      imageBackend: created.imageBackend,
      language: created.language,
      ttsProvider: created.ttsProvider as StoryboardProject['ttsProvider'],
      ttsVoice: created.ttsVoice || '',
      ttsModel: created.ttsModel || undefined,
      script: created.script || undefined,
      status: created.status as StoryboardProject['status'],
      progress: created.progress,
      createdAt: created.createdAt.getTime(),
      updatedAt: created.updatedAt.getTime(),
      scenes: [],
      characters: created.characters.map((c) => ({
        id: c.id,
        name: c.name,
        description: c.description,
        referenceImageUrl: c.referenceImageUrl || undefined,
        color: c.color || undefined,
      })),
    };

    return NextResponse.json({ project: transformed });
  } catch (error) {
    console.error('[Storyboard API] POST error:', error);
    return NextResponse.json({ error: 'Failed to create project' }, { status: 500 });
  }
}

// ==================== PUT - Update project ====================
export async function PUT(request: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { id, scenes, characters, ...updates } = body as StoryboardProject & { id: string };

    // Verify ownership
    const existing = await prisma.storyboardProject.findFirst({
      where: { id, userId },
    });

    if (!existing) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }

    // Update project
    const updated = await prisma.storyboardProject.update({
      where: { id },
      data: {
        name: updates.name,
        prompt: updates.prompt,
        platform: updates.platform,
        targetDuration: updates.targetDuration,
        aspectRatio: updates.aspectRatio,
        imageStyle: updates.imageStyle,
        imageBackend: updates.imageBackend,
        language: updates.language,
        ttsProvider: updates.ttsProvider,
        ttsVoice: updates.ttsVoice || null,
        ttsModel: updates.ttsModel || null,
        script: updates.script || null,
        status: updates.status,
        progress: updates.progress,
        error: updates.error || null,
        creditsUsed: updates.totalCreditsUsed || 0,
        completedAt: updates.status === 'complete' ? new Date() : null,
      },
      include: {
        scenes: { orderBy: { index: 'asc' } },
        characters: true,
      },
    });

    // Sync scenes if provided
    if (scenes && Array.isArray(scenes)) {
      // Delete removed scenes
      const sceneIds = scenes.map((s) => s.id).filter(Boolean);
      await prisma.storyboardScene.deleteMany({
        where: {
          projectId: id,
          id: { notIn: sceneIds },
        },
      });

      // Upsert scenes
      for (const scene of scenes) {
        await prisma.storyboardScene.upsert({
          where: { id: scene.id || 'new' },
          create: {
            projectId: id,
            index: scene.index,
            title: scene.title,
            description: scene.description || '',
            dialogue: scene.dialogue || null,
            voiceover: scene.voiceover || null,
            durationSeconds: scene.durationSeconds,
            imagePrompt: scene.imagePrompt || '',
            imageUrl: scene.imageUrl || null,
            thumbnailUrl: scene.thumbnailUrl || null,
            audioUrl: scene.audioUrl || null,
            imageStatus: scene.imageStatus || 'pending',
            imageError: scene.imageError || null,
            effectPreset: scene.effectPreset || null,
            overlayPreset: scene.overlayPreset || null,
          },
          update: {
            index: scene.index,
            title: scene.title,
            description: scene.description || '',
            dialogue: scene.dialogue || null,
            voiceover: scene.voiceover || null,
            durationSeconds: scene.durationSeconds,
            imagePrompt: scene.imagePrompt || '',
            imageUrl: scene.imageUrl || null,
            thumbnailUrl: scene.thumbnailUrl || null,
            audioUrl: scene.audioUrl || null,
            imageStatus: scene.imageStatus || 'pending',
            imageError: scene.imageError || null,
            effectPreset: scene.effectPreset || null,
            overlayPreset: scene.overlayPreset || null,
          },
        });
      }
    }

    return NextResponse.json({ success: true, projectId: id });
  } catch (error) {
    console.error('[Storyboard API] PUT error:', error);
    return NextResponse.json({ error: 'Failed to update project' }, { status: 500 });
  }
}

// ==================== DELETE - Delete project ====================
export async function DELETE(request: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ error: 'Project ID required' }, { status: 400 });
    }

    // Verify ownership
    const existing = await prisma.storyboardProject.findFirst({
      where: { id, userId },
    });

    if (!existing) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }

    // Delete project (cascades to scenes and characters)
    await prisma.storyboardProject.delete({
      where: { id },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('[Storyboard API] DELETE error:', error);
    return NextResponse.json({ error: 'Failed to delete project' }, { status: 500 });
  }
}

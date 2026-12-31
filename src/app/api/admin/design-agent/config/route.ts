import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';
import { invalidateConfigCache } from '@/lib/design-agent/admin-utils';

/**
 * Get Design Agent configuration
 */
export async function GET() {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Check if user is admin
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });

    if (user?.role !== 'admin') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    // Get or create default config
    let config = await prisma.designAgentConfig.findUnique({
      where: { id: 'global' },
    });

    if (!config) {
      config = await prisma.designAgentConfig.create({
        data: {
          id: 'global',
          enabled: true,
          defaultModel: 'gemini-2.0-flash',
          defaultImageModel: 'flux-dev',
          maxTokens: 4096,
          rateLimit: 50,
          defaultPersonality: 'friendly-helper',
          enabledFeatures: {
            imageGen: true,
            imageEdit: true,
            brandIntegration: true,
          },
          enabledModels: ['flux-dev', 'flux-schnell', 'gemini-2.0-flash'],
        },
      });
    }

    return NextResponse.json(config);
  } catch (error) {
    console.error('Failed to get Design Agent config:', error);
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}

/**
 * Update Design Agent configuration
 */
export async function POST(req: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Check if user is admin
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });

    if (user?.role !== 'admin') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await req.json();

    const config = await prisma.designAgentConfig.upsert({
      where: { id: 'global' },
      create: {
        id: 'global',
        enabled: body.enabled ?? true,
        defaultModel: body.defaultModel ?? 'gemini-2.0-flash',
        defaultImageModel: body.defaultImageModel ?? 'flux-dev',
        maxTokens: body.maxTokens ?? 4096,
        rateLimit: body.rateLimit ?? 50,
        defaultPersonality: body.defaultPersonality ?? 'friendly-helper',
        systemPromptOverride: body.systemPromptOverride ?? null,
        enabledFeatures: body.enabledFeatures ?? {
          imageGen: true,
          imageEdit: true,
          brandIntegration: true,
        },
        enabledModels: body.enabledModels ?? ['flux-dev', 'flux-schnell', 'gemini-2.0-flash'],
      },
      update: {
        enabled: body.enabled,
        defaultModel: body.defaultModel,
        defaultImageModel: body.defaultImageModel,
        maxTokens: body.maxTokens,
        rateLimit: body.rateLimit,
        defaultPersonality: body.defaultPersonality,
        systemPromptOverride: body.systemPromptOverride,
        enabledFeatures: body.enabledFeatures,
        enabledModels: body.enabledModels,
      },
    });

    // Invalidate the config cache so changes take effect immediately
    invalidateConfigCache();

    return NextResponse.json(config);
  } catch (error) {
    console.error('Failed to update Design Agent config:', error);
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}

import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';
import { redirect } from 'next/navigation';
import DesignAgentAdminClient from './DesignAgentAdminClient';

export default async function DesignAgentAdminPage() {
  const { userId } = await auth();
  
  if (!userId) {
    redirect('/sign-in');
  }

  // Check admin status
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true, email: true },
  });

  if (user?.role !== 'admin') {
    redirect('/app');
  }

  // Load initial data
  const [config, recentInteractions, usersCount, textModels, imageModels] = await Promise.all([
    prisma.designAgentConfig.findUnique({
      where: { id: 'global' },
    }),
    prisma.designInteraction.findMany({
      take: 10,
      orderBy: { createdAt: 'desc' },
      include: {
        user: {
          select: {
            email: true,
            telegramConnection: {
              select: { username: true, firstName: true },
            },
          },
        },
      },
    }),
    prisma.telegramConnection.count({
      where: { isActive: true },
    }),
    prisma.aiModel.findMany({
      where: { type: 'text', isActive: true },
      select: { modelId: true, name: true },
    }),
    prisma.aiModel.findMany({
      where: { type: 'image', isActive: true },
      select: { modelId: true, name: true },
    }),
  ]);

  // Get today's stats
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const [interactionsToday, imagesGenerated] = await Promise.all([
    prisma.designInteraction.count({
      where: { createdAt: { gte: today } },
    }),
    prisma.designInteraction.count({
      where: {
        createdAt: { gte: today },
        toolsUsed: { has: 'generate_image' },
      },
    }),
  ]);

  const defaultConfig = {
    id: 'global',
    enabled: true,
    defaultModel: 'gemini-2.0-flash',
    defaultImageModel: 'flux-dev',
    maxTokens: 4096,
    rateLimit: 50,
    defaultPersonality: 'friendly-helper',
    systemPromptOverride: null as string | null,
    enabledFeatures: { imageGen: true, imageEdit: true, brandIntegration: true },
    enabledModels: ['flux-dev', 'flux-schnell', 'gemini-2.0-flash'],
    updatedAt: new Date(),
  };

  const initialConfig = config ? {
    ...config,
    enabledFeatures: (config.enabledFeatures as { imageGen: boolean; imageEdit: boolean; brandIntegration: boolean }) 
      || defaultConfig.enabledFeatures,
  } : defaultConfig;

  return (
    <DesignAgentAdminClient
      initialConfig={initialConfig}
      recentInteractions={recentInteractions}
      totalUsers={usersCount}
      interactionsToday={interactionsToday}
      imagesGeneratedToday={imagesGenerated}
      textModels={textModels}
      imageModels={imageModels}
      userEmail={user?.email || ''}
    />
  );
}

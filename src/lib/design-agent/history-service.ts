/**
 * Design Agent Chat History Service
 * 
 * Reliable conversation storage and retrieval for the Design Agent.
 * Handles both individual messages and full conversation threads.
 */

import { prisma } from '@/lib/db';

// ==================== Types ====================

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  imageUrl?: string | null;
  images?: string[];
  toolsUsed?: string[];
  creditsUsed?: number;
  tokensIn?: number;
  tokensOut?: number;
  timestamp: Date;
}

export interface Conversation {
  id: string;
  chatId: string;
  userId: string;
  messages: ChatMessage[];
  totalImages: number;
  totalCredits: number;
  startedAt: Date;
  lastMessageAt: Date;
}

export interface HistoryQueryOptions {
  page?: number;
  limit?: number;
  search?: string;
  dateFilter?: 'all' | 'today' | 'week' | 'month';
  includeImages?: boolean;
}

export interface HistoryResult {
  interactions: Array<{
    id: string;
    type: 'user' | 'agent';
    content: string;
    timestamp: string;
    images: Array<{ id: string; url: string; prompt: string }>;
    toolsUsed: string[];
  }>;
  hasMore: boolean;
  totalCount: number;
}

export interface DashboardStats {
  totalGenerations: number;
  imagesGenerated: number;
  creditsUsed: number;
  activeDays: number;
}

// ==================== Save Operations ====================

/**
 * Save a complete interaction (user message + agent response)
 * This is the PRIMARY method for saving chat history
 */
export async function saveInteraction(params: {
  userId: string;
  chatId: string;
  sessionId?: string;
  userMessage: string;
  agentResponse: string;
  generatedImages?: string[];
  toolsUsed?: string[];
  tokensIn?: number;
  tokensOut?: number;
  creditsUsed?: number;
  userImageUrl?: string;
}): Promise<{ interactionId: string }> {
  const {
    userId,
    chatId,
    sessionId,
    userMessage,
    agentResponse,
    generatedImages = [],
    toolsUsed = [],
    tokensIn = 0,
    tokensOut = 0,
    creditsUsed = 0,
    userImageUrl,
  } = params;

  try {
    // Save to DesignInteraction (primary history table)
    const interaction = await prisma.designInteraction.create({
      data: {
        userId,
        chatId,
        sessionId,
        userMessage,
        agentResponse,
        generatedImages,
        toolsUsed,
        tokensIn,
        tokensOut,
        creditsUsed,
        metadata: userImageUrl ? { userImageUrl } : undefined,
      },
    });

    // Also save individual messages for fine-grained history
    await prisma.conversationMessage.createMany({
      data: [
        {
          userId,
          role: 'user',
          content: userMessage,
          imageUrl: userImageUrl || null,
        },
        {
          userId,
          role: 'assistant',
          content: agentResponse,
          imageUrl: generatedImages[0] || null,
          metadata: {
            allImages: generatedImages,
            toolsUsed,
            creditsUsed,
            interactionId: interaction.id,
          },
        },
      ],
    });

    // Update usage log
    await prisma.designAgentUsageLog.create({
      data: {
        userId,
        chatId,
        action: generatedImages.length > 0 ? 'image_gen' : 'message',
        tokensIn,
        tokensOut,
        creditsUsed,
        metadata: {
          interactionId: interaction.id,
          toolsUsed,
          imageCount: generatedImages.length,
        },
      },
    });

    console.log(`[HistoryService] Saved interaction ${interaction.id} for user ${userId}`);
    return { interactionId: interaction.id };
  } catch (error) {
    console.error('[HistoryService] Failed to save interaction:', error);
    throw error;
  }
}

/**
 * Save just a user message (before agent responds)
 * Use for streaming responses where you save user message first
 */
export async function saveUserMessage(params: {
  userId: string;
  chatId: string;
  content: string;
  imageUrl?: string;
}): Promise<{ messageId: string }> {
  const message = await prisma.conversationMessage.create({
    data: {
      userId: params.userId,
      role: 'user',
      content: params.content,
      imageUrl: params.imageUrl || null,
    },
  });

  return { messageId: message.id };
}

/**
 * Save agent response (after processing)
 */
export async function saveAgentResponse(params: {
  userId: string;
  chatId: string;
  content: string;
  images?: string[];
  toolsUsed?: string[];
  creditsUsed?: number;
  relatedUserMessageId?: string;
}): Promise<{ messageId: string }> {
  const message = await prisma.conversationMessage.create({
    data: {
      userId: params.userId,
      role: 'assistant',
      content: params.content,
      imageUrl: params.images?.[0] || null,
      metadata: {
        allImages: params.images || [],
        toolsUsed: params.toolsUsed || [],
        creditsUsed: params.creditsUsed || 0,
        relatedUserMessageId: params.relatedUserMessageId,
      },
    },
  });

  return { messageId: message.id };
}

// ==================== Query Operations ====================

/**
 * Get paginated chat history for a user
 */
export async function getHistory(
  userId: string,
  options: HistoryQueryOptions = {}
): Promise<HistoryResult> {
  const {
    page = 0,
    limit = 20,
    search = '',
    dateFilter = 'all',
    includeImages = true,
  } = options;

  // Build date filter
  let dateWhere = {};
  const now = new Date();
  
  switch (dateFilter) {
    case 'today':
      const todayStart = new Date(now.setHours(0, 0, 0, 0));
      dateWhere = { createdAt: { gte: todayStart } };
      break;
    case 'week':
      const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      dateWhere = { createdAt: { gte: weekAgo } };
      break;
    case 'month':
      const monthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      dateWhere = { createdAt: { gte: monthAgo } };
      break;
  }

  // Build search filter
  const searchWhere = search
    ? {
        OR: [
          { userMessage: { contains: search, mode: 'insensitive' as const } },
          { agentResponse: { contains: search, mode: 'insensitive' as const } },
        ],
      }
    : {};

  // Get total count
  const totalCount = await prisma.designInteraction.count({
    where: {
      userId,
      ...dateWhere,
      ...searchWhere,
    },
  });

  // Get interactions
  const interactions = await prisma.designInteraction.findMany({
    where: {
      userId,
      ...dateWhere,
      ...searchWhere,
    },
    orderBy: { createdAt: 'desc' },
    skip: page * limit,
    take: limit,
  });

  // Transform to response format
  const transformed: HistoryResult['interactions'] = [];

  for (const interaction of interactions) {
    // Add user message
    transformed.push({
      id: `${interaction.id}-user`,
      type: 'user',
      content: interaction.userMessage,
      timestamp: interaction.createdAt.toISOString(),
      images: [],
      toolsUsed: [],
    });

    // Add agent response
    if (interaction.agentResponse) {
      transformed.push({
        id: `${interaction.id}-agent`,
        type: 'agent',
        content: interaction.agentResponse,
        timestamp: interaction.createdAt.toISOString(),
        images: includeImages
          ? interaction.generatedImages.map((url, i) => ({
              id: `${interaction.id}-img-${i}`,
              url,
              prompt: interaction.userMessage,
            }))
          : [],
        toolsUsed: interaction.toolsUsed,
      });
    }
  }

  return {
    interactions: transformed,
    hasMore: (page + 1) * limit < totalCount,
    totalCount,
  };
}

/**
 * Get recent interactions for dashboard
 */
export async function getRecentInteractions(
  userId: string,
  limit: number = 5
): Promise<Array<{
  id: string;
  prompt: string;
  thumbnail: string | null;
  timestamp: string;
  imagesCount: number;
}>> {
  const interactions = await prisma.designInteraction.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    take: limit,
    select: {
      id: true,
      userMessage: true,
      generatedImages: true,
      createdAt: true,
    },
  });

  return interactions.map((i) => ({
    id: i.id,
    prompt: i.userMessage.slice(0, 100) + (i.userMessage.length > 100 ? '...' : ''),
    thumbnail: i.generatedImages[0] || null,
    timestamp: i.createdAt.toISOString(),
    imagesCount: i.generatedImages.length,
  }));
}

/**
 * Get dashboard stats for a user
 */
export async function getDashboardStats(userId: string): Promise<DashboardStats> {
  // Get total interactions (conversations)
  const totalGenerations = await prisma.designInteraction.count({
    where: { userId },
  });

  // Get total images generated
  const imagesResult = await prisma.designInteraction.findMany({
    where: { userId },
    select: { generatedImages: true },
  });
  const imagesGenerated = imagesResult.reduce(
    (sum, i) => sum + i.generatedImages.length,
    0
  );

  // Get total credits used
  const creditsResult = await prisma.designInteraction.aggregate({
    where: { userId },
    _sum: { creditsUsed: true },
  });
  const creditsUsed = creditsResult._sum.creditsUsed || 0;

  // Get active days (distinct dates with interactions)
  const activeDaysResult = await prisma.$queryRaw<[{ count: bigint }]>`
    SELECT COUNT(DISTINCT DATE("createdAt")) as count
    FROM "DesignInteraction"
    WHERE "userId" = ${userId}
  `;
  const activeDays = Number(activeDaysResult[0]?.count || 0);

  return {
    totalGenerations,
    imagesGenerated,
    creditsUsed,
    activeDays,
  };
}

/**
 * Get all generated images for a user
 */
export async function getGeneratedImages(
  userId: string,
  limit: number = 50
): Promise<Array<{
  id: string;
  url: string;
  prompt: string;
  timestamp: string;
}>> {
  const interactions = await prisma.designInteraction.findMany({
    where: {
      userId,
      generatedImages: { isEmpty: false },
    },
    orderBy: { createdAt: 'desc' },
    take: limit,
    select: {
      id: true,
      userMessage: true,
      generatedImages: true,
      createdAt: true,
    },
  });

  const images: Array<{
    id: string;
    url: string;
    prompt: string;
    timestamp: string;
  }> = [];

  for (const interaction of interactions) {
    for (let i = 0; i < interaction.generatedImages.length; i++) {
      images.push({
        id: `${interaction.id}-${i}`,
        url: interaction.generatedImages[i],
        prompt: interaction.userMessage,
        timestamp: interaction.createdAt.toISOString(),
      });
    }
  }

  return images.slice(0, limit);
}

/**
 * Get conversation by chatId
 */
export async function getConversation(
  userId: string,
  chatId: string
): Promise<Conversation | null> {
  const interactions = await prisma.designInteraction.findMany({
    where: { userId, chatId },
    orderBy: { createdAt: 'asc' },
  });

  if (interactions.length === 0) return null;

  const messages: ChatMessage[] = [];
  let totalImages = 0;
  let totalCredits = 0;

  for (const i of interactions) {
    // User message
    messages.push({
      id: `${i.id}-user`,
      role: 'user',
      content: i.userMessage,
      timestamp: i.createdAt,
    });

    // Agent response
    if (i.agentResponse) {
      messages.push({
        id: `${i.id}-agent`,
        role: 'assistant',
        content: i.agentResponse,
        images: i.generatedImages,
        toolsUsed: i.toolsUsed,
        creditsUsed: i.creditsUsed || 0,
        tokensIn: i.tokensIn || 0,
        tokensOut: i.tokensOut || 0,
        timestamp: i.createdAt,
      });
    }

    totalImages += i.generatedImages.length;
    totalCredits += i.creditsUsed || 0;
  }

  return {
    id: chatId,
    chatId,
    userId,
    messages,
    totalImages,
    totalCredits,
    startedAt: interactions[0].createdAt,
    lastMessageAt: interactions[interactions.length - 1].createdAt,
  };
}

/**
 * Delete a conversation
 */
export async function deleteConversation(
  userId: string,
  chatId: string
): Promise<{ deleted: number }> {
  const result = await prisma.designInteraction.deleteMany({
    where: { userId, chatId },
  });

  return { deleted: result.count };
}

/**
 * Search across all conversations
 */
export async function searchHistory(
  userId: string,
  query: string,
  limit: number = 20
): Promise<Array<{
  id: string;
  chatId: string;
  userMessage: string;
  agentResponse: string;
  images: string[];
  timestamp: string;
  matchType: 'user' | 'agent' | 'both';
}>> {
  const interactions = await prisma.designInteraction.findMany({
    where: {
      userId,
      OR: [
        { userMessage: { contains: query, mode: 'insensitive' } },
        { agentResponse: { contains: query, mode: 'insensitive' } },
      ],
    },
    orderBy: { createdAt: 'desc' },
    take: limit,
  });

  return interactions.map((i) => {
    const userMatch = i.userMessage.toLowerCase().includes(query.toLowerCase());
    const agentMatch = i.agentResponse?.toLowerCase().includes(query.toLowerCase());

    return {
      id: i.id,
      chatId: i.chatId,
      userMessage: i.userMessage,
      agentResponse: i.agentResponse || '',
      images: i.generatedImages,
      timestamp: i.createdAt.toISOString(),
      matchType: userMatch && agentMatch ? 'both' : userMatch ? 'user' : 'agent',
    };
  });
}

// ==================== Cleanup ====================

/**
 * Delete old interactions (for data retention)
 */
export async function cleanupOldHistory(
  userId: string,
  olderThanDays: number = 90
): Promise<{ deleted: number }> {
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - olderThanDays);

  const result = await prisma.designInteraction.deleteMany({
    where: {
      userId,
      createdAt: { lt: cutoffDate },
    },
  });

  return { deleted: result.count };
}

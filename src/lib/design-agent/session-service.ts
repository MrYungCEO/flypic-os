/**
 * Design Agent Session Service
 * 
 * Manages persistent chat sessions for the Design Agent.
 * Sessions sync across devices via database.
 */

import { prisma } from '@/lib/db';

// ==================== Types ====================

export interface SessionMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  images?: string[];
  toolsUsed?: string[];
  creditsUsed?: number;
  timestamp: Date;
}

export interface ChatSessionData {
  id: string;
  title: string | null;
  status: string;
  messageCount: number;
  imageCount: number;
  creditsUsed: number;
  lastMessage: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface SessionWithMessages extends ChatSessionData {
  messages: SessionMessage[];
}

// ==================== Session Management ====================

/**
 * Create a new chat session
 */
export async function createSession(userId: string, title?: string): Promise<ChatSessionData> {
  const session = await prisma.chatSession.create({
    data: {
      userId,
      title: title || null,
    },
  });

  return session;
}

/**
 * Get user's sessions (most recent first)
 */
export async function getUserSessions(
  userId: string,
  options: { limit?: number; includeArchived?: boolean } = {}
): Promise<ChatSessionData[]> {
  const { limit = 20, includeArchived = false } = options;

  const sessions = await prisma.chatSession.findMany({
    where: {
      userId,
      ...(includeArchived ? {} : { status: 'active' }),
    },
    orderBy: { updatedAt: 'desc' },
    take: limit,
  });

  return sessions;
}

/**
 * Get a session with all its messages
 */
export async function getSessionWithMessages(
  userId: string,
  sessionId: string
): Promise<SessionWithMessages | null> {
  const session = await prisma.chatSession.findFirst({
    where: { id: sessionId, userId },
  });

  if (!session) return null;

  // Get all interactions for this session
  const interactions = await prisma.designInteraction.findMany({
    where: { sessionId },
    orderBy: { createdAt: 'asc' },
  });

  // Transform to messages
  const messages: SessionMessage[] = [];

  for (const interaction of interactions) {
    // User message
    messages.push({
      id: `${interaction.id}-user`,
      role: 'user',
      content: interaction.userMessage,
      timestamp: interaction.createdAt,
    });

    // Agent response
    if (interaction.agentResponse) {
      messages.push({
        id: `${interaction.id}-assistant`,
        role: 'assistant',
        content: interaction.agentResponse,
        images: interaction.generatedImages,
        toolsUsed: interaction.toolsUsed,
        creditsUsed: interaction.creditsUsed || 0,
        timestamp: interaction.createdAt,
      });
    }
  }

  return {
    ...session,
    messages,
  };
}

/**
 * Get or create the user's most recent active session
 */
export async function getOrCreateActiveSession(userId: string): Promise<ChatSessionData> {
  // Try to find an active session updated in the last 24 hours
  const recentSession = await prisma.chatSession.findFirst({
    where: {
      userId,
      status: 'active',
      updatedAt: {
        gte: new Date(Date.now() - 24 * 60 * 60 * 1000), // 24 hours
      },
    },
    orderBy: { updatedAt: 'desc' },
  });

  if (recentSession) {
    return recentSession;
  }

  // Create a new session
  return createSession(userId);
}

/**
 * Update session metadata after new message
 */
export async function updateSessionStats(
  sessionId: string,
  params: {
    lastMessage?: string;
    imagesAdded?: number;
    creditsUsed?: number;
    title?: string;
  }
): Promise<void> {
  const { lastMessage, imagesAdded = 0, creditsUsed = 0, title } = params;

  await prisma.chatSession.update({
    where: { id: sessionId },
    data: {
      ...(lastMessage ? { lastMessage: lastMessage.slice(0, 200) } : {}),
      ...(title ? { title } : {}),
      messageCount: { increment: 1 },
      imageCount: { increment: imagesAdded },
      creditsUsed: { increment: creditsUsed },
      updatedAt: new Date(),
    },
  });
}

/**
 * Archive a session
 */
export async function archiveSession(userId: string, sessionId: string): Promise<boolean> {
  const result = await prisma.chatSession.updateMany({
    where: { id: sessionId, userId },
    data: { status: 'archived' },
  });

  return result.count > 0;
}

/**
 * Delete a session and all its interactions
 */
export async function deleteSession(userId: string, sessionId: string): Promise<boolean> {
  // First delete all interactions in this session
  await prisma.designInteraction.deleteMany({
    where: { sessionId, userId },
  });

  // Then delete the session
  const result = await prisma.chatSession.deleteMany({
    where: { id: sessionId, userId },
  });

  return result.count > 0;
}

/**
 * Rename a session
 */
export async function renameSession(
  userId: string,
  sessionId: string,
  title: string
): Promise<boolean> {
  const result = await prisma.chatSession.updateMany({
    where: { id: sessionId, userId },
    data: { title },
  });

  return result.count > 0;
}

/**
 * Generate a title for a session based on first message
 */
export function generateSessionTitle(firstMessage: string): string {
  // Clean and truncate the message
  const cleaned = firstMessage
    .replace(/\n/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleaned.length <= 40) {
    return cleaned;
  }

  // Truncate at word boundary
  const truncated = cleaned.slice(0, 40);
  const lastSpace = truncated.lastIndexOf(' ');

  if (lastSpace > 20) {
    return truncated.slice(0, lastSpace) + '...';
  }

  return truncated + '...';
}

/**
 * Auto-generate title for session if not set
 */
export async function maybeSetSessionTitle(
  sessionId: string,
  firstMessage: string
): Promise<void> {
  const session = await prisma.chatSession.findUnique({
    where: { id: sessionId },
    select: { title: true },
  });

  if (session && !session.title) {
    const title = generateSessionTitle(firstMessage);
    await prisma.chatSession.update({
      where: { id: sessionId },
      data: { title },
    });
  }
}

// ==================== Migration Helper ====================

/**
 * Migrate existing interactions to sessions (one-time migration)
 */
export async function migrateInteractionsToSessions(userId: string): Promise<number> {
  // Find interactions without sessions
  const orphanInteractions = await prisma.designInteraction.findMany({
    where: {
      userId,
      sessionId: null,
    },
    orderBy: { createdAt: 'asc' },
  });

  if (orphanInteractions.length === 0) return 0;

  // Group by chatId (existing grouping)
  const grouped = new Map<string, typeof orphanInteractions>();
  
  for (const interaction of orphanInteractions) {
    const existing = grouped.get(interaction.chatId) || [];
    existing.push(interaction);
    grouped.set(interaction.chatId, existing);
  }

  let migratedCount = 0;

  // Create sessions for each group
  for (const [chatId, interactions] of grouped) {
    const firstInteraction = interactions[0];
    const lastInteraction = interactions[interactions.length - 1];

    // Calculate totals
    const imageCount = interactions.reduce(
      (sum, i) => sum + i.generatedImages.length,
      0
    );
    const creditsUsed = interactions.reduce(
      (sum, i) => sum + (i.creditsUsed || 0),
      0
    );

    // Create session
    const session = await prisma.chatSession.create({
      data: {
        userId,
        title: generateSessionTitle(firstInteraction.userMessage),
        messageCount: interactions.length,
        imageCount,
        creditsUsed,
        lastMessage: lastInteraction.agentResponse?.slice(0, 200) || lastInteraction.userMessage.slice(0, 200),
        createdAt: firstInteraction.createdAt,
        updatedAt: lastInteraction.createdAt,
      },
    });

    // Update interactions with session ID
    await prisma.designInteraction.updateMany({
      where: {
        id: { in: interactions.map((i) => i.id) },
      },
      data: { sessionId: session.id },
    });

    migratedCount += interactions.length;
  }

  return migratedCount;
}

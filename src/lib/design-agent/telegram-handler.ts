/**
 * Telegram Handler for Design Agent
 * Processes incoming Telegram messages and routes them to the design agent
 */

import { prisma } from '@/lib/db';
import { resolveProviderKey } from '@/lib/byok/resolve';
import { runDesignAgent, calculateAgentCost, type DesignAgentContext } from './agent';
import { 
  getDesignAgentConfig, 
  isUserBlocked, 
  checkRateLimit, 
  logDesignAgentUsage 
} from './admin-utils';
import { chargeForTextGeneration } from '@/lib/credits/credit-service';

const TELEGRAM_API = 'https://api.telegram.org/bot';

/**
 * Telegram photo object
 */
interface TelegramPhoto {
  file_id: string;
  file_unique_id: string;
  width: number;
  height: number;
}

/**
 * Telegram message object (for both message and reply_to_message)
 */
interface TelegramMessage {
  message_id: number;
  from?: {
    id: number;
    username?: string;
    first_name?: string;
    last_name?: string;
  };
  chat: {
    id: number;
    type: string;
  };
  text?: string;
  caption?: string;
  photo?: TelegramPhoto[];
  document?: {
    file_id: string;
    file_unique_id: string;
    file_name?: string;
    mime_type?: string;
  };
  // Reference to message being replied to
  reply_to_message?: TelegramMessage;
}

/**
 * Telegram Update object
 */
interface TelegramUpdate {
  update_id: number;
  message?: TelegramMessage;
}

/**
 * Process incoming Telegram message
 * Main entry point for the webhook handler
 */
export async function processDesignAgentMessage(update: TelegramUpdate): Promise<void> {
  const message = update.message;
  if (!message) return;
  
  const chatId = message.chat.id.toString();
  const startTime = Date.now();
  
  // Declare connection outside try block for error handler access
  let connectionUserId: string | null = null;
  
  try {
    // Check if Design Agent is enabled globally
    const config = await getDesignAgentConfig();
    if (!config.enabled) {
      await sendTelegramMessage(chatId,
        "🔧 The Design Agent is currently undergoing maintenance.\n\n" +
        "Please try again later. We apologize for the inconvenience!"
      );
      return;
    }

    // Find user by chat ID
    const connection = await prisma.telegramConnection.findUnique({
      where: { chatId },
      include: { user: true },
    });
    
    if (connection) {
      connectionUserId = connection.userId;
    }
    
    if (!connection) {
      await sendTelegramMessage(chatId, 
        "👋 You're not connected yet!\n\n" +
        "Please connect your Telegram account via the FlyPic dashboard first:\n" +
        "1. Go to Settings > Integrations\n" +
        "2. Click 'Connect Telegram'\n" +
        "3. Follow the instructions"
      );
      return;
    }

    // Check if user is blocked
    if (await isUserBlocked(connection.userId)) {
      await sendTelegramMessage(chatId,
        "⚠️ Your access to the Design Agent has been restricted.\n\n" +
        "Please contact support if you believe this is an error."
      );
      
      // Log the blocked attempt
      await logDesignAgentUsage({
        userId: connection.userId,
        chatId,
        action: 'blocked_attempt',
        success: false,
        errorMessage: 'User is blocked',
      });
      return;
    }

    // Check rate limit
    const rateLimit = await checkRateLimit(connection.userId);
    if (!rateLimit.allowed) {
      const resetMinutes = Math.ceil((rateLimit.resetAt.getTime() - Date.now()) / 60000);
      await sendTelegramMessage(chatId,
        `⏳ You've reached your hourly request limit.\n\n` +
        `Please try again in ${resetMinutes} minute${resetMinutes !== 1 ? 's' : ''}.\n\n` +
        `💡 *Tip:* Upgrade your plan for higher limits!`
      );
      
      await logDesignAgentUsage({
        userId: connection.userId,
        chatId,
        action: 'rate_limited',
        success: false,
        errorMessage: 'Rate limit exceeded',
        metadata: { remaining: rateLimit.remaining, resetAt: rateLimit.resetAt },
      });
      return;
    }
    
    // Load user's brand settings
    const brand = await prisma.userBrand.findUnique({
      where: { userId: connection.userId },
      include: { assets: true },
    });
    
    // Build agent context
    const context: DesignAgentContext = {
      userId: connection.userId,
      chatId,
      brand: brand ? {
        brandName: brand.brandName || undefined,
        brandColors: brand.brandColors as DesignAgentContext['brand']['brandColors'],
        brandVoice: brand.brandVoice || undefined,
        brandContext: brand.brandContext || undefined,
        logoUrl: brand.logoUrl || undefined,
      } : {},
      assets: brand?.assets?.map((a) => ({
        id: a.id,
        type: a.type,
        name: a.name,
        url: a.url,
      })) || [],
    };
    
    // Send typing indicator
    await sendTelegramAction(chatId, 'typing');
    
    // Extract user message and any attached image
    const userMessage = message.text || message.caption || '';
    let imageUrl: string | undefined;
    let imageSource: 'direct' | 'reply' | undefined;
    
    // Handle photo attachments - check direct attachment first
    if (message.photo && message.photo.length > 0) {
      // Get the largest photo (last in array)
      const photo = message.photo[message.photo.length - 1];
      imageUrl = await getTelegramFileUrl(photo.file_id);
      imageSource = 'direct';
    }
    
    // Check for document images sent directly (images sent as files)
    if (!imageUrl && message.document) {
      const doc = message.document;
      if (doc.mime_type?.startsWith('image/')) {
        imageUrl = await getTelegramFileUrl(doc.file_id);
        imageSource = 'direct';
      }
    }
    
    // If no direct photo, check if replying to a message with a photo
    if (!imageUrl && message.reply_to_message) {
      const replyMsg = message.reply_to_message;
      
      // Check for photo in replied message
      if (replyMsg.photo && replyMsg.photo.length > 0) {
        const photo = replyMsg.photo[replyMsg.photo.length - 1];
        imageUrl = await getTelegramFileUrl(photo.file_id);
        imageSource = 'reply';
        console.log(`[DesignAgent] Extracted image from replied message (id: ${replyMsg.message_id})`);
      }
      
      // Also check for document (images sent as files)
      if (!imageUrl && replyMsg.document) {
        const doc = replyMsg.document;
        if (doc.mime_type?.startsWith('image/')) {
          imageUrl = await getTelegramFileUrl(doc.file_id);
          imageSource = 'reply';
          console.log(`[DesignAgent] Extracted document image from replied message (id: ${replyMsg.message_id})`);
        }
      }
    }
    
    // Validate we have something to process
    if (!userMessage && !imageUrl) {
      await sendTelegramMessage(chatId, 
        "Please send a message or image describing what you'd like to create!"
      );
      return;
    }
    
    // Log image context for debugging
    if (imageUrl) {
      console.log(`[DesignAgent] Processing request with image (source: ${imageSource})`);
    }
    
    // Run the design agent with error handling
    let result;
    try {
      result = await runDesignAgent(userMessage, context, imageUrl);
      console.log('[Telegram] Agent result:', {
        hasResponse: !!result.response,
        responseLength: result.response?.length,
        generatedImagesCount: result.generatedImages?.length,
        toolsUsed: result.toolsUsed,
      });
    } catch (agentError) {
      console.error('[DesignAgent] runDesignAgent failed:', agentError);
      await sendTelegramMessage(chatId,
        "❌ Sorry, the design agent encountered an error.\n\n" +
        `Error: ${agentError instanceof Error ? agentError.message : 'Unknown error'}\n\n` +
        "Please try again in a moment."
      );
      return;
    }
    
    // Send text response
    if (result.response) {
      console.log('[Telegram] Sending text response:', result.response.slice(0, 100));
      const sendResult = await sendTelegramMessage(chatId, result.response);
      console.log('[Telegram] Message send result:', sendResult);
    } else if (result.generatedImages && result.generatedImages.length > 0) {
      // Agent called tools and got images but didn't generate text — build a response
      console.log('[Telegram] No response text but has images, sending summary');
      const imageCount = result.generatedImages.length;
      const toolSummary = result.toolsUsed.includes('query_history')
        ? `Here are ${imageCount} image${imageCount !== 1 ? 's' : ''} from your history:`
        : `Here ${imageCount === 1 ? 'is' : 'are'} your generated image${imageCount !== 1 ? 's' : ''}:`;
      await sendTelegramMessage(chatId, toolSummary);
    } else if (result.toolsUsed.length > 0) {
      // Agent called tools but got no images and no text — likely a query with no results
      console.warn('[Telegram] Tools called but no response text and no images');
      await sendTelegramMessage(chatId, "I searched but couldn't find any matching results. Try a different query or generate something new!");
    } else {
      console.warn('[Telegram] No response text from agent');
      await sendTelegramMessage(chatId, "I processed your request but didn't generate a response. Please try again.");
    }
    
    // Send generated images (includes query_history results now)
    if (result.generatedImages && result.generatedImages.length > 0) {
      console.log(`[Telegram] Sending ${result.generatedImages.length} images`);
      for (const imgUrl of result.generatedImages) {
        try {
          await sendTelegramPhoto(chatId, imgUrl);
        } catch (sendError) {
          console.error('[Telegram] Failed to send image:', imgUrl, sendError);
        }
      }
    } else {
      console.log('[Telegram] No images to send');
    }
    
    // Usage bookkeeping. No credits are charged: the agent runs on the user's own AI keys.
    const duration = Date.now() - startTime;
    
    try {
      await chargeForTextGeneration(
        connection.userId,
        result.tokensUsed.input,
        result.tokensUsed.output,
        'design_agent_conversation',
        (await resolveProviderKey(connection.userId, 'openrouter')).source
      );
      
      // Log interaction for analytics
      await prisma.designInteraction.create({
        data: {
          userId: connection.userId,
          chatId,
          userMessage,
          agentResponse: result.response,
          generatedImages: result.generatedImages,
          toolsUsed: result.toolsUsed,
          tokensIn: result.tokensUsed.input,
          tokensOut: result.tokensUsed.output,
          costUsd: calculateAgentCost(result.tokensUsed),
        },
      });
      
      // Log to usage tracking
      await logDesignAgentUsage({
        userId: connection.userId,
        chatId,
        action: result.generatedImages.length > 0 ? 'image_gen' : 'message',
        model: 'deepseek/deepseek-v3.2',
        tokensIn: result.tokensUsed.input,
        tokensOut: result.tokensUsed.output,
        creditsUsed: 0,
        success: true,
        duration,
        metadata: {
          toolsUsed: result.toolsUsed,
          imagesGenerated: result.generatedImages.length,
        },
      });
      
    } catch (logError) {
      console.error('Failed to log interaction:', logError);
      // Don't fail the request if logging fails
    }
    
    // Update last message timestamp
    await prisma.telegramConnection.update({
      where: { chatId },
      data: { lastMessageAt: new Date() },
    });
    
  } catch (error) {
    console.error('Design agent error:', error);
    
    // Detailed error logging for debugging
    console.error('Error details:', {
      message: error instanceof Error ? error.message : 'Unknown error',
      stack: error instanceof Error ? error.stack : undefined,
      chatId,
      userId: connectionUserId,
      timestamp: new Date().toISOString()
    });
    
    // Log the error
    if (connectionUserId) {
      await logDesignAgentUsage({
        userId: connectionUserId,
        chatId,
        action: 'error',
        success: false,
        errorMessage: error instanceof Error ? error.message : 'Unknown error',
        duration: Date.now() - startTime,
      });
    }
    
    await sendTelegramMessage(chatId, 
      "😅 Sorry, I encountered an error while processing your request.\n\n" +
      "Please try again, or contact support if the issue persists."
    );
  }
}

/**
 * Send a text message via Telegram
 */
export async function sendTelegramMessage(chatId: string, text: string): Promise<{ success: boolean; error?: string }> {
  const token = process.env.TELEGRAM_DESIGN_BOT_TOKEN;
  if (!token) {
    console.error('TELEGRAM_DESIGN_BOT_TOKEN not configured');
    return { success: false, error: 'Token not configured' };
  }
  
  try {
    console.log(`[Telegram] Sending message to ${chatId}:`, text.slice(0, 100));
    const response = await fetch(`${TELEGRAM_API}${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        chat_id: chatId, 
        text,
        // Disable markdown to avoid parsing errors with special characters
        // parse_mode: 'Markdown',
      }),
    });
    
    if (!response.ok) {
      const errorText = await response.text();
      console.error('[Telegram] sendMessage error:', response.status, errorText);
      return { success: false, error: errorText };
    }
    
    console.log('[Telegram] Message sent successfully');
    return { success: true };
  } catch (error) {
    console.error('[Telegram] Failed to send message:', error);
    return { success: false, error: error instanceof Error ? error.message : 'Unknown error' };
  }
}

/**
 * Download image from URL for Telegram upload
 */
async function downloadImageForTelegram(imageUrl: string): Promise<Buffer & { mimetype?: string }> {
  const response = await fetch(imageUrl, { timeout: 30000 } as any);
  if (!response.ok) {
    throw new Error(`Failed to download image: ${response.status}`);
  }
  
  const buffer = Buffer.from(await response.arrayBuffer());
  const contentType = response.headers.get('content-type') || 'image/jpeg';
  
  return Object.assign(buffer, { mimetype: contentType });
}

/**
 * Send a photo via Telegram
 * Primary: Send image URL directly (works for publicly hosted images)
 * Fallback: Download and upload via multipart if URL fails
 */
export async function sendTelegramPhoto(chatId: string, photoUrl: string, caption?: string): Promise<void> {
  const token = process.env.TELEGRAM_DESIGN_BOT_TOKEN;
  if (!token) {
    console.error('TELEGRAM_DESIGN_BOT_TOKEN not configured');
    return;
  }
  
  console.log(`[Telegram] Attempting to send photo to ${chatId}:`, photoUrl);
  
  // PRIMARY: Try sending URL directly first
  try {
    const response = await fetch(`${TELEGRAM_API}${token}/sendPhoto`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        chat_id: chatId, 
        photo: photoUrl,
        caption: caption?.slice(0, 1024),
      }),
    });
    
    if (response.ok) {
      console.log('[Telegram] Photo sent successfully via URL');
      return;
    }
    
    const errorText = await response.text();
    console.log('[Telegram] URL send failed, will try upload:', errorText);
  } catch (urlError) {
    console.log('[Telegram] URL send error:', urlError);
  }
  
  // FALLBACK: Download and upload
  try {
    console.log('[Telegram] Downloading image for upload...');
    const downloaded = await downloadImageForTelegram(photoUrl);
    const imageBuffer = downloaded;
    const mimeType = (downloaded as any).mimetype || 'image/jpeg';
    
    // Build multipart form data
    const boundary = `----TelegramUpload${Date.now()}`;
    const chunks: Buffer[] = [];
    
    // Add caption field if provided
    if (caption) {
      chunks.push(Buffer.from(
        `--${boundary}\r\n` +
        `Content-Disposition: form-data; name="caption"\r\n\r\n` +
        `${caption.slice(0, 1024)}\r\n`
      ));
    }
    
    // Add chat_id field
    chunks.push(Buffer.from(
      `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="chat_id"\r\n\r\n` +
      `${chatId}\r\n`
    ));
    
    // Add photo field with image data
    const filename = `image.${mimeType.split('/')[1] || 'jpg'}`;
    chunks.push(Buffer.from(
      `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="photo"; filename="${filename}"\r\n` +
      `Content-Type: ${mimeType}\r\n\r\n`
    ));
    chunks.push(imageBuffer);
    chunks.push(Buffer.from(`\r\n--${boundary}--\r\n`));
    
    // Send multipart request
    const response = await fetch(`${TELEGRAM_API}${token}/sendPhoto`, {
      method: 'POST',
      headers: { 
        'Content-Type': `multipart/form-data; boundary=${boundary}`,
      },
      body: Buffer.concat(chunks),
    });
    
    if (!response.ok) {
      const error = await response.text();
      console.error('[Telegram] sendPhoto error:', error);
      
      // Try to parse error and provide helpful message
      try {
        const errorData = JSON.parse(error);
        if (errorData.error_code === 413) {
          await sendTelegramMessage(chatId, '❌ Image is too large for Telegram (max 20MB).');
        } else if (errorData.error_code === 400 && errorData.description?.includes('PHOTO_INVALID')) {
          await sendTelegramMessage(chatId, '❌ Image format is not supported by Telegram.');
        } else {
          await sendTelegramMessage(chatId, `❌ Failed to send image: ${errorData.description || error}`);
        }
      } catch {
        await sendTelegramMessage(chatId, '❌ Failed to send image. Please try again.');
      }
    } else {
      console.log(`[Telegram] Photo sent successfully to chat ${chatId} via upload`);
    }
  } catch (uploadError) {
    console.error('[Telegram] Upload error:', uploadError);
    await sendTelegramMessage(chatId, `❌ Couldn't send image. View it here: ${photoUrl}`);
  }
}

/**
 * Send a chat action (typing indicator, etc.)
 */
async function sendTelegramAction(chatId: string, action: string): Promise<void> {
  const token = process.env.TELEGRAM_DESIGN_BOT_TOKEN;
  if (!token) return;
  
  try {
    await fetch(`${TELEGRAM_API}${token}/sendChatAction`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, action }),
    });
  } catch (error) {
    console.error('Failed to send Telegram action:', error);
  }
}

/**
 * Get direct URL to a Telegram file
 */
async function getTelegramFileUrl(fileId: string): Promise<string> {
  const token = process.env.TELEGRAM_DESIGN_BOT_TOKEN;
  if (!token) {
    throw new Error('TELEGRAM_DESIGN_BOT_TOKEN not configured');
  }
  
  const response = await fetch(`${TELEGRAM_API}${token}/getFile?file_id=${fileId}`);
  const data = await response.json();
  
  if (!data.ok || !data.result?.file_path) {
    throw new Error('Failed to get Telegram file path');
  }
  
  return `https://api.telegram.org/file/bot${token}/${data.result.file_path}`;
}

/**
 * Verify Telegram webhook secret (if configured)
 */
export function verifyTelegramWebhook(secretToken: string | null): boolean {
  const expectedToken = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!expectedToken) {
    // No secret configured, allow all requests
    return true;
  }
  return secretToken === expectedToken;
}

/**
 * Set up Telegram webhook
 * Call this once during deployment/setup
 */
export async function setupTelegramWebhook(webhookUrl: string): Promise<boolean> {
  const token = process.env.TELEGRAM_DESIGN_BOT_TOKEN;
  if (!token) {
    throw new Error('TELEGRAM_DESIGN_BOT_TOKEN not configured');
  }
  
  const secretToken = process.env.TELEGRAM_WEBHOOK_SECRET;
  
  const response = await fetch(`${TELEGRAM_API}${token}/setWebhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      url: webhookUrl,
      secret_token: secretToken,
      allowed_updates: ['message'],
    }),
  });
  
  const result = await response.json();
  return result.ok === true;
}

/**
 * Get current webhook info
 */
export async function getTelegramWebhookInfo(): Promise<unknown> {
  const token = process.env.TELEGRAM_DESIGN_BOT_TOKEN;
  if (!token) {
    throw new Error('TELEGRAM_DESIGN_BOT_TOKEN not configured');
  }
  
  const response = await fetch(`${TELEGRAM_API}${token}/getWebhookInfo`);
  return response.json();
}

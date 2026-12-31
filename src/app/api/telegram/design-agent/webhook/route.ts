import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { processDesignAgentMessage, sendTelegramMessage } from '@/lib/design-agent/telegram-handler';
import { captureWebhookFailure } from '@/lib/monitoring/sentry';
import { recordWebhookHealth } from '@/lib/status/webhook-health';

// Token validity: 10 minutes
const TOKEN_VALIDITY_MS = 10 * 60 * 1000;

/**
 * Telegram Webhook for Design Agent
 * Handles incoming messages and connection requests
 */
export async function POST(req: NextRequest) {
  const started = Date.now();
  try {
    const update = await req.json();
    
    // Handle /start command with connection token
    if (update.message?.text?.startsWith('/start connect_')) {
      return handleConnectionStart(update);
    }

    // Handle plain /start command
    if (update.message?.text === '/start') {
      const chatId = update.message.chat.id.toString();
      
      // Check if already connected
      const existing = await prisma.telegramConnection.findUnique({
        where: { chatId },
        include: { user: true },
      });
      
      if (existing && existing.isActive) {
        await sendTelegramMessage(chatId,
          `✅ You're already connected!\n\n` +
          `Welcome back! Just send me a message describing what you'd like to create.\n\n` +
          `Try something like:\n` +
          `• "Create a social media post about our sale"\n` +
          `• "Design an Instagram story"\n` +
          `• "Generate a banner with blue colors"`
        );
        return NextResponse.json({ ok: true });
      }
      
      await sendTelegramMessage(chatId,
        '👋 Welcome to FlyPic Design Agent!\n\n' +
        'To connect your FlyPic account:\n\n' +
        '1. Go to flypic.ai/dashboard/design-agent\n' +
        '2. Click "Connect Telegram"\n' +
        '3. Copy the code shown (starts with /connect)\n' +
        '4. Paste it here!\n\n' +
        '💡 *Tip:* If you clicked a link but ended up here, paste the connect code from the dashboard.'
      );
      return NextResponse.json({ ok: true });
    }
    
    // Handle /connect command (manual code entry)
    if (update.message?.text?.startsWith('/connect ')) {
      const token = update.message.text.replace('/connect ', '').trim();
      return handleConnectionToken(update, token);
    }
    
    // Regular message - process with agent
    if (update.message?.text || update.message?.photo) {
      await processDesignAgentMessage(update);
    }

    recordWebhookHealth('telegram-design-agent', true, { latencyMs: Date.now() - started });
    return NextResponse.json({ ok: true });
  } catch (error) {
    captureWebhookFailure('telegram', error, {
      eventType: 'design_agent_update',
    });
    recordWebhookHealth('telegram-design-agent', false, {
      error: (error as any)?.message ?? 'design_agent_update failed',
      latencyMs: Date.now() - started,
    });
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}

/**
 * Handle connection token (from /start connect_ or /connect)
 */
async function handleConnectionToken(update: { message: { 
  text: string; 
  chat: { id: number }; 
  from?: { username?: string; first_name?: string } 
}}, token: string) {
  const chatId = update.message.chat.id.toString();
  const username = update.message.from?.username;
  const firstName = update.message.from?.first_name;

  return processConnectionToken(chatId, token, username, firstName);
}

/**
 * Handle /start connect_<token> command
 * Verifies the token and links the Telegram chat to the user
 */
async function handleConnectionStart(update: { message: { 
  text: string; 
  chat: { id: number }; 
  from?: { username?: string; first_name?: string } 
}}) {
  const token = update.message.text.replace('/start connect_', '');
  const chatId = update.message.chat.id.toString();
  const username = update.message.from?.username;
  const firstName = update.message.from?.first_name;
  
  return processConnectionToken(chatId, token, username, firstName);
}

/**
 * Process connection token and link accounts
 */
async function processConnectionToken(
  chatId: string,
  token: string,
  username?: string,
  firstName?: string
) {

  try {
    // Decode and verify token
    // Token format: base64url(userId:timestamp:random)
    const decoded = Buffer.from(token, 'base64url').toString();
    const [userId, timestampStr] = decoded.split(':');
    
    if (!userId || !timestampStr) {
      await sendTelegramMessage(chatId, '❌ Invalid connection token. Please try again from the FlyPic dashboard.');
      return NextResponse.json({ ok: true });
    }

    const timestamp = parseInt(timestampStr, 10);
    const now = Date.now();

    // Check token expiry
    if (now - timestamp > TOKEN_VALIDITY_MS) {
      await sendTelegramMessage(chatId, '❌ Connection token expired. Please generate a new one from the FlyPic dashboard.');
      return NextResponse.json({ ok: true });
    }

    // Verify user exists
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      await sendTelegramMessage(chatId, '❌ User not found. Please try again from the FlyPic dashboard.');
      return NextResponse.json({ ok: true });
    }

    // Check if this chat is already connected to another user
    const existingChat = await prisma.telegramConnection.findUnique({ where: { chatId } });
    if (existingChat && existingChat.userId !== userId) {
      await sendTelegramMessage(chatId, 
        '⚠️ This Telegram account is already connected to a different FlyPic account.\n\n' +
        'To connect to a new account, please disconnect from the old one first.'
      );
      return NextResponse.json({ ok: true });
    }

    // Upsert the connection
    await prisma.telegramConnection.upsert({
      where: { userId },
      create: {
        userId,
        chatId,
        username,
        firstName,
        isActive: true,
      },
      update: {
        chatId,
        username,
        firstName,
        isActive: true,
        connectedAt: new Date(),
      },
    });

    // Get user's brand info for personalized greeting
    const brand = await prisma.userBrand.findUnique({ where: { userId } });

    await sendTelegramMessage(chatId,
      '✅ Successfully connected to FlyPic!\n\n' +
      `Welcome${firstName ? `, ${firstName}` : ''}! Your Telegram is now linked to your FlyPic account.\n\n` +
      (brand?.brandName 
        ? `🎨 Brand: ${brand.brandName}\n\n`
        : '💡 Tip: Set up your brand settings in the dashboard to get personalized designs!\n\n'
      ) +
      'Try sending me a message like:\n' +
      '• "Create a social media post about our summer sale"\n' +
      '• "Design an Instagram story for product launch"\n' +
      '• "Generate a banner with our brand colors"'
    );

    return NextResponse.json({ ok: true });
  } catch (error) {
    captureWebhookFailure('telegram', error, {
      eventType: 'connection_token',
      extras: { chatId, hasUsername: Boolean(username) },
    });
    await sendTelegramMessage(chatId, '❌ Failed to connect. Please try again later.');
    return NextResponse.json({ ok: true });
  }
}

/**
 * GET handler for webhook verification (some setups require this)
 */
export async function GET() {
  return NextResponse.json({ status: 'Design Agent webhook active' });
}

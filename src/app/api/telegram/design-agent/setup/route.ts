import { NextRequest, NextResponse } from 'next/server';
import { currentUser } from '@clerk/nextjs/server';

const TELEGRAM_API = 'https://api.telegram.org/bot';

/**
 * GET - Get current webhook info and bot status
 */
export async function GET() {
  try {
    const user = await currentUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const botToken = process.env.TELEGRAM_DESIGN_BOT_TOKEN;
    const botUsername = process.env.TELEGRAM_DESIGN_BOT_USERNAME;

    if (!botToken) {
      return NextResponse.json({
        configured: false,
        error: 'Bot token not configured',
        setup: {
          step1: 'Message @BotFather on Telegram',
          step2: 'Create a new bot with /newbot',
          step3: 'Copy the bot token',
          step4: 'Add to your .env file:',
          envVars: [
            'TELEGRAM_DESIGN_BOT_TOKEN=your_bot_token_here',
            'TELEGRAM_DESIGN_BOT_USERNAME=your_bot_username',
          ],
        },
      });
    }

    // Get bot info
    const botInfoRes = await fetch(`${TELEGRAM_API}${botToken}/getMe`);
    const botInfo = await botInfoRes.json();

    // Get webhook info
    const webhookRes = await fetch(`${TELEGRAM_API}${botToken}/getWebhookInfo`);
    const webhookInfo = await webhookRes.json();

    return NextResponse.json({
      configured: true,
      bot: botInfo.ok ? {
        id: botInfo.result.id,
        username: botInfo.result.username,
        firstName: botInfo.result.first_name,
        canJoinGroups: botInfo.result.can_join_groups,
        canReadAllGroupMessages: botInfo.result.can_read_all_group_messages,
      } : null,
      webhook: webhookInfo.ok ? {
        url: webhookInfo.result.url || null,
        hasCustomCertificate: webhookInfo.result.has_custom_certificate,
        pendingUpdateCount: webhookInfo.result.pending_update_count,
        lastErrorDate: webhookInfo.result.last_error_date 
          ? new Date(webhookInfo.result.last_error_date * 1000).toISOString()
          : null,
        lastErrorMessage: webhookInfo.result.last_error_message || null,
      } : null,
      configuredUsername: botUsername,
    });
  } catch (error) {
    console.error('Setup status error:', error);
    return NextResponse.json({ error: 'Failed to get setup status' }, { status: 500 });
  }
}

/**
 * POST - Set up the Telegram webhook
 */
export async function POST(req: NextRequest) {
  try {
    const user = await currentUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const botToken = process.env.TELEGRAM_DESIGN_BOT_TOKEN;
    if (!botToken) {
      return NextResponse.json({ error: 'Bot token not configured' }, { status: 503 });
    }

    const body = await req.json();
    let webhookUrl = body.webhookUrl;

    // If no URL provided, try to auto-detect
    if (!webhookUrl) {
      // Try common deployment patterns
      const host = req.headers.get('host');
      const proto = req.headers.get('x-forwarded-proto') || 'https';
      if (host) {
        webhookUrl = `${proto}://${host}/api/telegram/design-agent/webhook`;
      } else {
        return NextResponse.json({ 
          error: 'Could not auto-detect webhook URL. Please provide webhookUrl in request body.' 
        }, { status: 400 });
      }
    }

    // Set webhook with Telegram
    const secretToken = process.env.TELEGRAM_WEBHOOK_SECRET || undefined;
    
    const response = await fetch(`${TELEGRAM_API}${botToken}/setWebhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: webhookUrl,
        secret_token: secretToken,
        allowed_updates: ['message'],
        drop_pending_updates: body.dropPending ?? false,
      }),
    });

    const result = await response.json();

    if (!result.ok) {
      return NextResponse.json({ 
        error: 'Failed to set webhook', 
        telegramError: result.description 
      }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      webhookUrl,
      message: 'Webhook configured successfully',
    });
  } catch (error) {
    console.error('Setup webhook error:', error);
    return NextResponse.json({ error: 'Failed to setup webhook' }, { status: 500 });
  }
}

/**
 * DELETE - Remove the webhook (switch to polling mode)
 */
export async function DELETE() {
  try {
    const user = await currentUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const botToken = process.env.TELEGRAM_DESIGN_BOT_TOKEN;
    if (!botToken) {
      return NextResponse.json({ error: 'Bot token not configured' }, { status: 503 });
    }

    const response = await fetch(`${TELEGRAM_API}${botToken}/deleteWebhook`, {
      method: 'POST',
    });

    const result = await response.json();

    return NextResponse.json({
      success: result.ok,
      message: result.ok ? 'Webhook removed' : 'Failed to remove webhook',
    });
  } catch (error) {
    console.error('Delete webhook error:', error);
    return NextResponse.json({ error: 'Failed to remove webhook' }, { status: 500 });
  }
}

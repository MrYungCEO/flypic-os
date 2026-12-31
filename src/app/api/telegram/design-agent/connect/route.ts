import { NextRequest, NextResponse } from 'next/server';
import { auth, currentUser } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

// CORS headers for mobile app
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 200, headers: corsHeaders });
}

/**
 * Generate QR code data URL using a simple QR library approach
 * Uses Google Charts API as a fallback (works without additional deps)
 */
function generateQRCodeUrl(data: string): string {
  // Use Google Charts API for QR code generation (simple, no deps needed)
  const encoded = encodeURIComponent(data);
  return `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encoded}&bgcolor=ffffff&color=000000&format=png`;
}

/**
 * POST - Generate a connection token and URL for linking Telegram
 */
export async function POST(req: NextRequest) {
  try {
    const { userId } = await auth();
    const user = await currentUser();
    if (!userId || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: corsHeaders });
    }

    // Check if bot is configured
    const botToken = process.env.TELEGRAM_DESIGN_BOT_TOKEN;
    const botUsername = process.env.TELEGRAM_DESIGN_BOT_USERNAME || 'FlyPicDesignBot';
    
    if (!botToken) {
      return NextResponse.json({ 
        error: 'Telegram bot not configured',
        setup: {
          required: ['TELEGRAM_DESIGN_BOT_TOKEN', 'TELEGRAM_DESIGN_BOT_USERNAME'],
          instructions: 'Create a bot via @BotFather on Telegram and add the token to your .env file',
        }
      }, { status: 503 });
    }

    // Generate connection token (valid for 10 minutes)
    // Format: base64url(userId:timestamp:random)
    const token = Buffer.from(
      `${user.id}:${Date.now()}:${crypto.randomUUID()}`
    ).toString('base64url');

    const connectUrl = `https://t.me/${botUsername}?start=connect_${token}`;
    
    // Generate QR code for easy mobile scanning
    const qrCodeUrl = generateQRCodeUrl(connectUrl);

    return NextResponse.json({ 
      connectUrl, 
      qrCodeUrl,
      token,
      expiresIn: 600, // 10 minutes
      botUsername,
      configured: true,
    }, { headers: corsHeaders });
  } catch (error) {
    console.error('Connection token error:', error);
    return NextResponse.json({ error: 'Failed to generate connection token' }, { status: 500, headers: corsHeaders });
  }
}

/**
 * GET - Check current connection status
 */
export async function GET(req: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: corsHeaders });
    }

    // Check if user has active connection
    const connection = await prisma.telegramConnection.findUnique({
      where: { userId },
      select: {
        id: true,
        chatId: true,
        username: true,
        firstName: true,
        isActive: true,
        connectedAt: true,
        lastMessageAt: true,
      }
    });

    return NextResponse.json({ 
      connected: !!connection && connection.isActive, 
      connection: connection || null,
    }, { headers: corsHeaders });
  } catch (error) {
    console.error('Connection status error:', error);
    return NextResponse.json({ error: 'Failed to check connection status' }, { status: 500, headers: corsHeaders });
  }
}

/**
 * DELETE - Disconnect Telegram
 */
export async function DELETE(req: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: corsHeaders });
    }

    // Check if connection exists
    const connection = await prisma.telegramConnection.findUnique({
      where: { userId }
    });

    if (!connection) {
      return NextResponse.json({ error: 'No connection found' }, { status: 404, headers: corsHeaders });
    }

    // Delete the connection
    await prisma.telegramConnection.delete({
      where: { userId }
    });

    return NextResponse.json({ 
      disconnected: true,
      message: 'Telegram disconnected successfully' 
    }, { headers: corsHeaders });
  } catch (error) {
    console.error('Disconnect error:', error);
    return NextResponse.json({ error: 'Failed to disconnect' }, { status: 500, headers: corsHeaders });
  }
}

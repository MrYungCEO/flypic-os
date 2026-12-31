# Telegram Design Agent Setup Guide

Complete guide to setting up the FlyPic Design Agent Telegram integration.

## Prerequisites

- A Telegram account
- Access to your FlyPic deployment (localhost or production)
- Admin access to add environment variables

## Step 1: Create a Telegram Bot

1. Open Telegram and search for **@BotFather**
2. Send `/newbot` to create a new bot
3. Follow the prompts:
   - Enter a **name** for your bot (e.g., "FlyPic Design Agent")
   - Enter a **username** for your bot (must end in `bot`, e.g., `FlyPicDesignBot`)
4. BotFather will give you a **token** - save this securely!

Example token: `123456789:ABCdefGhIJKlmNoPQRsTUVwxyZ`

## Step 2: Configure Environment Variables

Add these to your `.env` file:

```env
# Required - Your bot token from BotFather
TELEGRAM_DESIGN_BOT_TOKEN=123456789:ABCdefGhIJKlmNoPQRsTUVwxyZ

# Required - Your bot's username (without @)
TELEGRAM_DESIGN_BOT_USERNAME=FlyPicDesignBot

# Optional - Webhook secret for security (generates random if not set)
TELEGRAM_WEBHOOK_SECRET=your_random_secret_here
```

## Step 3: Set Up the Webhook

### Option A: Automatic Setup (Recommended)

1. Go to your FlyPic dashboard: `/dashboard/design-agent`
2. Click **"Setup Webhook"** button when prompted
3. The webhook will be automatically configured

### Option B: Manual Setup

Make a POST request to set up the webhook:

```bash
curl -X POST "https://api.telegram.org/bot<YOUR_BOT_TOKEN>/setWebhook" \
  -H "Content-Type: application/json" \
  -d '{
    "url": "https://your-domain.com/api/telegram/design-agent/webhook",
    "allowed_updates": ["message"]
  }'
```

### Option C: Via API Endpoint

```bash
curl -X POST "https://your-domain.com/api/telegram/design-agent/setup" \
  -H "Content-Type: application/json" \
  -d '{"webhookUrl": "https://your-domain.com/api/telegram/design-agent/webhook"}'
```

## Step 4: Test the Connection

1. Open your bot in Telegram: `https://t.me/YourBotUsername`
2. Send `/start` - you should receive a welcome message
3. Go to your FlyPic dashboard and click "Connect Telegram"
4. Scan the QR code or click the link
5. The connection should be established

## Troubleshooting

### Bot not responding?

1. Check webhook status:
```bash
curl "https://api.telegram.org/bot<TOKEN>/getWebhookInfo"
```

2. Look for `last_error_message` in the response

3. Common issues:
   - **SSL certificate error**: Telegram requires HTTPS with valid certificate
   - **Timeout**: Your server took too long to respond
   - **Wrong URL**: Double-check the webhook URL

### Connection not working?

1. Check the browser console for errors
2. Verify the user exists in your database
3. Check the connection token hasn't expired (10 minutes)

### Messages not processing?

1. Check server logs for errors
2. Verify `GEMINI_API_KEY` is set for the AI agent
3. Ensure the user has credits available

## API Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/telegram/design-agent/connect` | GET | Check connection status |
| `/api/telegram/design-agent/connect` | POST | Generate connection token + QR |
| `/api/telegram/design-agent/connect` | DELETE | Disconnect Telegram |
| `/api/telegram/design-agent/webhook` | POST | Receive Telegram updates |
| `/api/telegram/design-agent/setup` | GET | Get bot & webhook status |
| `/api/telegram/design-agent/setup` | POST | Configure webhook |
| `/api/design-agent/brand` | GET/POST | Manage brand settings |
| `/api/design-agent/stats` | GET | Get usage statistics |

## Database Schema

The integration uses these Prisma models:

```prisma
model TelegramConnection {
  id            String    @id @default(cuid())
  userId        String    @unique
  chatId        String    @unique
  username      String?
  firstName     String?
  isActive      Boolean   @default(true)
  connectedAt   DateTime  @default(now())
  lastMessageAt DateTime?
  user          User      @relation(fields: [userId], references: [id])
}

model DesignInteraction {
  id              String   @id @default(cuid())
  userId          String
  chatId          String
  userMessage     String
  agentResponse   String?
  generatedImages String[]
  toolsUsed       String[]
  tokensIn        Int?
  tokensOut       Int?
  costUsd         Float?
  createdAt       DateTime @default(now())
}
```

## Security Notes

1. **Never commit** your bot token to version control
2. Use **webhook secrets** in production
3. The connection token expires after **10 minutes**
4. Users can only connect **one Telegram account** per FlyPic account

## Production Checklist

- [ ] Bot token set in environment
- [ ] Bot username configured
- [ ] Webhook URL uses HTTPS
- [ ] SSL certificate is valid
- [ ] Webhook secret configured
- [ ] Database migrations run
- [ ] GEMINI_API_KEY set for AI
- [ ] Credit system configured

## Support

If you encounter issues:
1. Check the server logs
2. Verify all environment variables
3. Test webhook connectivity
4. Contact support with the error details

/**
 * Telegram Webhook Test Script
 * Tests the design agent through the actual Telegram webhook endpoint
 */

import fs from 'node:fs';
import path from 'node:path';

// Load env
const envPath = path.resolve(__dirname, '.env');
if (fs.existsSync(envPath)) {
  const envContent = fs.readFileSync(envPath, 'utf-8');
  envContent.split('\n').forEach(line => {
    const match = line.match(/^([^=]+)=(.*)$/);
    if (match) {
      const key = match[1].trim();
      let value = match[2].trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      process.env[key] = value;
    }
  });
}

const WEBHOOK_URL = 'http://localhost:3000/api/telegram/design-agent/webhook';

// Simulated Telegram user (matching yunceocrypto for testing)
const TEST_USER = {
  id: 8390923206, // Ra Kai'Un's Telegram ID
  first_name: 'YungCEO',
  username: 'yunceocrypto',
  is_bot: false,
};

const TEST_CHAT = {
  id: 8390923206,
  type: 'private' as const,
  first_name: 'YungCEO',
  username: 'yunceocrypto',
};

let messageIdCounter = 10000;

interface TelegramMessage {
  message_id: number;
  from: typeof TEST_USER;
  chat: typeof TEST_CHAT;
  date: number;
  text?: string;
  photo?: Array<{
    file_id: string;
    file_unique_id: string;
    width: number;
    height: number;
  }>;
  caption?: string;
  reply_to_message?: TelegramMessage;
}

interface TelegramUpdate {
  update_id: number;
  message: TelegramMessage;
}

function createTextUpdate(text: string): TelegramUpdate {
  return {
    update_id: Date.now(),
    message: {
      message_id: messageIdCounter++,
      from: TEST_USER,
      chat: TEST_CHAT,
      date: Math.floor(Date.now() / 1000),
      text,
    },
  };
}

/**
 * Create an update that is a reply to a message containing a photo
 * This simulates the scenario where user replies to an image asking to edit it
 */
function createReplyToPhotoUpdate(text: string, photoFileId: string): TelegramUpdate {
  const repliedMessageId = messageIdCounter++;
  
  return {
    update_id: Date.now(),
    message: {
      message_id: messageIdCounter++,
      from: TEST_USER,
      chat: TEST_CHAT,
      date: Math.floor(Date.now() / 1000),
      text,
      reply_to_message: {
        message_id: repliedMessageId,
        from: TEST_USER,
        chat: TEST_CHAT,
        date: Math.floor(Date.now() / 1000) - 60, // 1 minute ago
        photo: [
          { file_id: photoFileId, file_unique_id: 'unique_' + photoFileId, width: 320, height: 320 },
          { file_id: photoFileId, file_unique_id: 'unique_' + photoFileId, width: 800, height: 800 },
        ],
      },
    },
  };
}

async function sendWebhookRequest(update: TelegramUpdate): Promise<{
  status: number;
  body: string;
  duration: number;
}> {
  const start = Date.now();
  
  try {
    const response = await fetch(WEBHOOK_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(update),
    });
    
    const body = await response.text();
    
    return {
      status: response.status,
      body,
      duration: Date.now() - start,
    };
  } catch (error) {
    return {
      status: 0,
      body: error instanceof Error ? error.message : String(error),
      duration: Date.now() - start,
    };
  }
}

interface TestCase {
  name: string;
  message: string;
  expectTools?: string[];
  expectSuccess?: boolean;
}

interface ReplyTestCase extends TestCase {
  isReply?: boolean;
  photoFileId?: string;
}

const testCases: ReplyTestCase[] = [
  {
    name: 'Greeting',
    message: 'Hello!',
    expectSuccess: true,
  },
  {
    name: 'Check Credits',
    message: 'How many credits do I have?',
    expectTools: ['check_credits'],
    expectSuccess: true,
  },
  {
    name: 'List Models',
    message: 'What image models are available?',
    expectTools: ['list_available_models'],
    expectSuccess: true,
  },
  {
    name: 'Brand Info',
    message: 'What are my brand settings?',
    expectTools: ['get_brand_info'],
    expectSuccess: true,
  },
  {
    name: 'Suggest Designs',
    message: 'Give me some social media design ideas',
    expectTools: ['suggest_designs'],
    expectSuccess: true,
  },
  {
    name: 'Recommend Model',
    message: 'What model should I use for a logo with text?',
    expectTools: ['recommend_model'],
    expectSuccess: true,
  },
  {
    name: 'List Projects',
    message: 'Show me my projects',
    expectTools: ['list_projects'],
    expectSuccess: true,
  },
  {
    name: 'Create Project',
    message: 'Create a new project called "Test Campaign"',
    expectTools: ['create_project'],
    expectSuccess: true,
  },
  {
    name: 'Generate Image (cheap)',
    message: 'Create a simple minimalist logo for a tech startup. Use the cheapest model.',
    expectTools: ['generate_image'],
    expectSuccess: true,
  },
];

async function runTests() {
  console.log('╔════════════════════════════════════════════════════════╗');
  console.log('║   Telegram Webhook Integration Test Suite              ║');
  console.log('╠════════════════════════════════════════════════════════╣');
  console.log(`║  Endpoint: ${WEBHOOK_URL.substring(0, 44).padEnd(44)}║`);
  console.log('╚════════════════════════════════════════════════════════╝');
  
  // First, check if server is running
  console.log('\n🔍 Checking if server is running...');
  
  try {
    const healthCheck = await fetch('http://localhost:3000/', { 
      method: 'GET',
      signal: AbortSignal.timeout(5000),
    });
    if (healthCheck.ok) {
      console.log('✅ Server is running\n');
    }
  } catch (error) {
    console.log('❌ Server is not running. Please start it with: npm run dev\n');
    process.exit(1);
  }
  
  const results: Array<{
    name: string;
    success: boolean;
    status: number;
    duration: number;
    error?: string;
  }> = [];
  
  for (const testCase of testCases) {
    console.log(`\n🧪 Test: ${testCase.name}`);
    console.log(`   Message: "${testCase.message}"`);
    
    const update = createTextUpdate(testCase.message);
    const response = await sendWebhookRequest(update);
    
    const success = response.status === 200;
    
    console.log(`   Status: ${response.status} (${response.duration}ms)`);
    
    if (success) {
      console.log(`   ✅ PASSED`);
      // Try to parse response for more details
      try {
        const parsed = JSON.parse(response.body);
        if (parsed.toolsUsed) {
          console.log(`   Tools used: ${parsed.toolsUsed.join(', ')}`);
        }
      } catch {
        // Response might not be JSON
      }
    } else {
      console.log(`   ❌ FAILED: ${response.body.substring(0, 200)}`);
    }
    
    results.push({
      name: testCase.name,
      success,
      status: response.status,
      duration: response.duration,
      error: success ? undefined : response.body,
    });
    
    // Small delay between requests
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  
  // Summary
  const passed = results.filter(r => r.success).length;
  const failed = results.filter(r => !r.success).length;
  const totalTime = results.reduce((sum, r) => sum + r.duration, 0);
  
  console.log('\n╔════════════════════════════════════════════════════════╗');
  console.log('║                    TEST SUMMARY                        ║');
  console.log('╠════════════════════════════════════════════════════════╣');
  console.log(`║  Total:  ${results.length.toString().padStart(3)} tests                                  ║`);
  console.log(`║  Passed: ${passed.toString().padStart(3)} ✅                                      ║`);
  console.log(`║  Failed: ${failed.toString().padStart(3)} ${failed > 0 ? '❌' : '✅'}                                      ║`);
  console.log(`║  Time:   ${(totalTime / 1000).toFixed(2).padStart(6)}s total                             ║`);
  console.log('╚════════════════════════════════════════════════════════╝');
  
  if (failed > 0) {
    console.log('\n❌ Failed tests:');
    results.filter(r => !r.success).forEach(r => {
      console.log(`   - ${r.name}: HTTP ${r.status}`);
    });
  }
  
  process.exit(failed > 0 ? 1 : 0);
}

runTests();

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

// Video model input schemas based on their Replicate API docs
const videoModelSchemas: Record<string, any> = {
    // ═══════════════════════════════════════════════════════════════
    // PREMIUM TIER - Latest Generation Models
    // ═══════════════════════════════════════════════════════════════
    
    // Google Veo 3.1 - High-quality video with co-generated audio, 4K support
    'google/veo-3': {
        duration: { type: 'enum', values: [4, 5, 6, 7, 8], default: 5 },
        aspect_ratio: { type: 'enum', values: ['16:9', '9:16'], default: '16:9' },
        resolution: { type: 'enum', values: ['720p', '1080p', '4k'], default: '1080p' },
        audio: { type: 'boolean', default: true },
    },
    
    // OpenAI Sora 2 Pro - Up to 20 seconds of cinematic, physically accurate video
    'openai/sora': {
        duration: { type: 'enum', values: [4, 5, 10, 15, 20], default: 5 },
        aspect_ratio: { type: 'enum', values: ['16:9', '9:16'], default: '16:9' },
        resolution: { type: 'enum', values: ['720p', '1080p'], default: '1080p' },
        audio: { type: 'boolean', default: false },
    },
    
    // Seedance 1.5 Pro - Flexible duration and aspect ratio options
    'bytedance/seedance-1.5-pro': {
        duration: { type: 'enum', values: [4, 5, 6, 8, 10, 12], default: 5 },
        aspect_ratio: { type: 'enum', values: ['16:9', '9:16', '4:3', '3:4', '1:1', '21:9'], default: '16:9' },
        resolution: { type: 'enum', values: ['480p', '720p', '1080p'], default: '720p' },
        audio: { type: 'boolean', default: false },
    },
    
    // Alibaba Wan 2.6 - Efficient video generation with image-to-video support
    'alibaba/wan-2.1': {
        duration: { type: 'enum', values: [5], default: 5 },
        aspect_ratio: { type: 'enum', values: ['16:9', '9:16'], default: '16:9' },
        resolution: { type: 'enum', values: ['720p', '1080p'], default: '720p' },
    },
    
    // ═══════════════════════════════════════════════════════════════
    // STANDARD TIER - Established Models
    // ═══════════════════════════════════════════════════════════════
    
    // Minimax Video-01: 6 seconds max
    'minimax/video-01': {
        duration: { type: 'enum', values: [5, 6], default: 5 },
        aspect_ratio: { type: 'enum', values: ['16:9', '9:16', '1:1'], default: '16:9' },
    },
    // Luma Ray: 5 or 9 seconds
    'luma/ray': {
        duration: { type: 'enum', values: [5, 9], default: 5 },
        aspect_ratio: { type: 'enum', values: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9', '9:21'], default: '16:9' },
    },
    // WAN 2.1 models: 5-10 seconds
    'wavespeedai/wan-2.1-i2v-480p': {
        duration: { type: 'enum', values: [5, 10], default: 5 },
        aspect_ratio: { type: 'enum', values: ['16:9', '9:16', '1:1'], default: '16:9' },
    },
    'wavespeedai/wan-2.1-t2v-480p': {
        duration: { type: 'enum', values: [5, 10], default: 5 },
        aspect_ratio: { type: 'enum', values: ['16:9', '9:16', '1:1'], default: '16:9' },
    },
    // Kling 3.0: 5 or 10 seconds
    'kwaivgi/kling-v3-video': {
        duration: { type: 'enum', values: [5, 10], default: 5 },
        aspect_ratio: { type: 'enum', values: ['16:9', '9:16', '1:1'], default: '16:9' },
    },
    // Kling 2.6: 5 or 10 seconds
    'kwaivgi/kling-v2.6': {
        duration: { type: 'enum', values: [5, 10], default: 5 },
        aspect_ratio: { type: 'enum', values: ['16:9', '9:16', '1:1'], default: '16:9' },
    },
    // Kling 2.6 Motion Control: 5 or 10 seconds
    'kwaivgi/kling-v2.6-motion-control': {
        duration: { type: 'enum', values: [5, 10], default: 5 },
        aspect_ratio: { type: 'enum', values: ['16:9', '9:16', '1:1'], default: '16:9' },
    },
    // Grok Imagine Video: 5-10 seconds (flexible)
    'xai/grok-imagine-video': {
        duration: { type: 'enum', values: [5, 6, 7, 8, 9, 10], default: 8 },
        aspect_ratio: { type: 'enum', values: ['16:9', '9:16', '1:1'], default: '16:9' },
    },
};

async function main() {
    console.log('🎬 Updating video model input schemas...\n');

    for (const [modelId, inputSchema] of Object.entries(videoModelSchemas)) {
        const result = await prisma.aiModel.updateMany({
            where: { modelId },
            data: { inputSchema }
        });
        
        if (result.count > 0) {
            console.log(`✅ Updated: ${modelId}`);
        } else {
            console.log(`⚠️  Not found: ${modelId}`);
        }
    }

    console.log('\n🎉 Done!');
}

main()
    .catch(console.error)
    .finally(() => prisma.$disconnect());

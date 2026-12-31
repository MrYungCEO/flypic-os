/**
 * Seed Video Models with Input Schemas
 * Run with: npx tsx scripts/seed-video-models.ts
 */

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

interface ModelInput {
  name: string;
  type: 'string' | 'number' | 'boolean' | 'select' | 'image' | 'video';
  label: string;
  description?: string;
  required?: boolean;
  default?: any;
  options?: { label: string; value: any }[];
  min?: number;
  max?: number;
  accept?: string; // For file inputs
}

interface ModelSchema {
  inputs: ModelInput[];
  supports: {
    startFrame?: boolean;
    endFrame?: boolean;
    duration?: boolean;
    aspectRatio?: boolean;
    loop?: boolean;
    promptOptimizer?: boolean;
    subjectReference?: boolean;
    cameraMotion?: boolean;
  };
}

const VIDEO_MODELS = [
  {
    modelId: 'minimax/video-01',
    name: 'Minimax Video-01 (Hailuo)',
    description: 'High-quality 6s video generation. Supports text-to-video and image-to-video.',
    type: 'video',
    creditCost: 5,
    isActive: true,
    isDefault: true,
    iconUrl: 'https://replicate.delivery/czjl/logo-minimax.png',
    inputSchema: {
      inputs: [
        {
          name: 'prompt',
          type: 'string',
          label: 'Prompt',
          description: 'Describe what you want to generate',
          required: true,
        },
        {
          name: 'first_frame_image',
          type: 'image',
          label: 'Start Image',
          description: 'Optional first frame. Video will match this aspect ratio.',
          required: false,
        },
        {
          name: 'prompt_optimizer',
          type: 'boolean',
          label: 'Enhance Prompt',
          description: 'Let AI optimize your prompt for better results',
          default: true,
        },
        {
          name: 'subject_reference',
          type: 'image',
          label: 'Character Reference',
          description: 'Keep a consistent character across the video (uses S2V-01)',
          required: false,
        },
      ],
      supports: {
        startFrame: true,
        endFrame: false,
        duration: false, // Fixed 6s
        aspectRatio: false, // Inherited from start image
        promptOptimizer: true,
        subjectReference: true,
      },
    } as ModelSchema,
  },
  {
    modelId: 'minimax/video-01-director',
    name: 'Minimax Director',
    description: 'Video-01 with camera motion controls. Add cinematic movements.',
    type: 'video',
    creditCost: 6,
    isActive: true,
    iconUrl: 'https://replicate.delivery/czjl/logo-minimax.png',
    inputSchema: {
      inputs: [
        {
          name: 'prompt',
          type: 'string',
          label: 'Prompt',
          required: true,
        },
        {
          name: 'first_frame_image',
          type: 'image',
          label: 'Start Image',
          required: false,
        },
        {
          name: 'camera_movement',
          type: 'select',
          label: 'Camera Movement',
          description: 'Cinematic camera motion',
          options: [
            { label: 'None', value: '' },
            { label: 'Pan Left', value: 'Pan left' },
            { label: 'Pan Right', value: 'Pan right' },
            { label: 'Truck Left', value: 'Truck left' },
            { label: 'Truck Right', value: 'Truck right' },
            { label: 'Zoom In', value: 'Zoom in' },
            { label: 'Zoom Out', value: 'Zoom out' },
            { label: 'Tilt Up', value: 'Tilt up' },
            { label: 'Tilt Down', value: 'Tilt down' },
            { label: 'Push In', value: 'Push in' },
            { label: 'Pull Out', value: 'Pull out' },
            { label: 'Pedestal Up', value: 'Pedestal up' },
            { label: 'Pedestal Down', value: 'Pedestal down' },
          ],
        },
        {
          name: 'prompt_optimizer',
          type: 'boolean',
          label: 'Enhance Prompt',
          default: true,
        },
      ],
      supports: {
        startFrame: true,
        endFrame: false,
        cameraMotion: true,
        promptOptimizer: true,
      },
    } as ModelSchema,
  },
  {
    modelId: 'luma/ray',
    name: 'Luma Ray',
    description: 'Fast, high-quality video. Supports start AND end frames for controlled generation.',
    type: 'video',
    creditCost: 4,
    isActive: true,
    iconUrl: 'https://replicate.delivery/czjl/logo-luma.png',
    inputSchema: {
      inputs: [
        {
          name: 'prompt',
          type: 'string',
          label: 'Prompt',
          required: true,
        },
        {
          name: 'start_image',
          type: 'image',
          label: 'Start Frame',
          description: 'Image for the first frame',
        },
        {
          name: 'end_image',
          type: 'image',
          label: 'End Frame',
          description: 'Image for the last frame (interpolates between start/end)',
        },
        {
          name: 'aspect_ratio',
          type: 'select',
          label: 'Aspect Ratio',
          default: '16:9',
          options: [
            { label: '16:9 (Landscape)', value: '16:9' },
            { label: '9:16 (Portrait)', value: '9:16' },
            { label: '1:1 (Square)', value: '1:1' },
            { label: '4:3', value: '4:3' },
            { label: '3:4', value: '3:4' },
            { label: '21:9 (Cinematic)', value: '21:9' },
          ],
        },
        {
          name: 'loop',
          type: 'boolean',
          label: 'Loop Video',
          description: 'Make the video seamlessly loop',
          default: false,
        },
      ],
      supports: {
        startFrame: true,
        endFrame: true,
        aspectRatio: true,
        loop: true,
      },
    } as ModelSchema,
  },
  {
    modelId: 'luma/ray-2',
    name: 'Luma Ray 2',
    description: 'Next-gen Ray model. Higher quality, better motion.',
    type: 'video',
    creditCost: 6,
    isActive: true,
    iconUrl: 'https://replicate.delivery/czjl/logo-luma.png',
    inputSchema: {
      inputs: [
        {
          name: 'prompt',
          type: 'string',
          label: 'Prompt',
          required: true,
        },
        {
          name: 'start_image',
          type: 'image',
          label: 'Start Frame',
        },
        {
          name: 'end_image',
          type: 'image',
          label: 'End Frame',
        },
        {
          name: 'duration',
          type: 'select',
          label: 'Duration',
          default: '5s',
          options: [
            { label: '5 seconds', value: '5s' },
            { label: '9 seconds', value: '9s' },
          ],
        },
        {
          name: 'aspect_ratio',
          type: 'select',
          label: 'Aspect Ratio',
          default: '16:9',
          options: [
            { label: '16:9', value: '16:9' },
            { label: '9:16', value: '9:16' },
            { label: '1:1', value: '1:1' },
            { label: '4:3', value: '4:3' },
            { label: '3:4', value: '3:4' },
          ],
        },
        {
          name: 'loop',
          type: 'boolean',
          label: 'Loop',
          default: false,
        },
      ],
      supports: {
        startFrame: true,
        endFrame: true,
        duration: true,
        aspectRatio: true,
        loop: true,
      },
    } as ModelSchema,
  },
  {
    modelId: 'kling-ai/kling-v2.0-standard',
    name: 'Kling 2.0 Standard',
    description: 'Kuaishou Kling model. Great motion, 5-10s videos.',
    type: 'video',
    creditCost: 5,
    isActive: true,
    iconUrl: 'https://replicate.delivery/czjl/logo-kling.png',
    inputSchema: {
      inputs: [
        {
          name: 'prompt',
          type: 'string',
          label: 'Prompt',
          required: true,
        },
        {
          name: 'image',
          type: 'image',
          label: 'Start Image',
          description: 'Reference image for the video',
        },
        {
          name: 'tail_image',
          type: 'image',
          label: 'End Image',
          description: 'Target ending frame',
        },
        {
          name: 'duration',
          type: 'select',
          label: 'Duration',
          default: 5,
          options: [
            { label: '5 seconds', value: 5 },
            { label: '10 seconds', value: 10 },
          ],
        },
        {
          name: 'aspect_ratio',
          type: 'select',
          label: 'Aspect Ratio',
          default: '16:9',
          options: [
            { label: '16:9', value: '16:9' },
            { label: '9:16', value: '9:16' },
            { label: '1:1', value: '1:1' },
          ],
        },
        {
          name: 'negative_prompt',
          type: 'string',
          label: 'Negative Prompt',
          description: 'What to avoid in the video',
        },
      ],
      supports: {
        startFrame: true,
        endFrame: true,
        duration: true,
        aspectRatio: true,
      },
    } as ModelSchema,
  },
  {
    modelId: 'kling-ai/kling-v2.0-pro',
    name: 'Kling 2.0 Pro',
    description: 'Professional Kling model. Highest quality, best for cinematic content.',
    type: 'video',
    creditCost: 10,
    isActive: true,
    iconUrl: 'https://replicate.delivery/czjl/logo-kling.png',
    inputSchema: {
      inputs: [
        {
          name: 'prompt',
          type: 'string',
          label: 'Prompt',
          required: true,
        },
        {
          name: 'image',
          type: 'image',
          label: 'Start Image',
        },
        {
          name: 'tail_image',
          type: 'image',
          label: 'End Image',
        },
        {
          name: 'duration',
          type: 'select',
          label: 'Duration',
          default: 5,
          options: [
            { label: '5 seconds', value: 5 },
            { label: '10 seconds', value: 10 },
          ],
        },
        {
          name: 'aspect_ratio',
          type: 'select',
          label: 'Aspect Ratio',
          default: '16:9',
          options: [
            { label: '16:9', value: '16:9' },
            { label: '9:16', value: '9:16' },
            { label: '1:1', value: '1:1' },
          ],
        },
        {
          name: 'negative_prompt',
          type: 'string',
          label: 'Negative Prompt',
        },
        {
          name: 'cfg_scale',
          type: 'number',
          label: 'Guidance Scale',
          description: 'How closely to follow the prompt (1-10)',
          default: 7,
          min: 1,
          max: 10,
        },
      ],
      supports: {
        startFrame: true,
        endFrame: true,
        duration: true,
        aspectRatio: true,
      },
    } as ModelSchema,
  },
  {
    modelId: 'wavespeedai/wan-2.1-i2v-480p',
    name: 'Wan 2.1 (480p)',
    description: 'Fast, affordable image-to-video. Good for quick iterations.',
    type: 'video',
    creditCost: 2,
    isActive: true,
    inputSchema: {
      inputs: [
        {
          name: 'prompt',
          type: 'string',
          label: 'Prompt',
          required: true,
        },
        {
          name: 'image',
          type: 'image',
          label: 'Start Image',
          required: true,
          description: 'Required for this model',
        },
        {
          name: 'negative_prompt',
          type: 'string',
          label: 'Negative Prompt',
        },
        {
          name: 'max_area',
          type: 'select',
          label: 'Resolution',
          default: '480p',
          options: [
            { label: '480p', value: '480p' },
            { label: '720p', value: '720p' },
          ],
        },
      ],
      supports: {
        startFrame: true,
        endFrame: false,
      },
    } as ModelSchema,
  },
  {
    modelId: 'genmo/mochi-1',
    name: 'Mochi 1',
    description: 'Open-source video model. Creative, artistic style.',
    type: 'video',
    creditCost: 3,
    isActive: true,
    inputSchema: {
      inputs: [
        {
          name: 'prompt',
          type: 'string',
          label: 'Prompt',
          required: true,
        },
        {
          name: 'num_frames',
          type: 'select',
          label: 'Number of Frames',
          default: 84,
          options: [
            { label: '84 frames (~3.5s)', value: 84 },
            { label: '168 frames (~7s)', value: 168 },
          ],
        },
        {
          name: 'fps',
          type: 'number',
          label: 'FPS',
          default: 24,
          min: 12,
          max: 30,
        },
        {
          name: 'seed',
          type: 'number',
          label: 'Seed',
          description: 'Random seed for reproducibility',
        },
      ],
      supports: {
        startFrame: false,
        endFrame: false,
      },
    } as ModelSchema,
  },
  {
    modelId: 'stability-ai/stable-video-diffusion',
    name: 'Stable Video Diffusion',
    description: 'Image-to-video from Stability AI. Great for subtle motion.',
    type: 'video',
    creditCost: 3,
    isActive: true,
    inputSchema: {
      inputs: [
        {
          name: 'image',
          type: 'image',
          label: 'Input Image',
          required: true,
          description: 'Image to animate (required)',
        },
        {
          name: 'motion_bucket_id',
          type: 'number',
          label: 'Motion Amount',
          description: 'Higher = more motion (1-255)',
          default: 127,
          min: 1,
          max: 255,
        },
        {
          name: 'fps',
          type: 'number',
          label: 'FPS',
          default: 7,
          min: 5,
          max: 30,
        },
        {
          name: 'cond_aug',
          type: 'number',
          label: 'Conditioning Augmentation',
          description: 'Noise added to input (0-1)',
          default: 0.02,
          min: 0,
          max: 1,
        },
      ],
      supports: {
        startFrame: true,
        endFrame: false,
      },
    } as ModelSchema,
  },
];

async function main() {
  console.log('🎬 Seeding video models with input schemas...\n');

  for (const model of VIDEO_MODELS) {
    try {
      const existing = await prisma.aiModel.findUnique({
        where: { modelId: model.modelId },
      });

      if (existing) {
        // Update existing
        await prisma.aiModel.update({
          where: { modelId: model.modelId },
          data: {
            name: model.name,
            description: model.description,
            creditCost: model.creditCost,
            isActive: model.isActive,
            isDefault: model.isDefault || false,
            iconUrl: model.iconUrl,
            inputSchema: model.inputSchema as any,
          },
        });
        console.log(`✅ Updated: ${model.name}`);
      } else {
        // Create new
        await prisma.aiModel.create({
          data: {
            modelId: model.modelId,
            name: model.name,
            description: model.description,
            type: model.type,
            creditCost: model.creditCost,
            isActive: model.isActive,
            isDefault: model.isDefault || false,
            iconUrl: model.iconUrl,
            inputSchema: model.inputSchema as any,
          },
        });
        console.log(`✨ Created: ${model.name}`);
      }
    } catch (error) {
      console.error(`❌ Error with ${model.name}:`, error);
    }
  }

  console.log('\n✅ Done! Models seeded.');
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());

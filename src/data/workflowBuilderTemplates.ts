/**
 * Workflow Builder Templates
 * 
 * Pre-built workflow configurations for common use cases.
 * Each template includes nodes and connections ready to load.
 */

import { WorkflowNode, NodeConnection } from '@/app/admin/visualWorkflowActions';

export interface WorkflowTemplate {
  id: string;
  name: string;
  description: string;
  category: 'social' | 'ecommerce' | 'automation' | 'creative' | 'basic';
  icon: string; // Lucide icon name
  nodes: WorkflowNode[];
  connections: NodeConnection[];
}

export const WORKFLOW_TEMPLATES: WorkflowTemplate[] = [
  // Social Media Templates
  {
    id: 'daily-instagram',
    name: 'Daily Instagram Post',
    description: 'Generate AI image with caption, perfect for scheduling daily content',
    category: 'social',
    icon: 'Instagram',
    nodes: [
      {
        id: 'node-topic',
        type: 'list-picker',
        position: { x: 100, y: 150 },
        data: {
          label: 'Content Topics',
          listItems: [
            'Nature and landscapes',
            'Urban photography',
            'Abstract art',
            'Motivational quotes',
            'Food and culinary',
          ],
          selectionMode: 'random',
          pickCount: 1
        }
      },
      {
        id: 'node-caption',
        type: 'ai-text',
        position: { x: 400, y: 100 },
        data: {
          label: 'Caption Writer',
          model: 'google/gemini-2.0-flash-001',
          systemPrompt: 'You are a social media expert. Write engaging Instagram captions with relevant hashtags.',
          userPrompt: 'Write a short, engaging Instagram caption about {{Content Topics.output}}. Include 5-7 relevant hashtags.'
        }
      },
      {
        id: 'node-image',
        type: 'ai-image',
        position: { x: 400, y: 300 },
        data: {
          label: 'Image Generator',
          prompt: 'Beautiful photograph of {{Content Topics.output}}, professional photography, Instagram worthy, vibrant colors',
          aspectRatio: '1:1'
        }
      },
      {
        id: 'node-telegram',
        type: 'telegram',
        position: { x: 750, y: 200 },
        data: {
          label: 'Post to Telegram',
          chatId: '',
          message: '📸 New Post!\n\n{{Caption Writer.output}}'
        }
      }
    ],
    connections: [
      { id: 'conn-1', sourceId: 'node-topic', targetId: 'node-caption' },
      { id: 'conn-2', sourceId: 'node-topic', targetId: 'node-image' },
      { id: 'conn-3', sourceId: 'node-caption', targetId: 'node-telegram' },
      { id: 'conn-4', sourceId: 'node-image', targetId: 'node-telegram' }
    ]
  },

  // E-commerce Templates
  {
    id: 'batch-product-photos',
    name: 'Batch Product Photos',
    description: 'Enhance multiple product images with professional backgrounds',
    category: 'ecommerce',
    icon: 'ShoppingBag',
    nodes: [
      {
        id: 'node-images',
        type: 'image-set',
        position: { x: 100, y: 150 },
        data: {
          label: 'Product Images',
          images: [],
          mode: 'all',
          imageCategory: 'model'
        }
      },
      {
        id: 'node-enhance',
        type: 'ai-image',
        position: { x: 450, y: 100 },
        data: {
          label: 'Enhance Product',
          prompt: 'Professional product photography, clean white background, studio lighting, high quality, commercial photography style, maintaining original product appearance',
          aspectRatio: '1:1'
        }
      },
      {
        id: 'node-lifestyle',
        type: 'ai-image',
        position: { x: 450, y: 300 },
        data: {
          label: 'Lifestyle Shot',
          prompt: 'Product in lifestyle setting, modern interior, soft natural lighting, Instagram aesthetic, aspirational lifestyle photography',
          aspectRatio: '4:5'
        }
      },
      {
        id: 'node-output',
        type: 'telegram',
        position: { x: 800, y: 200 },
        data: {
          label: 'Save Results',
          chatId: '',
          message: '✨ Enhanced product photos ready!'
        }
      }
    ],
    connections: [
      { id: 'conn-1', sourceId: 'node-images', targetId: 'node-enhance' },
      { id: 'conn-2', sourceId: 'node-images', targetId: 'node-lifestyle' },
      { id: 'conn-3', sourceId: 'node-enhance', targetId: 'node-output' },
      { id: 'conn-4', sourceId: 'node-lifestyle', targetId: 'node-output' }
    ]
  },

  // Automation Templates
  {
    id: 'content-to-telegram',
    name: 'Content to Telegram',
    description: 'Generate text + image and send to Telegram channel',
    category: 'automation',
    icon: 'Send',
    nodes: [
      {
        id: 'node-topic',
        type: 'text-input',
        position: { x: 100, y: 200 },
        data: {
          label: 'Topic Input',
          inputValue: 'Daily motivation',
          inputPlaceholder: 'Enter your content topic...'
        }
      },
      {
        id: 'node-text',
        type: 'ai-text',
        position: { x: 400, y: 100 },
        data: {
          label: 'Content Writer',
          model: 'google/gemini-2.0-flash-001',
          systemPrompt: 'You are a content creator. Write engaging, concise content.',
          userPrompt: 'Write a short, inspiring message about: {{Topic Input.output}}'
        }
      },
      {
        id: 'node-image',
        type: 'ai-image',
        position: { x: 400, y: 300 },
        data: {
          label: 'Visual',
          prompt: 'Inspiring image about {{Topic Input.output}}, modern design, minimalist, beautiful colors',
          aspectRatio: '16:9'
        }
      },
      {
        id: 'node-telegram',
        type: 'telegram',
        position: { x: 750, y: 200 },
        data: {
          label: 'Send to Channel',
          chatId: '',
          message: '{{Content Writer.output}}'
        }
      }
    ],
    connections: [
      { id: 'conn-1', sourceId: 'node-topic', targetId: 'node-text' },
      { id: 'conn-2', sourceId: 'node-topic', targetId: 'node-image' },
      { id: 'conn-3', sourceId: 'node-text', targetId: 'node-telegram' },
      { id: 'conn-4', sourceId: 'node-image', targetId: 'node-telegram' }
    ]
  },

  // Creative Templates
  {
    id: 'story-illustrator',
    name: 'Story Illustrator',
    description: 'Generate a story segment and create matching illustrations',
    category: 'creative',
    icon: 'BookOpen',
    nodes: [
      {
        id: 'node-prompt',
        type: 'text-input',
        position: { x: 100, y: 200 },
        data: {
          label: 'Story Prompt',
          inputValue: 'A brave knight discovers a hidden dragon in the mountains',
          inputPlaceholder: 'Describe your story idea...'
        }
      },
      {
        id: 'node-story',
        type: 'ai-text',
        position: { x: 400, y: 100 },
        data: {
          label: 'Story Writer',
          model: 'google/gemini-2.0-flash-001',
          systemPrompt: 'You are a master storyteller. Write vivid, engaging short stories.',
          userPrompt: 'Write a short, vivid story paragraph (2-3 sentences) about: {{Story Prompt.output}}'
        }
      },
      {
        id: 'node-scene',
        type: 'ai-text',
        position: { x: 700, y: 100 },
        data: {
          label: 'Scene Describer',
          model: 'google/gemini-2.0-flash-001',
          systemPrompt: 'Convert story text into detailed visual scene descriptions for AI image generation.',
          userPrompt: 'Convert this story into a detailed image generation prompt. Focus on the key visual elements, mood, and style: {{Story Writer.output}}'
        }
      },
      {
        id: 'node-illustration',
        type: 'ai-image',
        position: { x: 1000, y: 200 },
        data: {
          label: 'Illustration',
          prompt: '{{Scene Describer.output}}, digital art, detailed illustration, cinematic lighting',
          aspectRatio: '16:9'
        }
      }
    ],
    connections: [
      { id: 'conn-1', sourceId: 'node-prompt', targetId: 'node-story' },
      { id: 'conn-2', sourceId: 'node-story', targetId: 'node-scene' },
      { id: 'conn-3', sourceId: 'node-scene', targetId: 'node-illustration' }
    ]
  },

  // Basic Templates
  {
    id: 'simple-text-to-image',
    name: 'Simple Text to Image',
    description: 'Basic prompt → image generation',
    category: 'basic',
    icon: 'Image',
    nodes: [
      {
        id: 'node-input',
        type: 'text-input',
        position: { x: 200, y: 200 },
        data: {
          label: 'Prompt Input',
          inputValue: 'A serene Japanese garden at sunset',
          inputPlaceholder: 'Enter your image description...'
        }
      },
      {
        id: 'node-image',
        type: 'ai-image',
        position: { x: 550, y: 200 },
        data: {
          label: 'Generate Image',
          prompt: '{{Prompt Input.output}}',
          aspectRatio: '16:9'
        }
      }
    ],
    connections: [
      { id: 'conn-1', sourceId: 'node-input', targetId: 'node-image' }
    ]
  },

  {
    id: 'prompt-enhancer',
    name: 'Prompt Enhancer',
    description: 'Refine simple prompts into detailed AI art prompts',
    category: 'basic',
    icon: 'Sparkles',
    nodes: [
      {
        id: 'node-simple',
        type: 'text-input',
        position: { x: 100, y: 200 },
        data: {
          label: 'Simple Prompt',
          inputValue: 'A cat',
          inputPlaceholder: 'Enter a basic idea...'
        }
      },
      {
        id: 'node-enhance',
        type: 'ai-text',
        position: { x: 400, y: 200 },
        data: {
          label: 'Prompt Enhancer',
          model: 'google/gemini-2.0-flash-001',
          systemPrompt: 'You are an AI art prompt expert. Enhance simple concepts into detailed, creative prompts that produce stunning AI-generated images.',
          userPrompt: 'Transform this simple concept into a detailed, creative AI art prompt with style, lighting, mood, and artistic references: {{Simple Prompt.output}}'
        }
      },
      {
        id: 'node-image',
        type: 'ai-image',
        position: { x: 750, y: 200 },
        data: {
          label: 'Generate',
          prompt: '{{Prompt Enhancer.output}}',
          aspectRatio: '1:1'
        }
      }
    ],
    connections: [
      { id: 'conn-1', sourceId: 'node-simple', targetId: 'node-enhance' },
      { id: 'conn-2', sourceId: 'node-enhance', targetId: 'node-image' }
    ]
  },

  // Multi-variant generation
  {
    id: 'multi-variant',
    name: 'Multi-Variant Generator',
    description: 'Generate multiple variations from one concept',
    category: 'creative',
    icon: 'Copy',
    nodes: [
      {
        id: 'node-concept',
        type: 'text-input',
        position: { x: 100, y: 200 },
        data: {
          label: 'Base Concept',
          inputValue: 'Futuristic city',
          inputPlaceholder: 'Enter your base concept...'
        }
      },
      {
        id: 'node-variants',
        type: 'ai-text',
        position: { x: 400, y: 200 },
        data: {
          label: 'Variant Prompts',
          model: 'google/gemini-2.0-flash-001',
          systemPrompt: 'Generate creative variations of a concept for AI image generation.',
          userPrompt: 'Create a single unique, detailed image prompt variation of: {{Base Concept.output}}. Be creative with style, perspective, or mood.',
          multiOutput: true,
          outputCount: 4
        }
      },
      {
        id: 'node-images',
        type: 'ai-image',
        position: { x: 750, y: 200 },
        data: {
          label: 'Generate Variants',
          prompt: '{{Variant Prompts.output}}',
          aspectRatio: '1:1'
        }
      }
    ],
    connections: [
      { id: 'conn-1', sourceId: 'node-concept', targetId: 'node-variants' },
      { id: 'conn-2', sourceId: 'node-variants', targetId: 'node-images' }
    ]
  },

  // Conditional workflow
  {
    id: 'conditional-content',
    name: 'Conditional Content',
    description: 'Route content based on conditions',
    category: 'automation',
    icon: 'GitBranch',
    nodes: [
      {
        id: 'node-input',
        type: 'text-input',
        position: { x: 100, y: 200 },
        data: {
          label: 'Content Input',
          inputValue: 'Product launch announcement',
          inputPlaceholder: 'Enter your content...'
        }
      },
      {
        id: 'node-condition',
        type: 'condition',
        position: { x: 400, y: 200 },
        data: {
          label: 'Content Router',
          conditionType: 'contains',
          conditionValue: 'product'
        }
      },
      {
        id: 'node-product',
        type: 'ai-text',
        position: { x: 700, y: 100 },
        data: {
          label: 'Product Content',
          model: 'google/gemini-2.0-flash-001',
          systemPrompt: 'You write professional product announcements.',
          userPrompt: 'Write a professional product announcement: {{Content Router.output}}'
        }
      },
      {
        id: 'node-general',
        type: 'ai-text',
        position: { x: 700, y: 300 },
        data: {
          label: 'General Content',
          model: 'google/gemini-2.0-flash-001',
          systemPrompt: 'You write engaging general content.',
          userPrompt: 'Write an engaging post about: {{Content Router.output}}'
        }
      }
    ],
    connections: [
      { id: 'conn-1', sourceId: 'node-input', targetId: 'node-condition' },
      { id: 'conn-2', sourceId: 'node-condition', targetId: 'node-product' },
      { id: 'conn-3', sourceId: 'node-condition', targetId: 'node-general' }
    ]
  }
];

/**
 * Get templates by category.
 */
export function getTemplatesByCategory(category: WorkflowTemplate['category']): WorkflowTemplate[] {
  return WORKFLOW_TEMPLATES.filter(t => t.category === category);
}

/**
 * Get all template categories.
 */
export function getTemplateCategories(): { id: string; name: string; icon: string }[] {
  return [
    { id: 'basic', name: 'Basic', icon: 'Zap' },
    { id: 'social', name: 'Social Media', icon: 'Share2' },
    { id: 'ecommerce', name: 'E-commerce', icon: 'ShoppingBag' },
    { id: 'creative', name: 'Creative', icon: 'Palette' },
    { id: 'automation', name: 'Automation', icon: 'Cog' }
  ];
}

/**
 * Find a template by ID.
 */
export function getTemplateById(id: string): WorkflowTemplate | undefined {
  return WORKFLOW_TEMPLATES.find(t => t.id === id);
}

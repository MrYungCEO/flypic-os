export interface QuickStartTemplate {
    id: string;
    name: string;
    description: string;
    icon: string;
    category: 'image' | 'video' | 'workflow' | 'agent';
    prompt: string;
}

export const QUICKSTART_TEMPLATES: QuickStartTemplate[] = [
    // Agent templates
    {
        id: 'agent-instagram',
        name: 'Instagram Post',
        description: 'Design an eye-catching Instagram post with text overlay',
        icon: '📱',
        category: 'agent',
        prompt: 'Create an Instagram post design for a lifestyle brand. Modern, clean aesthetic with a bold headline and subtle gradient background.',
    },
    {
        id: 'agent-youtube-thumb',
        name: 'YouTube Thumbnail',
        description: 'High-CTR thumbnail with bold text and dramatic lighting',
        icon: '🎬',
        category: 'agent',
        prompt: 'Design a YouTube thumbnail that grabs attention. Include space for bold text, use dramatic lighting, and make it pop on a small screen.',
    },
    {
        id: 'agent-product',
        name: 'Product Photo',
        description: 'Professional product shot on a clean background',
        icon: '📦',
        category: 'agent',
        prompt: 'Generate a professional product photography shot. Clean white background, soft studio lighting, slight shadow for depth. Make it look premium.',
    },
    {
        id: 'agent-logo',
        name: 'Logo Concept',
        description: 'Minimal logo design for a brand or project',
        icon: '💎',
        category: 'agent',
        prompt: 'Design a modern, minimal logo concept. Think clean geometry, one or two colors max, and something that works at any size.',
    },
    // Image generation templates
    {
        id: 'img-portrait',
        name: 'Cinematic Portrait',
        description: 'Studio-quality portrait with dramatic lighting',
        icon: '👤',
        category: 'image',
        prompt: 'Cinematic portrait photograph, dramatic Rembrandt lighting, shallow depth of field, film grain, 85mm lens, editorial quality',
    },
    {
        id: 'img-landscape',
        name: 'Epic Landscape',
        description: 'Breathtaking natural scenery in golden hour',
        icon: '🌄',
        category: 'image',
        prompt: 'Breathtaking landscape photograph, golden hour lighting, dramatic clouds, ultra-wide angle, National Geographic quality, 8K detail',
    },
    {
        id: 'img-anime',
        name: 'Anime Character',
        description: 'High-quality anime-style character illustration',
        icon: '✨',
        category: 'image',
        prompt: 'Beautiful anime character illustration, detailed eyes, dynamic pose, vibrant colors, studio Ghibli inspired, clean linework, trending on pixiv',
    },
    {
        id: 'img-abstract',
        name: 'Abstract Art',
        description: 'Bold abstract composition with flowing colors',
        icon: '🎨',
        category: 'image',
        prompt: 'Abstract digital art, flowing liquid colors, iridescent metallic texture, deep purple and gold palette, museum-quality contemporary art',
    },
];

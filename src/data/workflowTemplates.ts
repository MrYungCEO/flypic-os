
export interface WorkflowTemplate {
    id: string;
    name: string;
    description: string;
    icon: string; // Lucide icon name or simple string identifier
    nodes: any[];
    connections: any[];
}

export const DEFAULT_TEMPLATES: WorkflowTemplate[] = [
    {
        id: 'basic-txt2img',
        name: 'Basic Text to Image',
        description: 'Simple workflow to generate an image from a text prompt.',
        icon: 'Image',
        nodes: [
            {
                id: 'node-1',
                type: 'ai-text',
                position: { x: 100, y: 100 },
                data: { label: 'Prompt Refiner', userPrompt: 'Create a detailed image prompt for a cyberpunk city.', model: 'google/gemini-2.0-flash-001' }
            },
            {
                id: 'node-2',
                type: 'ai-image',
                position: { x: 500, y: 100 },
                data: { label: 'Image Generator', aspectRatio: '16:9' }
            }
        ],
        connections: [
            { id: 'conn-1', sourceId: 'node-1', targetId: 'node-2' }
        ]
    },
    {
        id: 'img2img-style',
        name: 'Style Transfer',
        description: 'Upload an image and apply a new artistic style.',
        icon: 'Palette',
        nodes: [
            {
                id: 'node-1',
                type: 'image-set',
                position: { x: 100, y: 100 },
                data: { label: 'Input Image', images: [] }
            },
            {
                id: 'node-2',
                type: 'ai-image',
                position: { x: 500, y: 100 },
                data: {
                    label: 'Style Applied',
                    prompt: 'Transform this image into a watercolor painting, soft colors, dreamy atmosphere.',
                    imageModel: 'flux'
                }
            }
        ],
        connections: [
            { id: 'conn-1', sourceId: 'node-1', targetId: 'node-2' }
        ]
    },
    {
        id: 'multi-step-story',
        name: 'Story Illustrator',
        description: 'Generate a story segment and then illustrate it.',
        icon: 'BookOpen',
        nodes: [
            {
                id: 'node-1',
                type: 'text-input',
                position: { x: 50, y: 100 },
                data: { label: 'Topic', inputValue: 'A brave knight on a quest' }
            },
            {
                id: 'node-2',
                type: 'ai-text',
                position: { x: 300, y: 100 },
                data: { label: 'Story Generator', systemPrompt: 'You are a storyteller.', userPrompt: 'Write a short paragraph about the topic.' }
            },
            {
                id: 'node-3',
                type: 'ai-image',
                position: { x: 700, y: 100 },
                data: { label: 'Illustrator', prompt: '{{node-2}}', aspectRatio: '3:2' } // Assuming template support or just concept
            }
        ],
        connections: [
            { id: 'conn-1', sourceId: 'node-1', targetId: 'node-2' },
            { id: 'conn-2', sourceId: 'node-2', targetId: 'node-3' }
        ]
    },
    {
        id: 'telegram-bot', // Fixed typo
        name: 'Telegram Bot',
        description: 'Generate content and send it to a Telegram chat.',
        icon: 'Send',
        nodes: [
            {
                id: 'node-1',
                type: 'text-input',
                position: { x: 100, y: 100 },
                data: { label: 'Message Topic', inputValue: 'Daily Inspiration' }
            },
            {
                id: 'node-2',
                type: 'ai-text',
                position: { x: 400, y: 100 },
                data: { label: 'Content Gen', userPrompt: 'Write a short inspirational quote.' }
            },
            {
                id: 'node-3',
                type: 'telegram',
                position: { x: 800, y: 100 },
                data: { label: 'Sender', chatId: 'YOUR_CHAT_ID' }
            }
        ],
        connections: [
            { id: 'conn-1', sourceId: 'node-1', targetId: 'node-2' },
            { id: 'conn-2', sourceId: 'node-2', targetId: 'node-3' }
        ]
    }
];

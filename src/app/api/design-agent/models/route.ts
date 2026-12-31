import { NextResponse } from 'next/server';
import { withHiggsfieldCatalog } from '@/lib/higgsfield-models';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

// Fallback text models (used when DB has no entries)
const FALLBACK_TEXT_MODELS = [
    { id: 'claude-sonnet', modelId: 'anthropic/claude-sonnet-4', name: 'Claude Sonnet 4', isDefault: true },
    { id: 'gemini-2-flash', modelId: 'google/gemini-2.0-flash', name: 'Gemini 2.0 Flash', isDefault: false },
    { id: 'gemma4', modelId: 'google/gemma-4-31b-it', name: 'Gemma 4', isDefault: false },
];

// Fallback image models
const FALLBACK_IMAGE_MODELS = [
    { id: 'nanobanana', modelId: 'google/gemini-3-pro-image-preview', name: 'Nano Banana Pro', isDefault: true },
    { id: 'gemini-flash', modelId: 'google/gemini-3.1-flash-image-preview', name: 'Gemini Flash', isDefault: false },
    { id: 'gpt-image-mini', modelId: 'openai/gpt-5-image-mini', name: 'GPT Image Mini', isDefault: false },
    { id: 'gpt-image', modelId: 'openai/gpt-5-image', name: 'GPT Image', isDefault: false },
];

export async function GET() {
    try {
        const { userId } = await auth();
        if (!userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const [dbTextModels, dbImageModels] = await Promise.all([
            prisma.aiModel.findMany({
                where: { type: 'text', isActive: true },
                orderBy: [{ isDefault: 'desc' }, { name: 'asc' }],
                select: { id: true, modelId: true, name: true, isDefault: true }
            }),
            prisma.aiModel.findMany({
                where: { type: 'image', isActive: true },
                orderBy: [{ isDefault: 'desc' }, { name: 'asc' }],
                select: { id: true, modelId: true, name: true, isDefault: true, provider: true }
            }),
        ]);

        // Use DB models or fallbacks
        const textModels = dbTextModels.length > 0 ? dbTextModels : FALLBACK_TEXT_MODELS;
        const baseImageModels = dbImageModels.length > 0 ? dbImageModels : FALLBACK_IMAGE_MODELS;
        const imageModels = (await withHiggsfieldCatalog(baseImageModels as Array<{ id: string; modelId: string; name: string; isDefault: boolean; provider?: string | null }>, 'image', { userId }))
            .map(({ id, modelId, name, isDefault, provider }: any) => ({ id, modelId, name, isDefault, provider: provider ?? null, type: 'image' }));

        // Always include Gemma 4 as a text model option
        const hasGemma4 = textModels.some((m: any) => m.modelId === 'google/gemma-4-31b-it' || m.id === 'gemma4');
        if (!hasGemma4) {
            textModels.push({
                id: 'gemma4',
                modelId: 'google/gemma-4-31b-it',
                name: 'Gemma 4',
                isDefault: false,
            });
        }

        return NextResponse.json({ textModels, imageModels });
    } catch (error: any) {
        console.error('Failed to fetch models:', error);
        return NextResponse.json({ error: 'Failed to fetch models' }, { status: 500 });
    }
}

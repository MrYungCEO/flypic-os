/**
 * Prompt-template ("preset") helpers for MCP. Ownership-scoped reads/writes of
 * the `PromptTemplate` table — the same store behind /api/prompt-templates and
 * the studio's Prompt Library. All functions take an already-resolved userId.
 */

import { prisma } from '@/lib/db';

const TEMPLATE_SELECT = {
    id: true,
    title: true,
    description: true,
    prompt: true,
    negativePrompt: true,
    category: true,
    tags: true,
    aspectRatio: true,
    recommendedModel: true,
    isPublic: true,
    useCount: true,
    likeCount: true,
    updatedAt: true,
} as const;

function serialize(t: { updatedAt: Date; [k: string]: unknown }) {
    return { ...t, updatedAt: t.updatedAt.toISOString() };
}

export async function listPresets(opts: {
    userId: string;
    includePublic?: boolean;
    limit?: number;
}) {
    const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
    const where = opts.includePublic
        ? { OR: [{ userId: opts.userId }, { isPublic: true }] }
        : { userId: opts.userId };
    const rows = await prisma.promptTemplate.findMany({
        where: where as any,
        orderBy: { updatedAt: 'desc' },
        take: limit,
        select: TEMPLATE_SELECT,
    });
    return { presets: rows.map(serialize) };
}

export async function createPreset(opts: {
    userId: string;
    title: string;
    prompt: string;
    description?: string;
    negativePrompt?: string;
    category?: string;
    tags?: string[];
    aspectRatio?: string;
    recommendedModel?: string;
    isPublic?: boolean;
}) {
    const created = await prisma.promptTemplate.create({
        data: {
            userId: opts.userId,
            title: opts.title,
            prompt: opts.prompt,
            description: opts.description ?? null,
            negativePrompt: opts.negativePrompt ?? null,
            category: opts.category ?? 'general',
            tags: opts.tags ?? [],
            aspectRatio: opts.aspectRatio ?? null,
            recommendedModel: opts.recommendedModel ?? null,
            isPublic: opts.isPublic ?? false,
        },
        select: TEMPLATE_SELECT,
    });
    return serialize(created);
}

export type UpdatePresetResult =
    | { kind: 'updated'; preset: ReturnType<typeof serialize> }
    | { kind: 'not_found' };

export async function updatePreset(opts: {
    userId: string;
    id: string;
    title?: string;
    prompt?: string;
    description?: string;
    negativePrompt?: string;
    category?: string;
    tags?: string[];
    aspectRatio?: string;
    recommendedModel?: string;
    isPublic?: boolean;
}): Promise<UpdatePresetResult> {
    const owned = await prisma.promptTemplate.findFirst({
        where: { id: opts.id, userId: opts.userId },
        select: { id: true },
    });
    if (!owned) return { kind: 'not_found' };
    const data: Record<string, unknown> = {};
    for (const k of ['title', 'prompt', 'description', 'negativePrompt', 'category', 'aspectRatio', 'recommendedModel', 'isPublic', 'tags'] as const) {
        if (opts[k] !== undefined) data[k] = opts[k];
    }
    const updated = await prisma.promptTemplate.update({
        where: { id: owned.id },
        data: data as any,
        select: TEMPLATE_SELECT,
    });
    return { kind: 'updated', preset: serialize(updated) };
}

export type DeletePresetResult = { kind: 'deleted'; id: string } | { kind: 'not_found' };

export async function deletePreset(opts: { userId: string; id: string }): Promise<DeletePresetResult> {
    const owned = await prisma.promptTemplate.findFirst({
        where: { id: opts.id, userId: opts.userId },
        select: { id: true },
    });
    if (!owned) return { kind: 'not_found' };
    await prisma.promptTemplate.delete({ where: { id: owned.id } });
    return { kind: 'deleted', id: owned.id };
}

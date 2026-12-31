/**
 * Asset library + project helpers for MCP. Ownership-scoped reads/writes of
 * the `Asset` and `Project` tables — the same tables the studio's Characters /
 * Locations / Props panels and the Projects view use. All functions take an
 * already-resolved `userId`.
 */

import { prisma } from '@/lib/db';

const ASSET_TYPES = new Set(['character', 'location', 'prop']);

export async function listAssets(opts: {
    userId: string;
    type?: string | null;
    limit?: number;
}) {
    const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
    const where: Record<string, unknown> = { userId: opts.userId };
    if (opts.type && ASSET_TYPES.has(opts.type)) where.type = opts.type;
    const rows = await prisma.asset.findMany({
        where: where as any,
        orderBy: [{ isPinned: 'desc' }, { updatedAt: 'desc' }],
        take: limit,
        select: {
            id: true,
            type: true,
            name: true,
            description: true,
            tags: true,
            images: true,
            primaryImageId: true,
            color: true,
            isPinned: true,
            updatedAt: true,
        },
    });
    return {
        assets: rows.map((r) => ({ ...r, updatedAt: r.updatedAt.toISOString() })),
    };
}

export async function createAsset(opts: {
    userId: string;
    type?: string;
    name: string;
    description?: string;
    tags?: string[];
    images?: string[];
    color?: string;
}) {
    const type = opts.type && ASSET_TYPES.has(opts.type) ? opts.type : 'character';
    // Store image URLs as the studio does: an array of { id, url } entries.
    const images = (opts.images ?? []).map((url, i) => ({ id: `img_${i}`, url }));
    const asset = await prisma.asset.create({
        data: {
            id: `asset_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
            userId: opts.userId,
            type,
            name: opts.name,
            description: opts.description ?? '',
            tags: (opts.tags ?? []) as any,
            images: images as any,
            primaryImageId: images[0]?.id ?? null,
            ...(opts.color ? { color: opts.color } : {}),
        },
        select: { id: true, type: true, name: true },
    });
    return asset;
}

export type DeleteResult = { kind: 'deleted'; id: string } | { kind: 'not_found' };

export async function deleteAsset(opts: { userId: string; id: string }): Promise<DeleteResult> {
    const found = await prisma.asset.findFirst({
        where: { id: opts.id, userId: opts.userId },
        select: { id: true },
    });
    if (!found) return { kind: 'not_found' };
    await prisma.asset.delete({ where: { id: found.id } });
    return { kind: 'deleted', id: found.id };
}

export async function listProjects(opts: { userId: string; limit?: number }) {
    const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
    const rows = await prisma.project.findMany({
        where: { userId: opts.userId },
        orderBy: { updatedAt: 'desc' },
        take: limit,
        select: {
            id: true,
            name: true,
            description: true,
            coverImage: true,
            color: true,
            updatedAt: true,
            _count: { select: { generations: true } },
        },
    });
    return {
        projects: rows.map((r) => ({
            id: r.id,
            name: r.name,
            description: r.description,
            coverImage: r.coverImage,
            color: r.color,
            generationCount: r._count.generations,
            updatedAt: r.updatedAt.toISOString(),
        })),
    };
}

export async function createProject(opts: {
    userId: string;
    name: string;
    description?: string;
    color?: string;
}) {
    const project = await prisma.project.create({
        data: {
            userId: opts.userId,
            name: opts.name,
            description: opts.description ?? null,
            color: opts.color ?? null,
        },
        select: { id: true, name: true },
    });
    return project;
}

export async function deleteProject(opts: { userId: string; id: string }): Promise<DeleteResult> {
    const found = await prisma.project.findFirst({
        where: { id: opts.id, userId: opts.userId },
        select: { id: true },
    });
    if (!found) return { kind: 'not_found' };
    // Detach generations first so we don't violate the FK, then delete.
    await prisma.generation.updateMany({ where: { projectId: found.id }, data: { projectId: null } });
    await prisma.project.delete({ where: { id: found.id } });
    return { kind: 'deleted', id: found.id };
}

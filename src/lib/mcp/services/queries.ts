/**
 * Read-only service helpers that the MCP tools (and only the MCP tools) call.
 * Each function takes a `userId` that's already been resolved from the bearer
 * token in /api/mcp; never call these with anything Clerk hasn't authenticated.
 */

import { prisma } from '@/lib/db';
import { PLAN_FEATURES, featureLabel, getUserPlan } from '@/lib/plans/features';

/** FlyPic has no credit balance: every model runs on the user's own provider keys. */
const BYOK_USAGE_NOTE =
    'FlyPic runs on your own AI provider keys, so usage is unlimited — there is no credit balance. Plans unlock features, not usage.';

const STOP_WORDS = new Set([
    'a', 'an', 'the', 'of', 'and', 'or', 'but', 'to', 'in', 'on', 'for',
    'with', 'show', 'me', 'my', 'past', 'recent', 'old', 'find', 'search',
    'images', 'image', 'photos', 'photo', 'pics', 'pic', 'please',
]);

function tokenize(q: string): string[] {
    return q
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
        .split(/\s+/)
        .map((t) => t.trim())
        .filter((t) => t.length > 1 && !STOP_WORDS.has(t))
        .slice(0, 6);
}

export interface GenerationSummary {
    id: string;
    prompt: string;
    imageUrl: string;
    type: string;
    model: string | null;
    aspectRatio: string | null;
    createdAt: string;
}

export async function listGenerations(opts: {
    userId: string;
    limit?: number;
    cursor?: string | null;
    mediaType?: 'image' | 'video' | null;
}): Promise<{ generations: GenerationSummary[]; nextCursor: string | null }> {
    const limit = Math.min(Math.max(opts.limit ?? 20, 1), 100);
    const where: Record<string, unknown> = { userId: opts.userId };
    if (opts.mediaType === 'image' || opts.mediaType === 'video') {
        where.type = opts.mediaType;
    }
    const rows = await prisma.generation.findMany({
        where: where as any,
        orderBy: { createdAt: 'desc' },
        take: limit + 1,
        ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
        select: {
            id: true,
            prompt: true,
            imageUrl: true,
            type: true,
            model: true,
            aspectRatio: true,
            createdAt: true,
        },
    });
    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, -1) : rows;
    return {
        generations: items.map((r) => ({
            id: r.id,
            prompt: r.prompt,
            imageUrl: r.imageUrl,
            type: r.type,
            model: r.model,
            aspectRatio: r.aspectRatio,
            createdAt: r.createdAt.toISOString(),
        })),
        nextCursor: hasMore ? items[items.length - 1]?.id ?? null : null,
    };
}

export async function searchGenerations(opts: {
    userId: string;
    query: string;
    limit?: number;
    mediaType?: 'image' | 'video' | null;
}): Promise<{ results: GenerationSummary[]; tokens: string[] }> {
    const limit = Math.min(Math.max(opts.limit ?? 12, 1), 40);
    const tokens = tokenize(opts.query);
    if (tokens.length === 0) return { results: [], tokens: [] };

    const where: Record<string, unknown> = {
        userId: opts.userId,
        OR: tokens.map((t) => ({ prompt: { contains: t, mode: 'insensitive' as const } })),
    };
    if (opts.mediaType === 'image' || opts.mediaType === 'video') {
        where.type = opts.mediaType;
    }

    const rows = await prisma.generation.findMany({
        where: where as any,
        orderBy: { createdAt: 'desc' },
        take: limit * 2,
        select: {
            id: true,
            prompt: true,
            imageUrl: true,
            type: true,
            model: true,
            aspectRatio: true,
            createdAt: true,
        },
    });
    const scored = rows.map((r) => {
        const p = (r.prompt || '').toLowerCase();
        let score = 0;
        for (const t of tokens) if (p.includes(t)) score += 2;
        return { row: r, score };
    });
    const results = scored
        .sort((a, b) => b.score - a.score)
        .slice(0, limit)
        .map(({ row: r }) => ({
            id: r.id,
            prompt: r.prompt,
            imageUrl: r.imageUrl,
            type: r.type,
            model: r.model,
            aspectRatio: r.aspectRatio,
            createdAt: r.createdAt.toISOString(),
        }));
    return { results, tokens };
}

export async function getGeneration(opts: { userId: string; id: string }) {
    const g = await prisma.generation.findFirst({
        where: { id: opts.id, userId: opts.userId },
        select: {
            id: true,
            prompt: true,
            imageUrl: true,
            originalUrl: true,
            type: true,
            model: true,
            aspectRatio: true,
            createdAt: true,
            creditsUsed: true,
            width: true,
            height: true,
            isPublic: true,
            quality: true,
        },
    });
    if (!g) return null;
    return {
        ...g,
        createdAt: g.createdAt.toISOString(),
    };
}

/**
 * Backs the `get_credits` MCP tool (name kept for existing clients). There is
 * no credit balance any more — reports the plan and the features it unlocks.
 */
export async function getCreditsBalance(userId: string) {
    const u = await prisma.user.findUnique({
        where: { id: userId },
        select: { subscriptionStatus: true, role: true, planId: true, planRenewalDate: true },
    });
    if (!u) throw new Error('User not found');
    return {
        usage: 'unlimited' as const,
        note: BYOK_USAGE_NOTE,
        plan: u.subscriptionStatus,
        features: PLAN_FEATURES[getUserPlan(u)].map(featureLabel),
        planId: u.planId,
        renewalDate: u.planRenewalDate ? u.planRenewalDate.toISOString() : null,
    };
}

/**
 * Enabled models, with each model's reference-image capability
 * (`acceptsReference` / `imageToImage` / `maxReferences` / `referenceRequired`)
 * so callers can pick a model that actually uses a reference photo. With a
 * `userId`, Higgsfield models discovered through the user's own key are listed too.
 */
export async function listModels(type?: 'image' | 'video' | 'text', opts: { userId?: string | null } = {}) {
    const where: Record<string, unknown> = { isActive: true };
    if (type) where.type = type;
    const models = await prisma.aiModel.findMany({
        where: where as any,
        orderBy: [{ isDefault: 'desc' }, { name: 'asc' }],
        select: {
            id: true,
            modelId: true,
            name: true,
            description: true,
            type: true,
            provider: true,
            isDefault: true,
            inputSchema: true,
        },
    });
    const { withHiggsfieldCatalog } = await import('@/lib/higgsfield-models');
    const { referenceCapabilityFields } = await import('@/lib/model-capabilities');
    const { withLocalModels } = await import('@/lib/local-provider/workers');
    const cloud = await withHiggsfieldCatalog(models, type ?? null, { userId: opts.userId });
    const all = await withLocalModels(cloud, type ?? null, { userId: opts.userId });
    const { videoInputFor } = await import('@/lib/video-input');
    const { videoLengthContract } = await import('@/lib/video-length');
    const { describeDuration, durationChoices } = await import('@/lib/video-duration');
    return all.map((row) => {
        const { id, modelId, name, description, type, provider, isDefault } = row;
        // `local` models run on the user's machine via FlyPic Desktop: free, no key,
        // ready only while a desktop worker is online (otherwise `hint` says to open it).
        if ('runsOn' in row && row.runsOn === 'desktop') {
            const { ready, readyReason, runsOn, badge, hint, keyRequired, creditCost, inputSchema } = row;
            return { id, modelId, name, description, type, provider, isDefault, ...referenceCapabilityFields(modelId, provider), ready, readyReason, runsOn, badge, hint, keyRequired, creditCost, inputSchema };
        }
        // Models that take a source/reference video (generate_video `videoUrl`).
        const video = videoInputFor(modelId);
        return {
            id, modelId, name, description, type, provider, isDefault,
            ...referenceCapabilityFields(modelId, provider),
            ...(video
                ? { videoInput: { mode: video.mode, maxDurationSec: video.maxDurationSec ?? null, minDurationSec: video.minDurationSec ?? null, combinedMaxSec: video.combinedMaxSec ?? null, maxSizeMb: video.maxSizeMb, formats: video.formats } }
                : {}),
            // generate_video `duration`: what it accepts (snapped/clamped to this on submit).
            ...(type === 'video' ? (() => {
                const c = videoLengthContract(row as { modelId: string; name?: string; inputSchema?: unknown });
                return c.spec ? { duration: { kind: c.spec.kind, accepts: describeDuration(c.spec), choices: durationChoices(c.spec) } } : {};
            })() : {}),
        };
    });
}

export async function listWorkflows(userId: string) {
    const [templates, visual] = await Promise.all([
        prisma.workflow.findMany({
            where: { enabled: true },
            select: {
                id: true,
                name: true,
                description: true,
                category: true,
                outputType: true,
                outputCount: true,
                inputs: {
                    select: {
                        fieldName: true,
                        fieldType: true,
                        label: true,
                        required: true,
                        options: true,
                        placeholder: true,
                    },
                },
            },
        }),
        prisma.visualWorkflow.findMany({
            where: { userId },
            orderBy: { updatedAt: 'desc' },
            select: {
                id: true,
                name: true,
                description: true,
                category: true,
                runCount: true,
                updatedAt: true,
                isPublic: true,
            },
            take: 50,
        }),
    ]);
    return {
        templates,
        visualWorkflows: visual.map((v) => ({ ...v, updatedAt: v.updatedAt.toISOString() })),
    };
}

export async function getUsageSummary(userId: string) {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const weekStart = new Date(todayStart);
    weekStart.setDate(weekStart.getDate() - 7);
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

    const [total, today, week, month, user] = await Promise.all([
        prisma.generation.count({ where: { userId } }),
        prisma.generation.count({ where: { userId, createdAt: { gte: todayStart } } }),
        prisma.generation.count({ where: { userId, createdAt: { gte: weekStart } } }),
        prisma.generation.count({ where: { userId, createdAt: { gte: monthStart } } }),
        prisma.user.findUnique({
            where: { id: userId },
            select: { subscriptionStatus: true },
        }),
    ]);

    return {
        usage: 'unlimited' as const,
        note: BYOK_USAGE_NOTE,
        plan: user?.subscriptionStatus ?? 'free',
        generations: {
            total,
            today,
            week,
            month,
        },
    };
}

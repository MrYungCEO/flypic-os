import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth/request-auth'; // Clerk session or FlyPic OAuth bearer (scoped)
import { prisma } from '@/lib/db';

function extractVariables(prompt: string): string[] {
    const matches = prompt.match(/\{\{(\w+)\}\}/g) || [];
    return [...new Set(matches.map(m => m.replace(/[{}]/g, '')))];
}

// GET - List templates with favorites and sorting
export async function GET(req: Request) {
    try {
        const { userId } = await auth();
        const { searchParams } = new URL(req.url);
        const search = searchParams.get('search') || '';
        const category = searchParams.get('category');
        const mine = searchParams.get('mine') === 'true';
        const favorites = searchParams.get('favorites') === 'true';
        const sort = searchParams.get('sort') || 'popular'; // popular, newest, most-used, most-liked
        const tag = searchParams.get('tag');
        const page = parseInt(searchParams.get('page') || '1');
        const limit = Math.min(parseInt(searchParams.get('limit') || '20'), 50);
        const skip = (page - 1) * limit;

        const where: any = {};

        if (favorites && userId) {
            where.favorites = { some: { userId } };
        } else if (mine && userId) {
            where.userId = userId;
        } else {
            where.OR = [
                { isPublic: true },
                ...(userId ? [{ userId }] : []),
            ];
        }

        if (category) where.category = category;
        if (tag) where.tags = { has: tag.toLowerCase() };

        if (search) {
            where.AND = [
                ...(where.AND || []),
                {
                    OR: [
                        { title: { contains: search, mode: 'insensitive' } },
                        { description: { contains: search, mode: 'insensitive' } },
                        { prompt: { contains: search, mode: 'insensitive' } },
                        { tags: { has: search.toLowerCase() } },
                    ],
                },
            ];
        }

        // Sort options
        const orderBy: any[] = sort === 'newest' ? [{ createdAt: 'desc' }]
            : sort === 'most-used' ? [{ useCount: 'desc' }, { createdAt: 'desc' }]
            : sort === 'most-liked' ? [{ likeCount: 'desc' }, { createdAt: 'desc' }]
            : [{ useCount: 'desc' }, { likeCount: 'desc' }, { createdAt: 'desc' }]; // popular

        const [templates, total] = await Promise.all([
            prisma.promptTemplate.findMany({
                where,
                orderBy,
                skip,
                take: limit,
                select: {
                    id: true,
                    userId: true,
                    title: true,
                    description: true,
                    prompt: true,
                    negativePrompt: true,
                    thumbnail: true,
                    variables: true,
                    category: true,
                    tags: true,
                    aspectRatio: true,
                    recommendedModel: true,
                    isPublic: true,
                    useCount: true,
                    likeCount: true,
                    createdAt: true,
                    user: { select: { displayName: true, avatarUrl: true } },
                    ...(userId ? { favorites: { where: { userId }, select: { id: true } } } : {}),
                },
            }),
            prisma.promptTemplate.count({ where }),
        ]);

        // Add isFavorited flag
        const templatesWithFav = templates.map((t: any) => ({
            ...t,
            isFavorited: t.favorites?.length > 0,
            favorites: undefined,
        }));

        return NextResponse.json({ templates: templatesWithFav, total, page, hasMore: skip + limit < total });
    } catch (error: any) {
        console.error('Prompt templates GET error:', error);
        return NextResponse.json({ error: error.message || 'Failed to fetch templates' }, { status: 500 });
    }
}

// POST - Create template
export async function POST(req: Request) {
    try {
        const { userId } = await auth();
        if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        const body = await req.json();

        // Handle favorite toggle
        if (body.action === 'favorite') {
            const { templateId } = body;
            if (!templateId) return NextResponse.json({ error: 'Template ID required' }, { status: 400 });

            const existing = await prisma.promptTemplateLike.findUnique({
                where: { userId_templateId: { userId, templateId } },
            });

            if (existing) {
                await prisma.promptTemplateLike.delete({ where: { id: existing.id } });
                await prisma.promptTemplate.update({ where: { id: templateId }, data: { likeCount: { decrement: 1 } } });
                return NextResponse.json({ success: true, favorited: false });
            } else {
                await prisma.promptTemplateLike.create({ data: { userId, templateId } });
                await prisma.promptTemplate.update({ where: { id: templateId }, data: { likeCount: { increment: 1 } } });
                return NextResponse.json({ success: true, favorited: true });
            }
        }

        const { title, description, prompt, negativePrompt, thumbnail, category, tags, aspectRatio, recommendedModel, isPublic } = body;

        if (!title?.trim() || !prompt?.trim()) {
            return NextResponse.json({ error: 'Title and prompt are required' }, { status: 400 });
        }

        const variables = extractVariables(prompt);

        const template = await prisma.promptTemplate.create({
            data: {
                userId,
                title: title.trim(),
                description: description?.trim() || null,
                prompt: prompt.trim(),
                negativePrompt: negativePrompt?.trim() || null,
                thumbnail: thumbnail || null,
                variables,
                category: category || 'general',
                tags: (tags || []).map((t: string) => t.toLowerCase().trim()),
                aspectRatio: aspectRatio || null,
                recommendedModel: recommendedModel || null,
                isPublic: isPublic ?? false,
            },
        });

        return NextResponse.json({ success: true, template });
    } catch (error: any) {
        console.error('Prompt templates POST error:', error);
        return NextResponse.json({ error: error.message || 'Failed to create template' }, { status: 500 });
    }
}

// PATCH - Update template
export async function PATCH(req: Request) {
    try {
        const { userId } = await auth();
        if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        const body = await req.json();
        const { id, ...updates } = body;

        if (!id) return NextResponse.json({ error: 'Template ID required' }, { status: 400 });

        const existing = await prisma.promptTemplate.findUnique({ where: { id } });
        if (!existing) return NextResponse.json({ error: 'Template not found' }, { status: 404 });
        if (existing.userId !== userId) return NextResponse.json({ error: 'Not your template' }, { status: 403 });

        if (updates.prompt) updates.variables = extractVariables(updates.prompt);
        if (updates.tags) updates.tags = updates.tags.map((t: string) => t.toLowerCase().trim());

        const template = await prisma.promptTemplate.update({ where: { id }, data: updates });
        return NextResponse.json({ success: true, template });
    } catch (error: any) {
        return NextResponse.json({ error: error.message || 'Failed to update template' }, { status: 500 });
    }
}

// DELETE - Delete template
export async function DELETE(req: Request) {
    try {
        const { userId } = await auth();
        if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        const { searchParams } = new URL(req.url);
        const id = searchParams.get('id');
        if (!id) return NextResponse.json({ error: 'Template ID required' }, { status: 400 });

        const existing = await prisma.promptTemplate.findUnique({ where: { id } });
        if (!existing) return NextResponse.json({ error: 'Template not found' }, { status: 404 });
        if (existing.userId !== userId) return NextResponse.json({ error: 'Not your template' }, { status: 403 });

        await prisma.promptTemplate.delete({ where: { id } });
        return NextResponse.json({ success: true });
    } catch (error: any) {
        return NextResponse.json({ error: error.message || 'Failed to delete template' }, { status: 500 });
    }
}

import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

// GET /api/templates - List public templates (with optional filters)
export async function GET(req: Request) {
    try {
        const { searchParams } = new URL(req.url);
        const category = searchParams.get('category');
        const search = searchParams.get('search');
        const mine = searchParams.get('mine') === 'true';
        const page = parseInt(searchParams.get('page') || '0');
        const limit = parseInt(searchParams.get('limit') || '20');

        const { userId } = await auth();

        // Build where clause
        const where: any = {};
        
        if (mine) {
            if (!userId) {
                return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
            }
            where.userId = userId;
        } else {
            where.isPublic = true;
        }

        if (category && category !== 'all') {
            where.category = category;
        }

        if (search) {
            where.OR = [
                { title: { contains: search, mode: 'insensitive' } },
                { description: { contains: search, mode: 'insensitive' } },
                { tags: { has: search } },
            ];
        }

        const [templates, total] = await Promise.all([
            prisma.workflowTemplate.findMany({
                where,
                include: {
                    user: {
                        select: { id: true, displayName: true, avatarUrl: true }
                    },
                    workflow: {
                        select: { id: true, name: true, nodes: true }
                    }
                },
                orderBy: [
                    { usageCount: 'desc' },
                    { createdAt: 'desc' }
                ],
                skip: page * limit,
                take: limit,
            }),
            prisma.workflowTemplate.count({ where })
        ]);

        return NextResponse.json({
            templates,
            total,
            page,
            limit,
            hasMore: (page + 1) * limit < total
        });
    } catch (error: any) {
        console.error('Failed to fetch templates:', error);
        return NextResponse.json({ error: 'Failed to fetch templates' }, { status: 500 });
    }
}

// POST /api/templates - Create a new template from a workflow
export async function POST(req: Request) {
    try {
        const { userId } = await auth();
        if (!userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const body = await req.json();
        const { workflowId, title, description, thumbnailUrl, thumbnailType, isPublic, category, tags } = body;

        if (!workflowId || !title) {
            return NextResponse.json({ error: 'workflowId and title are required' }, { status: 400 });
        }

        // Verify the user owns this workflow
        const workflow = await prisma.visualWorkflow.findFirst({
            where: { id: workflowId, userId }
        });

        if (!workflow) {
            return NextResponse.json({ error: 'Workflow not found or not owned by user' }, { status: 404 });
        }

        // Check if template already exists for this workflow
        const existing = await prisma.workflowTemplate.findFirst({
            where: { workflowId, userId }
        });

        if (existing) {
            return NextResponse.json({ error: 'Template already exists for this workflow', templateId: existing.id }, { status: 409 });
        }

        const template = await prisma.workflowTemplate.create({
            data: {
                userId,
                workflowId,
                title,
                description: description || '',
                thumbnailUrl: thumbnailUrl || null,
                thumbnailType: thumbnailType || 'image',
                isPublic: isPublic ?? false,
                category: category || 'general',
                tags: tags || [],
            },
            include: {
                user: { select: { id: true, displayName: true, avatarUrl: true } },
                workflow: { select: { id: true, name: true } }
            }
        });

        return NextResponse.json({ template });
    } catch (error: any) {
        console.error('Failed to create template:', error);
        return NextResponse.json({ error: 'Failed to create template' }, { status: 500 });
    }
}

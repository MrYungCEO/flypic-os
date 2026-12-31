import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSupportAdmin } from '@/lib/support/auth';

function toSlug(input: string) {
    return input
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '')
        .slice(0, 80);
}

export async function GET() {
    const { user, error } = await requireSupportAdmin();
    if (error || !user) return NextResponse.json({ error }, { status: error === 'Forbidden' ? 403 : 401 });

    const articles = await prisma.kbArticle.findMany({
        orderBy: [{ updatedAt: 'desc' }],
        include: { category: { select: { id: true, name: true, slug: true } } },
    });
    return NextResponse.json({ articles });
}

export async function POST(req: NextRequest) {
    const { user, error } = await requireSupportAdmin();
    if (error || !user) return NextResponse.json({ error }, { status: error === 'Forbidden' ? 403 : 401 });

    const body = await req.json().catch(() => ({}));
    const title = String(body.title || '').trim();
    const categoryId = String(body.categoryId || '');
    const bodyText = String(body.body || '').trim();
    if (!title || !categoryId || !bodyText) {
        return NextResponse.json({ error: 'title, categoryId, and body are required' }, { status: 400 });
    }

    const slug = String(body.slug || '').trim() || toSlug(title);

    const article = await prisma.kbArticle.create({
        data: {
            title,
            slug,
            categoryId,
            body: bodyText,
            excerpt: body.excerpt || null,
            tags: Array.isArray(body.tags) ? body.tags.map((t: any) => String(t).toLowerCase()) : [],
            isPublished: body.isPublished !== false,
            isFeatured: body.isFeatured === true,
            sortOrder: typeof body.sortOrder === 'number' ? body.sortOrder : 0,
            authorEmail: user.email,
        },
    });
    return NextResponse.json({ article }, { status: 201 });
}

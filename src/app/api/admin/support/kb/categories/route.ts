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
    const categories = await prisma.kbCategory.findMany({
        orderBy: { sortOrder: 'asc' },
        include: { _count: { select: { articles: true } } },
    });
    return NextResponse.json({ categories });
}

export async function POST(req: NextRequest) {
    const { user, error } = await requireSupportAdmin();
    if (error || !user) return NextResponse.json({ error }, { status: error === 'Forbidden' ? 403 : 401 });
    const body = await req.json().catch(() => ({}));
    const name = String(body.name || '').trim();
    if (!name) return NextResponse.json({ error: 'Name required' }, { status: 400 });

    const slug = String(body.slug || '').trim() || toSlug(name);
    const category = await prisma.kbCategory.create({
        data: {
            name,
            slug,
            description: body.description || null,
            icon: body.icon || null,
            sortOrder: typeof body.sortOrder === 'number' ? body.sortOrder : 0,
            isPublished: body.isPublished !== false,
        },
    });
    return NextResponse.json({ category }, { status: 201 });
}

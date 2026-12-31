import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

// ── Admin auth helper ────────────────────────────────────
async function requireAdmin() {
    const { userId } = await auth();
    if (!userId) return null;
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
    return user?.role === 'admin' ? userId : null;
}

// ══════════════════════════════════════════════════════════
// GET /api/admin/guided-tours — list all tours with steps
// ══════════════════════════════════════════════════════════

export async function GET() {
    const adminId = await requireAdmin();
    if (!adminId) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const tours = await prisma.guidedTour.findMany({
        include: { steps: { orderBy: { sortOrder: 'asc' } } },
        orderBy: [{ courseId: 'asc' }, { sortOrder: 'asc' }],
    });

    return NextResponse.json({ tours });
}

// ══════════════════════════════════════════════════════════
// POST /api/admin/guided-tours — create a new tour
// ══════════════════════════════════════════════════════════

export async function POST(req: NextRequest) {
    const adminId = await requireAdmin();
    if (!adminId) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const body = await req.json();
    const { name, description, courseId, stepId, targetPage, steps, isActive } = body;

    if (!name || !courseId || !stepId || !targetPage) {
        return NextResponse.json({ error: 'Missing required fields: name, courseId, stepId, targetPage' }, { status: 400 });
    }

    const tour = await prisma.guidedTour.create({
        data: {
            name,
            description: description || null,
            courseId,
            stepId,
            targetPage,
            isActive: isActive ?? true,
            createdBy: adminId,
            steps: steps?.length ? {
                create: steps.map((s: any, i: number) => ({
                    target: s.target,
                    title: s.title,
                    content: s.content,
                    placement: s.placement || 'bottom',
                    action: s.action || null,
                    spotlightPadding: s.spotlightPadding ?? null,
                    sortOrder: i,
                })),
            } : undefined,
        },
        include: { steps: { orderBy: { sortOrder: 'asc' } } },
    });

    return NextResponse.json({ tour }, { status: 201 });
}

// ══════════════════════════════════════════════════════════
// PUT /api/admin/guided-tours — update a tour
// ══════════════════════════════════════════════════════════

export async function PUT(req: NextRequest) {
    const adminId = await requireAdmin();
    if (!adminId) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const body = await req.json();
    const { id, name, description, courseId, stepId, targetPage, isActive, steps } = body;

    if (!id) return NextResponse.json({ error: 'Missing tour id' }, { status: 400 });

    // Update tour metadata
    const tour = await prisma.guidedTour.update({
        where: { id },
        data: {
            ...(name !== undefined && { name }),
            ...(description !== undefined && { description }),
            ...(courseId !== undefined && { courseId }),
            ...(stepId !== undefined && { stepId }),
            ...(targetPage !== undefined && { targetPage }),
            ...(isActive !== undefined && { isActive }),
        },
    });

    // Replace steps if provided
    if (steps) {
        await prisma.guidedTourStep.deleteMany({ where: { tourId: id } });
        await prisma.guidedTourStep.createMany({
            data: steps.map((s: any, i: number) => ({
                tourId: id,
                target: s.target,
                title: s.title,
                content: s.content,
                placement: s.placement || 'bottom',
                action: s.action || null,
                spotlightPadding: s.spotlightPadding ?? null,
                sortOrder: i,
            })),
        });
    }

    const updated = await prisma.guidedTour.findUnique({
        where: { id },
        include: { steps: { orderBy: { sortOrder: 'asc' } } },
    });

    return NextResponse.json({ tour: updated });
}

// ══════════════════════════════════════════════════════════
// DELETE /api/admin/guided-tours?id=xxx — delete a tour
// ══════════════════════════════════════════════════════════

export async function DELETE(req: NextRequest) {
    const adminId = await requireAdmin();
    if (!adminId) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const id = new URL(req.url).searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 });

    await prisma.guidedTour.delete({ where: { id } });
    return NextResponse.json({ success: true });
}

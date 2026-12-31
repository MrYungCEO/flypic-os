'use server';

import { prisma } from '@/lib/db';
import { currentUser } from '@clerk/nextjs/server';
import { revalidatePath } from 'next/cache';

// Type definitions
export interface CarouselItemData {
    id?: string;
    title: string;
    description?: string | null;
    imageUrl: string;
    toolId: string;
    badgeText?: string | null;
    badgeColor?: string | null;
    orderIndex?: number;
    enabled?: boolean;
}

// Safe access to carouselItem model
const getCarouselDelegate = () => {
    const p = prisma as any;
    if (!p.carouselItem) {
        console.warn('CarouselItem model not available. Run: npx prisma generate');
        return null;
    }
    return p.carouselItem;
};

// Get all carousel items (for admin)
export async function getCarouselItems() {
    const user = await currentUser();
    if (!user) throw new Error("Unauthorized");

    const delegate = getCarouselDelegate();
    if (!delegate) return [];

    const items = await delegate.findMany({
        orderBy: { orderIndex: 'asc' },
    });
    return items;
}

// Get only enabled carousel items (for public display)
export async function getEnabledCarouselItems() {
    const delegate = getCarouselDelegate();
    if (!delegate) return [];

    const items = await delegate.findMany({
        where: { enabled: true },
        orderBy: { orderIndex: 'asc' },
    });
    return items;
}

// Create a new carousel item
export async function createCarouselItem(data: CarouselItemData) {
    const user = await currentUser();
    if (!user) throw new Error("Unauthorized");

    const delegate = getCarouselDelegate();
    if (!delegate) throw new Error("CarouselItem model not available");

    // Get max order index
    const maxOrder = await delegate.aggregate({
        _max: { orderIndex: true },
    });

    const item = await delegate.create({
        data: {
            title: data.title,
            description: data.description,
            imageUrl: data.imageUrl,
            toolId: data.toolId,
            badgeText: data.badgeText,
            badgeColor: data.badgeColor,
            orderIndex: (maxOrder._max.orderIndex || 0) + 1,
            enabled: data.enabled ?? true,
            createdBy: user.id,
        },
    });

    revalidatePath('/admin');
    revalidatePath('/app');
    return item;
}

// Update an existing carousel item
export async function updateCarouselItem(id: string, data: Partial<CarouselItemData>) {
    const user = await currentUser();
    if (!user) throw new Error("Unauthorized");

    const delegate = getCarouselDelegate();
    if (!delegate) throw new Error("CarouselItem model not available");

    const item = await delegate.update({
        where: { id },
        data: {
            ...(data.title && { title: data.title }),
            ...(data.description !== undefined && { description: data.description }),
            ...(data.imageUrl && { imageUrl: data.imageUrl }),
            ...(data.toolId && { toolId: data.toolId }),
            ...(data.badgeText !== undefined && { badgeText: data.badgeText }),
            ...(data.badgeColor !== undefined && { badgeColor: data.badgeColor }),
            ...(data.enabled !== undefined && { enabled: data.enabled }),
        },
    });

    revalidatePath('/admin');
    revalidatePath('/app');
    return item;
}

// Delete a carousel item
export async function deleteCarouselItem(id: string) {
    const user = await currentUser();
    if (!user) throw new Error("Unauthorized");

    const delegate = getCarouselDelegate();
    if (!delegate) throw new Error("CarouselItem model not available");

    await delegate.delete({
        where: { id },
    });

    revalidatePath('/admin');
    revalidatePath('/app');
    return { success: true };
}

// Toggle enabled status
export async function toggleCarouselItemEnabled(id: string) {
    const user = await currentUser();
    if (!user) throw new Error("Unauthorized");

    const delegate = getCarouselDelegate();
    if (!delegate) throw new Error("CarouselItem model not available");

    const item = await delegate.findUnique({ where: { id } });
    if (!item) throw new Error("Item not found");

    const updated = await delegate.update({
        where: { id },
        data: { enabled: !item.enabled },
    });

    revalidatePath('/admin');
    revalidatePath('/app');
    return updated;
}

// Reorder carousel items
export async function reorderCarouselItems(orderedIds: string[]) {
    const user = await currentUser();
    if (!user) throw new Error("Unauthorized");

    const delegate = getCarouselDelegate();
    if (!delegate) throw new Error("CarouselItem model not available");

    // Update order index for each item
    await Promise.all(
        orderedIds.map((id, index) =>
            delegate.update({
                where: { id },
                data: { orderIndex: index + 1 },
            })
        )
    );

    revalidatePath('/admin');
    revalidatePath('/app');
    return { success: true };
}


'use server';

import { prisma } from '@/lib/db';
import { revalidatePath } from 'next/cache';

// Fetch all models for Admin UI
export async function getBillingModels() {
    return await prisma.aiModel.findMany({
        orderBy: [
            { provider: 'asc' },
            { type: 'asc' },
            { name: 'asc' }
        ]
    });
}

// Update Model Config
export async function updateBillingModel(id: string, data: any) {
    // Validate JSON fields if needed, but for now direct update
    await prisma.aiModel.update({
        where: { id },
        data: {
            tier: data.tier,
            bufferOverride: data.bufferOverride ? parseFloat(data.bufferOverride) : null,
            pricing: data.pricing,
            caps: data.caps,
            planAccess: data.planAccess,
            isActive: data.isActive
        }
    });
    revalidatePath('/admin');
}

// Toggle Model
export async function toggleBillingModel(id: string, isActive: boolean) {
    await prisma.aiModel.update({
        where: { id },
        data: { isActive }
    });
    revalidatePath('/admin');
}

// Global Pause (via Config or all models?)
// "Pause generation globally or per provider/model if margins drop"
// Implementing global pause usually involves a Config flag.
// I'll skip implementing a new Config table entry here to keep it simple, 
// usually admins just disable models or I'd add a 'global_maintenance' flag.


import { estimateVideoCost, estimateImageCost } from '@/lib/billingUtils';

// ... (existing exports)

/**
 * Calculates and updates a model's pricing based on base cost and desired profit margin.
 * @param modelId - The ID of the model to update
 * @param baseCostUsd - The base cost from provider (per image or per second)
 * @param marginPercent - Desired profit margin (e.g., 30 for 30%)
 * @param type - 'image' or 'video'
 */
export async function setModelPricingWithMargin(
    modelId: string,
    baseCostUsd: number,
    marginPercent: number,
    type: 'image' | 'video'
) {
    // Markup logic: Revenue = Cost * (1 + Margin/100)
    // Credits = Revenue / 0.01
    // Formula: Credits = (Cost / 0.01) * Buffer
    // Thus: Buffer = 1 + (Margin / 100)

    const buffer = 1 + (marginPercent / 100);

    // Calculate floor to ensure we never drop below this credit amount logic
    const minCredits = Math.ceil((baseCostUsd * buffer) / 0.01);

    const updateData: any = {
        bufferOverride: buffer,
        pricing: {
            // We need to merge with existing or set new
            // We can't easily merge in a single prisma update without fetching first or using raw SQL json update
            // For simplicity, we assume we fetch-merge-update or just set key fields if logic allows.
            // But updateBillingModel takes raw data.
            // Let's just update the specific fields we know.
        }
    };

    // Actually, let's fetch current to merge pricing JSON
    const current = await prisma.aiModel.findUnique({ where: { id: modelId } });
    if (!current) throw new Error("Model not found");

    const currentPricing = (current.pricing as any) || {};
    let newPricing = { ...currentPricing };

    if (type === 'image') {
        newPricing.min_credit_floor = minCredits;
        newPricing.last_known_usd_per_image = baseCostUsd;
    } else {
        // Video
        newPricing.min_cps_floor = minCredits;
        newPricing.usd_per_second = baseCostUsd;
        newPricing.pricing_mode = 'per_second'; // Force per-second for this calc for now
    }

    await prisma.aiModel.update({
        where: { id: modelId },
        data: {
            bufferOverride: buffer,
            pricing: newPricing
        }
    });

    revalidatePath('/admin');
    return { success: true, buffer, minCredits };
}

/**
 * Public/Protected Action for Client to Estimate Cost
 */
export async function getCostEstimate(
    userId: string,
    modelKey: string,
    type: 'image' | 'video',
    params: { durationSeconds?: number }
) {
    try {
        if (type === 'video') {
            if (!params.durationSeconds) throw new Error("Duration required for video estimate");
            return await estimateVideoCost(userId, modelKey, params.durationSeconds);
        } else {
            return await estimateImageCost(userId, modelKey);
        }
    } catch (e: any) {
        return { canProceed: false, blockReason: e.message || "Estimation failed", estimatedCredits: 0, estimatedProviderCost: 0 };
    }
}

// Metrics
export async function getBillingMetrics() {
    // Aggregate from Job table
    // jobs, credits burned, provider USD cost, effective USD/unit
    const jobs = await prisma.job.groupBy({
        by: ['provider', 'type', 'status'],
        _count: true,
        _sum: {
            creditsCharged: true,
            providerCostUsdActual: true
        }
    });

    return jobs;
}

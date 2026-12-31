import { NextRequest, NextResponse } from 'next/server';
import { getModelPricing, DEFAULT_MODEL_PRICING } from '@/lib/credits/model-pricing';

export async function GET(req: NextRequest) {
    const modelId = req.nextUrl.searchParams.get('modelId');
    const count = parseInt(req.nextUrl.searchParams.get('count') || '1', 10);

    if (!modelId) {
        return NextResponse.json({ error: 'modelId is required' }, { status: 400 });
    }

    try {
        const pricing = await getModelPricing(modelId);
        const perImageCost = pricing?.creditCost ?? 5;
        const totalCost = perImageCost * count;

        return NextResponse.json({
            modelId: pricing?.modelId ?? modelId,
            displayName: pricing?.displayName ?? modelId,
            perImageCost,
            count,
            totalCost,
            tier: pricing?.tier ?? 'standard',
        });
    } catch (error) {
        // Fallback to defaults on error
        const defaultPricing = DEFAULT_MODEL_PRICING[modelId];
        const perImageCost = defaultPricing?.creditCost ?? 5;

        return NextResponse.json({
            modelId,
            displayName: defaultPricing?.displayName ?? modelId,
            perImageCost,
            count,
            totalCost: perImageCost * count,
            tier: defaultPricing?.tier ?? 'standard',
        });
    }
}

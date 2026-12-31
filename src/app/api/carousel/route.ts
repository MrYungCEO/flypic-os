import { NextResponse } from 'next/server';
import { getEnabledCarouselItems } from '@/app/admin/carouselActions';

export async function GET() {
    try {
        const items = await getEnabledCarouselItems();
        return NextResponse.json({ items });
    } catch (error: any) {
        return NextResponse.json({ items: [] });
    }
}

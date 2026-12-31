import { list } from '@/lib/storage';
import { NextResponse } from 'next/server';

export const runtime = 'nodejs';

export async function GET() {
    try {
        // List blobs from the store. 
        // We limit to 50 to avoid fetching too many.
        // We can filter by prefix if needed, e.g., 'gallery-'
        const { blobs } = await list({ limit: 50 });

        // Filter for images just in case
        const images = blobs
            .filter(blob => blob.pathname.match(/\.(jpg|jpeg|png|webp|gif)$/i))
            .map(blob => blob.url);

        return NextResponse.json({ images });
    } catch (error) {
        console.error('Error fetching blobs:', error);
        // Return empty array on error so UI can fallback to placeholders
        return NextResponse.json({ images: [] });
    }
}

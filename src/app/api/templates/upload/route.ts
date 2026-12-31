import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { put } from '@/lib/storage';

// POST /api/templates/upload - Upload thumbnail for a template
export async function POST(req: Request) {
    try {
        const { userId } = await auth();
        if (!userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const formData = await req.formData();
        const file = formData.get('file') as File;
        const templateId = formData.get('templateId') as string;

        if (!file) {
            return NextResponse.json({ error: 'No file provided' }, { status: 400 });
        }

        // Validate file type
        const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm'];
        if (!allowedTypes.includes(file.type)) {
            return NextResponse.json({ error: 'Invalid file type. Allowed: jpg, png, webp, gif, mp4, webm' }, { status: 400 });
        }

        // Validate file size (50MB max for videos, 10MB for images)
        const maxSize = file.type.startsWith('video/') ? 50 * 1024 * 1024 : 10 * 1024 * 1024;
        if (file.size > maxSize) {
            return NextResponse.json({ error: `File too large. Max: ${maxSize / 1024 / 1024}MB` }, { status: 400 });
        }

        // Determine thumbnail type
        const thumbnailType = file.type.startsWith('video/') ? 'video' : 'image';

        // Upload to Vercel Blob
        const blob = await put(`templates/${userId}/${templateId || 'new'}-${Date.now()}.${file.name.split('.').pop()}`, file, {
            access: 'public',
        });

        return NextResponse.json({
            url: blob.url,
            thumbnailType,
            size: file.size,
        });
    } catch (error: any) {
        console.error('Failed to upload thumbnail:', error);
        return NextResponse.json({ error: 'Failed to upload thumbnail' }, { status: 500 });
    }
}

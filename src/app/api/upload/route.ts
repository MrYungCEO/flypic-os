import { put } from '@/lib/storage';
import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth/request-auth'; // Clerk session or FlyPic OAuth bearer (scoped)

export async function POST(request: Request): Promise<NextResponse> {
    try {
        // Check authentication
        const { userId } = await auth();
        if (!userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        // Get the file from form data
        const formData = await request.formData();
        const file = formData.get('file') as File | null;

        if (!file) {
            return NextResponse.json({ error: 'No file provided' }, { status: 400 });
        }

        // Validate file type (images and videos allowed)
        if (!file.type.startsWith('image/') && !file.type.startsWith('video/')) {
            return NextResponse.json({ error: 'Only image and video files are allowed' }, { status: 400 });
        }

        // Validate file size (images: 10MB, videos: 50MB)
        const maxSize = file.type.startsWith('video/') ? 50 * 1024 * 1024 : 10 * 1024 * 1024;
        if (file.size > maxSize) {
            return NextResponse.json({ error: `File size must be less than ${file.type.startsWith('video/') ? '50MB' : '10MB'}` }, { status: 400 });
        }

        // Generate a unique filename
        const timestamp = Date.now();
        const randomString = Math.random().toString(36).substring(2, 8);
        const extension = file.name.split('.').pop() || 'jpg';
        const filename = `uploads/${userId}/${timestamp}-${randomString}.${extension}`;

        // Upload to Vercel Blob
        const blob = await put(filename, file, {
            access: 'public',
        });

        return NextResponse.json({ url: blob.url });
    } catch (error) {
        console.error('Upload error:', error);
        return NextResponse.json(
            { error: 'Failed to upload file' },
            { status: 500 }
        );
    }
}

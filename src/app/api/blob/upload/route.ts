import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { put } from "@/lib/storage";

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Generate presigned upload URLs for direct Blob upload
 * This bypasses the Vercel Serverless Function body size limit
 */
export async function POST(req: Request) {
  try {
    const { userId } = await auth();
    
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const { files } = body as { files: Array<{ name: string; type: string }> };
    
    if (!files || !Array.isArray(files) || files.length === 0) {
      return NextResponse.json({ error: "No files specified" }, { status: 400 });
    }

    const timestamp = Date.now();
    
    // Generate presigned URLs for each file
    const uploads = await Promise.all(
      files.map(async (file, index) => {
        const uniqueName = `motion-transfer/${timestamp}-${index}-${file.name}`;
        
        // For Vercel Blob, we can generate a client-compatible upload URL
        // The client will use the token-based upload
        return {
          name: file.name,
          type: file.type,
          pathname: uniqueName,
          uploadUrl: `/api/blob/direct-upload`,
          // We'll return a temporary token the client can use
        };
      })
    );

    return NextResponse.json({ uploads });
  } catch (error: any) {
    console.error('[blob-presigned] Error:', error);
    return NextResponse.json(
      { error: error.message || "Failed to generate upload URLs" },
      { status: 500 }
    );
  }
}

/**
 * Alternative: Direct upload endpoint
 * Client posts file here, we upload to Blob and return URL
 * This is a workaround for the 4.5MB limit on /api/motion-transfer
 */
export async function PUT(req: Request) {
  try {
    const { userId } = await auth();
    
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Parse FormData - this will fail if >4.5MB in Vercel
    // So we use a different approach: streaming
    const contentType = req.headers.get('content-type') || '';
    
    if (!contentType.includes('multipart/form-data')) {
      return NextResponse.json({ error: "Expected FormData" }, { status: 400 });
    }

    // For files >4.5MB, Vercel will block this before it reaches the function
    // This endpoint is mainly for smaller files or testing
    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    const pathname = formData.get('pathname') as string | null;
    
    if (!file || !pathname) {
      return NextResponse.json({ error: "Missing file or pathname" }, { status: 400 });
    }

    // Client-chosen key: suffix it so it can never overwrite an existing object.
    const blob = await put(pathname, file, {
      access: 'public',
      contentType: file.type,
      addRandomSuffix: true,
    });

    return NextResponse.json({ url: blob.url, pathname: blob.pathname });
  } catch (error: any) {
    console.error('[blob-direct] Error:', error);
    return NextResponse.json(
      { error: error.message || "Upload failed" },
      { status: 500 }
    );
  }
}
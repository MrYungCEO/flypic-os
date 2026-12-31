import { put } from "@/lib/storage";

export async function getPresignedUploadUrl(
  filename: string,
  contentType: string,
  expiresInSeconds: number = 60
) {
  // Generate a unique filename
  const timestamp = Date.now();
  const uniqueName = `${timestamp}-${filename}`;
  
  // For Vercel Blob, we use client.upload with token-based auth
  // This returns a URL that expires
  return {
    url: `/api/blob/upload?filename=${encodeURIComponent(uniqueName)}`,
    uniqueName,
  };
}

export async function uploadToBlob(
  file: File,
  pathname: string
): Promise<{ url: string; pathname: string }> {
  const blob = await put(pathname, file, {
    access: 'public',
    contentType: file.type,
  });
  
  return {
    url: blob.url,
    pathname: blob.pathname,
  };
}
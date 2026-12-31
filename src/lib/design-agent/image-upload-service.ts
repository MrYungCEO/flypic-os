/**
 * Image Upload & Persistence Service
 * 
 * Handles uploading user images to Vercel Blob storage
 * and persisting references in the database for agent analysis.
 */

import { put } from '@/lib/storage';
import { prisma } from '@/lib/db';

export interface UploadedImage {
  id: string;
  url: string;
  pathname: string;
  contentType: string;
  uploadedAt: Date;
}

/**
 * Upload an image to Vercel Blob and save reference in database
 */
export async function uploadAndPersistImage(
  userId: string,
  imageBuffer: Buffer,
  filename: string,
  contentType: string = 'image/png'
): Promise<UploadedImage> {
  const timestamp = Date.now();
  const safeFilename = filename.replace(/[^a-zA-Z0-9.-]/g, '_');
  const pathname = `uploads/${userId}/${timestamp}-${safeFilename}`;

  // Upload to Vercel Blob
  const blob = await put(pathname, imageBuffer, {
    contentType,
    access: 'public',
  });

  // Persist reference in database
  const persisted = await prisma.userAttachment.create({
    data: {
      userId,
      url: blob.url,
      pathname,
      filename: safeFilename,
      contentType,
      type: 'image',
      status: 'active',
    },
  });

  return {
    id: persisted.id,
    url: persisted.url,
    pathname: persisted.pathname,
    contentType: persisted.contentType,
    uploadedAt: persisted.createdAt,
  };
}

/**
 * Get a user's uploaded images
 */
export async function getUserUploadedImages(
  userId: string,
  limit: number = 10
): Promise<UploadedImage[]> {
  const attachments = await prisma.userAttachment.findMany({
    where: { userId, type: 'image', status: 'active' },
    orderBy: { createdAt: 'desc' },
    take: limit,
  });

  return attachments.map((a) => ({
    id: a.id,
    url: a.url,
    pathname: a.pathname,
    contentType: a.contentType,
    uploadedAt: a.createdAt,
  }));
}

/**
 * Get a specific uploaded image by ID or URL
 */
export async function getUploadedImage(
  userId: string,
  imageIdOrUrl: string
): Promise<UploadedImage | null> {
  const attachment = await prisma.userAttachment.findFirst({
    where: {
      userId,
      OR: [{ id: imageIdOrUrl }, { url: imageIdOrUrl }],
      status: 'active',
    },
  });

  if (!attachment) return null;

  return {
    id: attachment.id,
    url: attachment.url,
    pathname: attachment.pathname,
    contentType: attachment.contentType,
    uploadedAt: attachment.createdAt,
  };
}

/**
 * Soft delete an uploaded image
 */
export async function deleteUploadedImage(
  userId: string,
  imageId: string
): Promise<boolean> {
  try {
    await prisma.userAttachment.updateMany({
      where: { id: imageId, userId },
      data: { status: 'deleted', deletedAt: new Date() },
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Extract base64 image data for analysis
 */
export async function getImageForAnalysis(url: string): Promise<{
  base64: string;
  mimeType: string;
} | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;

    const arrayBuffer = await response.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const base64 = buffer.toString('base64');
    const mimeType = response.headers.get('content-type') || 'image/png';

    return { base64, mimeType };
  } catch (error) {
    console.error('[ImageUpload] Failed to fetch image for analysis:', error);
    return null;
  }
}

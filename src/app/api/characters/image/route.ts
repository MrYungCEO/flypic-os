import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/request-auth"; // Clerk session or FlyPic OAuth bearer (scoped)
import { put, del, isStorageConfigured, isStorageUrl } from "@/lib/storage";
import { prisma } from "@/lib/db";
import type { CharacterImage } from "@/types/characters";

export const maxDuration = 60;

function generateImageId(): string {
  return `img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

async function uploadImageToBlob(
  imageData: string | ArrayBuffer | Blob,
  filename: string
): Promise<string> {
  if (!isStorageConfigured()) {
    throw new Error("Blob storage not configured");
  }

  let blob: Blob;
  if (typeof imageData === 'string') {
    if (imageData.startsWith('data:')) {
      const base64 = imageData.split(',')[1];
      const buffer = Buffer.from(base64, 'base64');
      blob = new Blob([buffer]);
    } else if (imageData.startsWith('http')) {
      const res = await fetch(imageData);
      blob = await res.blob();
    } else {
      throw new Error("Invalid image data format");
    }
  } else if (imageData instanceof Blob) {
    blob = imageData;
  } else {
    blob = new Blob([imageData]);
  }

  const result = await put(`characters/${filename}`, blob, { access: 'public' });
  return result.url;
}

export async function POST(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const formData = await req.formData();
    const characterId = formData.get('characterId') as string;
    const label = formData.get('label') as string | null;
    const isPrimary = formData.get('isPrimary') === 'true';
    const imageUrl = formData.get('imageUrl') as string | null;
    const imageFile = formData.get('image') as File | null;

    if (!characterId) {
      return NextResponse.json({ error: "Character ID required" }, { status: 400 });
    }

    if (!imageUrl && !imageFile) {
      return NextResponse.json({ error: "Image required" }, { status: 400 });
    }

    const row = await prisma.character.findFirst({ where: { id: characterId, userId } });
    if (!row) {
      return NextResponse.json({ error: "Character not found" }, { status: 404 });
    }

    let uploadedUrl: string;
    const imageId = generateImageId();
    const filename = `${userId}/${characterId}/${imageId}-${Date.now()}.jpg`;

    if (imageFile) {
      const arrayBuffer = await imageFile.arrayBuffer();
      uploadedUrl = await uploadImageToBlob(arrayBuffer, filename);
    } else if (imageUrl) {
      uploadedUrl = await uploadImageToBlob(imageUrl, filename);
    } else {
      return NextResponse.json({ error: "No image provided" }, { status: 400 });
    }

    const existingImages = (row.images as unknown as CharacterImage[]) || [];
    const newImage: CharacterImage = {
      id: imageId,
      url: uploadedUrl,
      label: label || undefined,
      isPrimary: isPrimary || existingImages.length === 0,
      uploadedAt: Date.now(),
    };

    if (newImage.isPrimary) {
      existingImages.forEach(img => img.isPrimary = false);
    }
    existingImages.push(newImage);

    const updated = await prisma.character.update({
      where: { id: characterId },
      data: {
        images: existingImages as any,
        primaryImageId: newImage.isPrimary ? newImage.id : row.primaryImageId,
      },
    });

    return NextResponse.json({
      success: true,
      image: newImage,
      character: updated,
    });
  } catch (error) {
    console.error("Add image error:", error);
    return NextResponse.json({
      error: error instanceof Error ? error.message : "Failed to add image"
    }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const characterId = searchParams.get('characterId');
    const imageId = searchParams.get('imageId');

    if (!characterId || !imageId) {
      return NextResponse.json({ error: "Character ID and Image ID required" }, { status: 400 });
    }

    const row = await prisma.character.findFirst({ where: { id: characterId, userId } });
    if (!row) {
      return NextResponse.json({ error: "Character not found" }, { status: 404 });
    }

    const images = (row.images as unknown as CharacterImage[]) || [];
    const imgIndex = images.findIndex(img => img.id === imageId);
    if (imgIndex === -1) {
      return NextResponse.json({ error: "Image not found" }, { status: 404 });
    }

    const imageUrlToDelete = images[imgIndex].url;
    const wasPrimary = images[imgIndex].isPrimary;
    images.splice(imgIndex, 1);

    let newPrimaryId = row.primaryImageId;
    if (wasPrimary && images.length > 0) {
      images[0].isPrimary = true;
      newPrimaryId = images[0].id;
    }

    const updated = await prisma.character.update({
      where: { id: characterId },
      data: { images: images as any, primaryImageId: newPrimaryId },
    });

    try {
      if (imageUrlToDelete && isStorageUrl(imageUrlToDelete)) {
        await del(imageUrlToDelete);
      }
    } catch (err) {
      console.warn("Failed to delete from blob storage:", err);
    }

    return NextResponse.json({ success: true, character: updated });
  } catch (error) {
    console.error("Delete image error:", error);
    return NextResponse.json({
      error: error instanceof Error ? error.message : "Failed to delete image"
    }, { status: 500 });
  }
}

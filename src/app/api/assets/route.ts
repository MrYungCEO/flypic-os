import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { put, del, isStorageConfigured } from "@/lib/storage";
import { prisma } from "@/lib/db";
import type {
  Asset,
  AssetImage,
  AssetType,
  CharacterAsset,
  LocationAsset,
  PropAsset,
} from "@/types/assets";
import { generateAssetId, generateImageId, getRandomColor } from "@/types/assets";

export const maxDuration = 60;

// Convert DB row to Asset type
function dbToAsset(row: any): Asset {
  const metadata = (row.metadata as unknown as Record<string, any>) || {};
  const base = {
    id: row.id,
    userId: row.userId,
    type: row.type as AssetType,
    name: row.name,
    description: row.description,
    tags: (row.tags as unknown as string[]) || [],
    images: (row.images as unknown as AssetImage[]) || [],
    primaryImageId: row.primaryImageId || undefined,
    color: row.color,
    isPinned: row.isPinned,
    createdAt: row.createdAt.getTime(),
    updatedAt: row.updatedAt.getTime(),
  };

  switch (row.type) {
    case 'character':
      return { ...base, type: 'character', appearance: metadata.appearance || '', personality: metadata.personality, outfit: metadata.outfit, pose: metadata.pose } as CharacterAsset;
    case 'location':
      return { ...base, type: 'location', environment: metadata.environment || '', lighting: metadata.lighting, timeOfDay: metadata.timeOfDay, weather: metadata.weather, style: metadata.style } as LocationAsset;
    case 'prop':
      return { ...base, type: 'prop', details: metadata.details || '', material: metadata.material, size: metadata.size, style: metadata.style } as PropAsset;
    default:
      return base as Asset;
  }
}

// Extract type-specific metadata from body
function extractMetadata(type: string, body: Record<string, any>): Record<string, any> {
  const meta: Record<string, any> = {};
  switch (type) {
    case 'character':
      if (body.appearance !== undefined) meta.appearance = body.appearance?.trim() || '';
      if (body.personality !== undefined) meta.personality = body.personality?.trim();
      if (body.outfit !== undefined) meta.outfit = body.outfit?.trim();
      if (body.pose !== undefined) meta.pose = body.pose?.trim();
      break;
    case 'location':
      if (body.environment !== undefined) meta.environment = body.environment?.trim() || '';
      if (body.lighting !== undefined) meta.lighting = body.lighting?.trim();
      if (body.timeOfDay !== undefined) meta.timeOfDay = body.timeOfDay?.trim();
      if (body.weather !== undefined) meta.weather = body.weather?.trim();
      if (body.style !== undefined) meta.style = body.style?.trim();
      break;
    case 'prop':
      if (body.details !== undefined) meta.details = body.details?.trim() || '';
      if (body.material !== undefined) meta.material = body.material?.trim();
      if (body.size !== undefined) meta.size = body.size?.trim();
      if (body.style !== undefined) meta.style = body.style?.trim();
      break;
  }
  return meta;
}

async function uploadImageToBlob(
  imageData: string | ArrayBuffer,
  folder: string,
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
  } else {
    blob = new Blob([imageData]);
  }

  const result = await put(`assets/${folder}/${filename}`, blob, { access: 'public' });
  return result.url;
}

// ═══════════════════════════════════════════════════════════════
// GET: List assets (optionally filtered by type)
// ═════��═════��═══════════════════════════════════════════════════

export async function GET(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const assetId = searchParams.get('id');
    const typeFilter = searchParams.get('type') as AssetType | null;
    const pinnedOnly = searchParams.get('pinned') === 'true';
    const search = searchParams.get('search')?.toLowerCase();

    if (assetId) {
      const row = await prisma.asset.findFirst({ where: { id: assetId, userId } });
      if (!row) {
        return NextResponse.json({ error: "Asset not found" }, { status: 404 });
      }
      return NextResponse.json({ success: true, asset: dbToAsset(row) });
    }

    const where: any = { userId };
    if (typeFilter) where.type = typeFilter;
    if (pinnedOnly) where.isPinned = true;

    let rows = await prisma.asset.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
    });

    let assets = rows.map(dbToAsset);

    if (search) {
      assets = assets.filter(a =>
        a.name.toLowerCase().includes(search) ||
        a.description.toLowerCase().includes(search) ||
        a.tags.some(t => t.toLowerCase().includes(search))
      );
    }

    return NextResponse.json({
      success: true,
      assets,
      total: assets.length,
    });
  } catch (error: any) {
    console.error("Assets GET error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

// ═══════════════════════════════════════════════════════════════
// POST: Create asset or add image
// ═���═══════════════════════════════════════════════════���═════════

export async function POST(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const contentType = req.headers.get('content-type') || '';
    let body: Record<string, any>;
    let imageFile: File | null = null;

    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      body = {
        action: formData.get('action') as string || 'create',
        type: formData.get('type') as AssetType,
        name: formData.get('name') as string,
        description: formData.get('description') as string,
        color: formData.get('color') as string,
        isPinned: formData.get('isPinned') === 'true',
        imageUrl: formData.get('imageUrl') as string,
        assetId: formData.get('assetId') as string,
        label: formData.get('label') as string,
        isPrimaryImage: formData.get('isPrimaryImage') === 'true',
        appearance: formData.get('appearance') as string,
        personality: formData.get('personality') as string,
        outfit: formData.get('outfit') as string,
        pose: formData.get('pose') as string,
        environment: formData.get('environment') as string,
        lighting: formData.get('lighting') as string,
        timeOfDay: formData.get('timeOfDay') as string,
        weather: formData.get('weather') as string,
        details: formData.get('details') as string,
        material: formData.get('material') as string,
        size: formData.get('size') as string,
        style: formData.get('style') as string,
      };
      const tagsStr = formData.get('tags') as string;
      if (tagsStr) {
        try { body.tags = JSON.parse(tagsStr); } catch { body.tags = tagsStr.split(',').map((t: string) => t.trim()).filter(Boolean); }
      }
      imageFile = formData.get('image') as File | null;
    } else {
      body = await req.json();
    }

    const { action = 'create' } = body;

    switch (action) {
      case 'create': {
        const { type, name, description, tags, color, isPinned, imageUrl } = body;

        if (!type || !['character', 'location', 'prop'].includes(type)) {
          return NextResponse.json({ error: "Valid type required (character, location, prop)" }, { status: 400 });
        }
        if (!name?.trim()) {
          return NextResponse.json({ error: "Name is required" }, { status: 400 });
        }

        const assetId = generateAssetId(type);
        const images: AssetImage[] = [];
        let primaryImageId: string | undefined;

        const imageSource = imageFile || imageUrl;
        if (imageSource) {
          try {
            const filename = `${assetId}-${Date.now()}.png`;
            let uploadedUrl: string;
            if (imageFile) {
              const arrayBuffer = await imageFile.arrayBuffer();
              uploadedUrl = await uploadImageToBlob(arrayBuffer, type, filename);
            } else {
              uploadedUrl = await uploadImageToBlob(imageUrl, type, filename);
            }
            const img: AssetImage = { id: generateImageId(), url: uploadedUrl, isPrimary: true, uploadedAt: Date.now() };
            images.push(img);
            primaryImageId = img.id;
          } catch (e) {
            console.warn("Failed to upload initial image:", e);
          }
        }

        const metadata = extractMetadata(type, body);

        const row = await prisma.asset.create({
          data: {
            id: assetId,
            userId,
            type,
            name: name.trim(),
            description: description?.trim() || '',
            tags: tags || [],
            images: images as any,
            primaryImageId: primaryImageId || null,
            color: color || getRandomColor(),
            isPinned: isPinned || false,
            metadata: metadata as any,
          },
        });

        return NextResponse.json({ success: true, asset: dbToAsset(row) });
      }

      case 'add_image': {
        const { assetId, imageUrl, label, isPrimaryImage } = body;

        const row = await prisma.asset.findFirst({ where: { id: assetId, userId } });
        if (!row) {
          return NextResponse.json({ error: "Asset not found" }, { status: 404 });
        }

        const imageSource = imageFile || imageUrl;
        if (!imageSource) {
          return NextResponse.json({ error: "Image required" }, { status: 400 });
        }

        const filename = `${assetId}-${Date.now()}.png`;
        let uploadedUrl: string;
        if (imageFile) {
          const arrayBuffer = await imageFile.arrayBuffer();
          uploadedUrl = await uploadImageToBlob(arrayBuffer, row.type, filename);
        } else {
          uploadedUrl = await uploadImageToBlob(imageUrl, row.type, filename);
        }

        const existingImages = (row.images as unknown as AssetImage[]) || [];
        const newImage: AssetImage = {
          id: generateImageId(),
          url: uploadedUrl,
          label: label?.trim(),
          isPrimary: isPrimaryImage || existingImages.length === 0,
          uploadedAt: Date.now(),
        };

        if (newImage.isPrimary) {
          existingImages.forEach(img => img.isPrimary = false);
        }
        existingImages.push(newImage);

        const updated = await prisma.asset.update({
          where: { id: assetId },
          data: {
            images: existingImages as any,
            primaryImageId: newImage.isPrimary ? newImage.id : row.primaryImageId,
          },
        });

        return NextResponse.json({ success: true, image: newImage, asset: dbToAsset(updated) });
      }

      case 'toggle_pin': {
        const { assetId } = body;
        const row = await prisma.asset.findFirst({ where: { id: assetId, userId } });
        if (!row) {
          return NextResponse.json({ error: "Asset not found" }, { status: 404 });
        }

        const updated = await prisma.asset.update({
          where: { id: assetId },
          data: { isPinned: !row.isPinned },
        });

        return NextResponse.json({ success: true, asset: dbToAsset(updated) });
      }

      default:
        return NextResponse.json({ error: "Invalid action" }, { status: 400 });
    }
  } catch (error: any) {
    console.error("Assets POST error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

// ════════════════════════════════════���══════════════════════════
// PATCH: Update asset
// ═════════════════════════════════════════════════════��═════════

export async function PATCH(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const { id } = body;

    if (!id) {
      return NextResponse.json({ error: "Asset ID required" }, { status: 400 });
    }

    const row = await prisma.asset.findFirst({ where: { id, userId } });
    if (!row) {
      return NextResponse.json({ error: "Asset not found" }, { status: 404 });
    }

    const data: any = {};
    if (body.name !== undefined) data.name = body.name.trim();
    if (body.description !== undefined) data.description = body.description.trim();
    if (body.tags !== undefined) data.tags = body.tags;
    if (body.color !== undefined) data.color = body.color;
    if (body.isPinned !== undefined) data.isPinned = body.isPinned;
    if (body.primaryImageId !== undefined) {
      data.primaryImageId = body.primaryImageId;
      const images = (row.images as unknown as AssetImage[]) || [];
      images.forEach(img => img.isPrimary = img.id === body.primaryImageId);
      data.images = images as any;
    }

    // Update type-specific metadata
    const existingMeta = (row.metadata as unknown as Record<string, any>) || {};
    const newMeta = extractMetadata(row.type, body);
    if (Object.keys(newMeta).length > 0) {
      data.metadata = { ...existingMeta, ...newMeta };
    }

    const updated = await prisma.asset.update({ where: { id }, data });

    return NextResponse.json({ success: true, asset: dbToAsset(updated) });
  } catch (error: any) {
    console.error("Assets PATCH error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

// ════════════════════════��══════════════════════════════════════
// DELETE: Delete asset or image
// ════════════��═══════════════════════════════���══════════════════

export async function DELETE(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const assetId = searchParams.get('id');
    const imageId = searchParams.get('imageId');

    if (!assetId) {
      return NextResponse.json({ error: "Asset ID required" }, { status: 400 });
    }

    const row = await prisma.asset.findFirst({ where: { id: assetId, userId } });
    if (!row) {
      return NextResponse.json({ error: "Asset not found" }, { status: 404 });
    }

    if (imageId) {
      const images = (row.images as unknown as AssetImage[]) || [];
      const imgIndex = images.findIndex(i => i.id === imageId);
      if (imgIndex === -1) {
        return NextResponse.json({ error: "Image not found" }, { status: 404 });
      }

      try { await del(images[imgIndex].url); } catch (e) { console.warn("Failed to delete image from blob:", e); }

      images.splice(imgIndex, 1);
      let newPrimaryId = row.primaryImageId;
      if (row.primaryImageId === imageId) {
        newPrimaryId = images[0]?.id || null;
        if (images[0]) images[0].isPrimary = true;
      }

      const updated = await prisma.asset.update({
        where: { id: assetId },
        data: { images: images as any, primaryImageId: newPrimaryId },
      });

      return NextResponse.json({ success: true, asset: dbToAsset(updated) });
    } else {
      const images = (row.images as unknown as AssetImage[]) || [];
      for (const img of images) {
        try { await del(img.url); } catch (e) { console.warn("Failed to delete image:", e); }
      }

      await prisma.asset.delete({ where: { id: assetId } });

      return NextResponse.json({ success: true, deleted: assetId });
    }
  } catch (error: any) {
    console.error("Assets DELETE error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/request-auth"; // Clerk session or FlyPic OAuth bearer (scoped)
import { put, del, isStorageConfigured } from "@/lib/storage";
import { prisma } from "@/lib/db";
import type { Character, CharacterImage } from "@/types/characters";

export const maxDuration = 60;

function generateCharacterId(): string {
  return `char-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function generateImageId(): string {
  return `img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

function getRandomColor(): string {
  const colors = ['#8B5CF6', '#EC4899', '#3B82F6', '#10B981', '#F59E0B', '#EF4444'];
  return colors[Math.floor(Math.random() * colors.length)];
}

// Convert DB row to Character type
function dbToCharacter(row: any): Character {
  return {
    id: row.id,
    userId: row.userId,
    name: row.name,
    description: row.description,
    appearance: row.appearance,
    personality: row.personality || undefined,
    tags: (row.tags as string[]) || [],
    images: (row.images as unknown as CharacterImage[]) || [],
    primaryImageId: row.primaryImageId || undefined,
    color: row.color,
    createdAt: row.createdAt.getTime(),
    updatedAt: row.updatedAt.getTime(),
  };
}

async function uploadImageToBlob(
  imageData: string | ArrayBuffer,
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

  const result = await put(`characters/${filename}`, blob, { access: 'public' });
  return result.url;
}

// ═══════════════════════════════════════════════════════════════
// GET: List all characters for user
// ═══════════════════════════════════════════════════════════════

export async function GET(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const characterId = searchParams.get('id');

    if (characterId) {
      const row = await prisma.character.findFirst({
        where: { id: characterId, userId },
      });
      if (!row) {
        return NextResponse.json({ error: "Character not found" }, { status: 404 });
      }
      return NextResponse.json({ success: true, character: dbToCharacter(row) });
    }

    const rows = await prisma.character.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });

    const characters = rows.map(dbToCharacter);

    return NextResponse.json({
      success: true,
      characters,
      total: characters.length,
    });
  } catch (error: any) {
    console.error("Characters GET error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

// ═══════════════════════════════════════════════════════════════
// POST: Create character or add image
// ═══════════════════════════════════════════════════════════════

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
        name: formData.get('name') as string,
        description: formData.get('description') as string,
        appearance: formData.get('appearance') as string,
        personality: formData.get('personality') as string,
        color: formData.get('color') as string,
        imageUrl: formData.get('imageUrl') as string,
        characterId: formData.get('characterId') as string,
        label: formData.get('label') as string,
        isPrimary: formData.get('isPrimary') === 'true',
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
        const { name, description, appearance, personality, tags, color, imageUrl } = body;
        if (!name?.trim()) {
          return NextResponse.json({ error: "Name is required" }, { status: 400 });
        }

        const charId = generateCharacterId();
        const images: CharacterImage[] = [];
        let primaryImageId: string | undefined;

        const imageSource = imageFile || imageUrl;
        if (imageSource) {
          try {
            const filename = `${charId}-${Date.now()}.png`;
            let uploadedUrl: string;
            if (imageFile) {
              const arrayBuffer = await imageFile.arrayBuffer();
              uploadedUrl = await uploadImageToBlob(arrayBuffer, filename);
            } else {
              uploadedUrl = await uploadImageToBlob(imageUrl, filename);
            }
            const img: CharacterImage = {
              id: generateImageId(),
              url: uploadedUrl,
              isPrimary: true,
              uploadedAt: Date.now(),
            };
            images.push(img);
            primaryImageId = img.id;
          } catch (e) {
            console.warn("Failed to upload initial image:", e);
          }
        }

        const row = await prisma.character.create({
          data: {
            id: charId,
            userId,
            name: name.trim(),
            description: description?.trim() || '',
            appearance: appearance?.trim() || '',
            personality: personality?.trim() || null,
            tags: tags || [],
            images: images as any,
            primaryImageId: primaryImageId || null,
            color: color || getRandomColor(),
          },
        });

        return NextResponse.json({ success: true, character: dbToCharacter(row) });
      }

      case 'add_image': {
        const { characterId, imageUrl, imageData, label, isPrimary } = body;

        const row = await prisma.character.findFirst({ where: { id: characterId, userId } });
        if (!row) {
          return NextResponse.json({ error: "Character not found" }, { status: 404 });
        }

        const imageSource = imageFile || imageUrl || imageData;
        if (!imageSource) {
          return NextResponse.json({ error: "Image URL or data required" }, { status: 400 });
        }

        const filename = `${characterId}-${Date.now()}.png`;
        let uploadedUrl: string;
        if (imageFile) {
          const arrayBuffer = await imageFile.arrayBuffer();
          uploadedUrl = await uploadImageToBlob(arrayBuffer, filename);
        } else {
          uploadedUrl = await uploadImageToBlob(imageSource as string, filename);
        }

        const existingImages = (row.images as unknown as CharacterImage[]) || [];
        const newImage: CharacterImage = {
          id: generateImageId(),
          url: uploadedUrl,
          label: label?.trim(),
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

        return NextResponse.json({ success: true, image: newImage, character: dbToCharacter(updated) });
      }

      case 'set_primary': {
        const { characterId, imageId } = body;

        const row = await prisma.character.findFirst({ where: { id: characterId, userId } });
        if (!row) {
          return NextResponse.json({ error: "Character not found" }, { status: 404 });
        }

        const images = (row.images as unknown as CharacterImage[]) || [];
        const image = images.find(i => i.id === imageId);
        if (!image) {
          return NextResponse.json({ error: "Image not found" }, { status: 404 });
        }

        images.forEach(img => img.isPrimary = img.id === imageId);

        const updated = await prisma.character.update({
          where: { id: characterId },
          data: { images: images as any, primaryImageId: imageId },
        });

        return NextResponse.json({ success: true, character: dbToCharacter(updated) });
      }

      default:
        return NextResponse.json({ error: "Invalid action" }, { status: 400 });
    }
  } catch (error: any) {
    console.error("Characters POST error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

// ═══════════════════════════════════════════════════════════════
// PATCH: Update character
// ═══════════════════════════════════════════════════════════════

export async function PATCH(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const { id, name, description, appearance, personality, tags, color, primaryImageId } = body;

    if (!id) {
      return NextResponse.json({ error: "Character ID required" }, { status: 400 });
    }

    const row = await prisma.character.findFirst({ where: { id, userId } });
    if (!row) {
      return NextResponse.json({ error: "Character not found" }, { status: 404 });
    }

    const data: any = {};
    if (name !== undefined) data.name = name.trim();
    if (description !== undefined) data.description = description.trim();
    if (appearance !== undefined) data.appearance = appearance.trim();
    if (personality !== undefined) data.personality = personality.trim() || null;
    if (tags !== undefined) data.tags = tags;
    if (color !== undefined) data.color = color;
    if (primaryImageId !== undefined) {
      data.primaryImageId = primaryImageId;
      const images = (row.images as unknown as CharacterImage[]) || [];
      images.forEach(img => img.isPrimary = img.id === primaryImageId);
      data.images = images as any;
    }

    const updated = await prisma.character.update({ where: { id }, data });

    return NextResponse.json({ success: true, character: dbToCharacter(updated) });
  } catch (error: any) {
    console.error("Characters PATCH error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

// ═══════════════════════════════════════════════════════════════
// DELETE: Delete character or image
// ═══════════════════════════════════════════════════════════════

export async function DELETE(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const characterId = searchParams.get('id');
    const imageId = searchParams.get('imageId');

    if (!characterId) {
      return NextResponse.json({ error: "Character ID required" }, { status: 400 });
    }

    const row = await prisma.character.findFirst({ where: { id: characterId, userId } });
    if (!row) {
      return NextResponse.json({ error: "Character not found" }, { status: 404 });
    }

    if (imageId) {
      const images = (row.images as unknown as CharacterImage[]) || [];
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

      const updated = await prisma.character.update({
        where: { id: characterId },
        data: { images: images as any, primaryImageId: newPrimaryId },
      });

      return NextResponse.json({ success: true, character: dbToCharacter(updated) });
    } else {
      const images = (row.images as unknown as CharacterImage[]) || [];
      for (const img of images) {
        try { await del(img.url); } catch (e) { console.warn("Failed to delete image:", e); }
      }

      await prisma.character.delete({ where: { id: characterId } });

      return NextResponse.json({ success: true, deleted: characterId });
    }
  } catch (error: any) {
    console.error("Characters DELETE error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from 'next/server';
import { currentUser } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';
import { put, del } from '@/lib/storage';

// Valid asset types
const VALID_ASSET_TYPES = ['logo', 'icon', 'pattern', 'photo'] as const;
type AssetType = typeof VALID_ASSET_TYPES[number];

/**
 * GET - List user's brand assets
 */
export async function GET(req: NextRequest) {
  try {
    const user = await currentUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const type = searchParams.get('type') as AssetType | null;
    const limit = parseInt(searchParams.get('limit') || '50');
    const offset = parseInt(searchParams.get('offset') || '0');

    // Get user's brand
    const brand = await prisma.userBrand.findUnique({
      where: { userId: user.id }
    });

    if (!brand) {
      return NextResponse.json({ 
        assets: [],
        total: 0,
        message: 'Set up your brand first to upload assets',
      });
    }

    // Build where clause
    const where: { brandId: string; type?: string } = { brandId: brand.id };
    if (type && VALID_ASSET_TYPES.includes(type)) {
      where.type = type;
    }

    // Get assets with pagination
    const [assets, total] = await Promise.all([
      prisma.brandAsset.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip: offset,
      }),
      prisma.brandAsset.count({ where }),
    ]);

    return NextResponse.json({ 
      assets,
      total,
      limit,
      offset,
      hasMore: offset + assets.length < total,
    });
  } catch (error) {
    console.error('Get assets error:', error);
    return NextResponse.json({ error: 'Failed to get assets' }, { status: 500 });
  }
}

/**
 * POST - Upload a new brand asset
 */
export async function POST(req: NextRequest) {
  try {
    const user = await currentUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Get user's brand (required to upload assets)
    const brand = await prisma.userBrand.findUnique({
      where: { userId: user.id }
    });

    if (!brand) {
      return NextResponse.json({ 
        error: 'Please set up your brand settings first' 
      }, { status: 400 });
    }

    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    const name = formData.get('name') as string | null;
    const type = formData.get('type') as AssetType | null;
    const tagsStr = formData.get('tags') as string | null;
    const metadata = formData.get('metadata') as string | null;

    // Validate required fields
    if (!file) {
      return NextResponse.json({ error: 'File is required' }, { status: 400 });
    }
    if (!name) {
      return NextResponse.json({ error: 'Name is required' }, { status: 400 });
    }
    if (!type || !VALID_ASSET_TYPES.includes(type)) {
      return NextResponse.json({ 
        error: `Type must be one of: ${VALID_ASSET_TYPES.join(', ')}` 
      }, { status: 400 });
    }

    // Validate file type
    const allowedTypes = ['image/png', 'image/jpeg', 'image/gif', 'image/svg+xml', 'image/webp'];
    if (!allowedTypes.includes(file.type)) {
      return NextResponse.json({ 
        error: 'Invalid file type. Allowed: PNG, JPEG, GIF, SVG, WebP' 
      }, { status: 400 });
    }

    // Upload to Vercel Blob
    const filename = `brand-assets/${user.id}/${Date.now()}-${file.name}`;
    const blob = await put(filename, file, {
      access: 'public',
      contentType: file.type,
    });

    // Parse tags
    const tags = tagsStr ? tagsStr.split(',').map(t => t.trim()).filter(Boolean) : [];

    // Parse metadata
    let parsedMetadata = null;
    if (metadata) {
      try {
        parsedMetadata = JSON.parse(metadata);
      } catch {
        // Ignore invalid JSON
      }
    }

    // Create asset record
    const asset = await prisma.brandAsset.create({
      data: {
        userId: user.id,
        brandId: brand.id,
        type,
        name,
        url: blob.url,
        thumbnailUrl: blob.url, // Could generate a thumbnail in the future
        tags,
        metadata: parsedMetadata,
      },
    });

    return NextResponse.json({ 
      asset,
      message: 'Asset uploaded successfully',
    });
  } catch (error) {
    console.error('Upload asset error:', error);
    return NextResponse.json({ error: 'Failed to upload asset' }, { status: 500 });
  }
}

/**
 * DELETE - Remove a brand asset
 */
export async function DELETE(req: NextRequest) {
  try {
    const user = await currentUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const assetId = searchParams.get('id');

    if (!assetId) {
      return NextResponse.json({ error: 'Asset ID is required' }, { status: 400 });
    }

    // Find the asset and verify ownership
    const asset = await prisma.brandAsset.findFirst({
      where: {
        id: assetId,
        userId: user.id,
      },
    });

    if (!asset) {
      return NextResponse.json({ error: 'Asset not found' }, { status: 404 });
    }

    // Delete from Vercel Blob
    try {
      await del(asset.url);
    } catch (blobError) {
      console.error('Failed to delete from blob storage:', blobError);
      // Continue with database deletion even if blob deletion fails
    }

    // Delete from database
    await prisma.brandAsset.delete({
      where: { id: assetId },
    });

    return NextResponse.json({ 
      deleted: true,
      message: 'Asset deleted successfully',
    });
  } catch (error) {
    console.error('Delete asset error:', error);
    return NextResponse.json({ error: 'Failed to delete asset' }, { status: 500 });
  }
}

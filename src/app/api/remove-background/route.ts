import { NextResponse } from "next/server";
import { resolveProviderKey } from "@/lib/byok/resolve";
import { providerSetupResponse } from "@/lib/byok/guard";
import { auth, currentUser } from "@/lib/auth/request-auth"; // Clerk session or FlyPic OAuth bearer (scoped)
import { prisma } from "@/lib/db";
import { put, isStorageConfigured } from "@/lib/storage";
import { errorResponse, FRIENDLY_ERRORS } from "@/lib/errors";

export const maxDuration = 300;

// Background removal model via Replicate
const BG_REMOVAL_MODEL = 'lucataco/remove-bg:95fcc2a26d3899c5c555c7a4c1f1db78837e9e4c1b8b4f0c7e3d1e6f8a9b2c3d';


export async function POST(req: Request) {
  try {
    const { userId } = await auth();
    const user = await currentUser();

    if (!userId || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const email = user.emailAddresses[0]?.emailAddress;
    if (!email) return NextResponse.json({ error: "Email required" }, { status: 400 });

    // Parse request body
    const body = await req.json();
    const { imageUrl, mode = 'remove', backgroundColor, backgroundImage } = body;

    if (!imageUrl) {
      return NextResponse.json({ error: "Image URL is required" }, { status: 400 });
    }

    // Validate mode
    if (!['remove', 'replace'].includes(mode)) {
      return NextResponse.json({ error: "Invalid mode. Must be 'remove' or 'replace'" }, { status: 400 });
    }

    // Pure BYOK: runs on the user's own Replicate key or not at all.
    const { key: apiKey, source: keySource } = await resolveProviderKey(userId, 'replicate');
    if (keySource !== 'byok') return providerSetupResponse('replicate');

    if (!apiKey) {
      console.error('[remove-background] missing upstream API token');
      return NextResponse.json({ error: FRIENDLY_ERRORS.serviceUnavailable }, { status: 503 });
    }

    // Fetch the source image
    const imageResponse = await fetch(imageUrl);
    if (!imageResponse.ok) {
      return NextResponse.json({ error: "Failed to fetch source image" }, { status: 400 });
    }
    const imageBlob = await imageResponse.blob();

    // Build input based on mode
    const input: any = {
      image: await blobToDataUrl(imageBlob),
    };

    // Background removal with optional replacement
    if (mode === 'replace' && backgroundColor) {
      // Use a model that supports background replacement
      input.background_color = backgroundColor;
    }

    // Call Replicate API
    const replicateResponse = await fetch("https://api.replicate.com/v1/predictions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "Prefer": "wait",
      },
      body: JSON.stringify({
        version: "fb8fadabc9a43fc5c6566af7ac70f55d74086b86294333c1bcf8a8d8b76bcda9", // remove-bg
        input,
      }),
    });

    if (!replicateResponse.ok) {
      const errText = await replicateResponse.text();
      return errorResponse(`upstream ${replicateResponse.status}: ${errText}`, { context: 'remove-background' });
    }

    const prediction = await replicateResponse.json();
    
    // Handle result
    let resultUrl = prediction.output;
    
    if (typeof resultUrl === 'object' && resultUrl !== null) {
      resultUrl = resultUrl.url || resultUrl;
    }
    
    if (!resultUrl || typeof resultUrl !== 'string') {
      // Try polling
      if (prediction.urls?.get) {
        resultUrl = await pollPrediction(prediction.urls.get, apiKey);
      }
    }

    if (!resultUrl || typeof resultUrl !== 'string') {
      return NextResponse.json({ error: "No processed image received" }, { status: 500 });
    }

    // Download result
    const resultResponse = await fetch(resultUrl);
    const resultBlob = await resultResponse.blob();
    const filename = `bg-remove-${userId}-${Date.now()}.png`;

    // Upload to Vercel Blob
    let finalImageUrl = resultUrl;
    if (isStorageConfigured()) {
      const blob = await put(filename, resultBlob, {
        access: 'public',
        contentType: 'image/png',
      });
      finalImageUrl = blob.url;
    }


    // Log the generation
    await prisma.generation.create({
      data: {
        userId: userId,
        prompt: mode === 'remove' ? 'Background removed' : `Background replaced with ${backgroundColor}`,
        imageUrl: finalImageUrl,
        type: 'image',
      },
    });

    return NextResponse.json({
      success: true,
      imageUrl: finalImageUrl,
      mode,
      creditsUsed: 0,
    });

  } catch (error: unknown) {
    return errorResponse(error, { context: 'remove-background' });
  }
}

// Alternative: Use fal.ai or other service for background removal
export async function PUT(req: Request) {
  try {
    const { userId } = await auth();
    const user = await currentUser();

    if (!userId || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const { imageUrl, service = 'fal' } = body;

    if (!imageUrl) {
      return NextResponse.json({ error: "Image URL is required" }, { status: 400 });
    }

    // Pure BYOK: runs on the user's own key for the chosen service or not at all.
    const serviceProvider = service === 'fal' ? 'fal' : 'replicate';
    const serviceKey = await resolveProviderKey(userId, serviceProvider);
    if (serviceKey.source !== 'byok') return providerSetupResponse(serviceProvider);

    if (service === 'fal') {
      // Get FAL API key
      const falKey = serviceKey.key;

      if (!falKey) {
        console.error('[remove-background:fal] missing upstream API token');
        return NextResponse.json({ error: FRIENDLY_ERRORS.serviceUnavailable }, { status: 503 });
      }

      // Call FAL API
      const response = await fetch("https://fal.run/fal-ai/image-alpha-matting", {
        method: "POST",
        headers: {
          "Authorization": `Key ${falKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          image_url: imageUrl,
        }),
      });

      if (!response.ok) {
        const errText = await response.text();
        return errorResponse(`upstream ${response.status}: ${errText}`, { context: 'remove-background:fal' });
      }

      const result = await response.json();
      const resultUrl = result.image?.url || result.image_url;

      if (!resultUrl) {
        return NextResponse.json({ error: "No image URL in response" }, { status: 500 });
      }

      // Download and upload to blob
      const imageRes = await fetch(resultUrl);
      const blob = await imageRes.blob();
      const filename = `bg-remove-fal-${userId}-${Date.now()}.png`;

      let finalImageUrl = resultUrl;
      if (isStorageConfigured()) {
        const uploaded = await put(filename, blob, {
          access: 'public',
          contentType: 'image/png',
        });
        finalImageUrl = uploaded.url;
      }


      await prisma.generation.create({
        data: {
          userId: userId,
          prompt: 'Background removed (FAL)',
          imageUrl: finalImageUrl,
          type: 'image',
        },
      });

      return NextResponse.json({
        success: true,
        imageUrl: finalImageUrl,
        creditsUsed: 0,
      });
    }

    return NextResponse.json({ error: "Unknown service" }, { status: 400 });

  } catch (error: unknown) {
    return errorResponse(error, { context: 'remove-background:put' });
  }
}

// Helper to poll for prediction result
async function pollPrediction(getUrl: string, apiKey: string, maxAttempts = 30): Promise<string> {
  let attempts = 0;
  
  while (attempts < maxAttempts) {
    const response = await fetch(getUrl, {
      headers: { "Authorization": `Bearer ${apiKey}` },
    });
    
    if (!response.ok) {
      throw new Error(`Poll failed: ${response.status}`);
    }
    
    const result = await response.json();
    
    if (result.status === 'succeeded' && result.output) {
      return typeof result.output === 'string' ? result.output : result.output.url;
    }
    
    if (result.status === 'failed') {
      throw new Error(result.error || 'Generation failed');
    }
    
    await new Promise(resolve => setTimeout(resolve, 1000));
    attempts++;
  }
  
  throw new Error('Timeout waiting for result');
}

// Convert blob to data URL
async function blobToDataUrl(blob: Blob): Promise<string> {
  const base64 = await blobToBase64(blob);
  const mimeType = blob.type || 'image/png';
  return `data:${mimeType};base64,${base64}`;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const base64 = (reader.result as string).split(',')[1];
      resolve(base64);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

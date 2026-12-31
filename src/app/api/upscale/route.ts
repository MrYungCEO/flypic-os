import { NextResponse } from "next/server";
import { resolveProviderKey } from "@/lib/byok/resolve";
import { providerSetupResponse } from "@/lib/byok/guard";
import { auth, currentUser } from "@/lib/auth/request-auth"; // Clerk session or FlyPic OAuth bearer (scoped)
import { prisma } from "@/lib/db";
import { put, isStorageConfigured } from "@/lib/storage";
import { chargeForGenerationByEmail } from '@/lib/credits/credit-service';
import { errorResponse, FRIENDLY_ERRORS } from '@/lib/errors';

export const maxDuration = 300;

const REPLICATE_API_BASE = 'https://api.replicate.com/v1';

// Real-ESRGAN - true super-resolution upscaler (not diffusion-based)
// https://replicate.com/nightmareai/real-esrgan
const UPSCALE_MODEL_VERSION = '42fed1c4974146d4d2414e2be2c5277c7fcf05fcc3a73abf41610695738c1d7b';

// Credit costs for different upscale factors
const UPSCALE_CREDIT_COSTS: Record<string, number> = {
  '2x': 2,
  '4x': 4,
  '8x': 8,
};


async function waitForPrediction(predictionId: string, token: string, maxWaitMs: number = 900000): Promise<any> {
  const startTime = Date.now();
  
  while (Date.now() - startTime < maxWaitMs) {
    const response = await fetch(`${REPLICATE_API_BASE}/predictions/${predictionId}`, {
      headers: { 'Authorization': `Bearer ${token}` },
    });
    
    if (!response.ok) {
      throw new Error(`Failed to check prediction status: ${response.status}`);
    }
    
    const prediction = await response.json();
    
    if (prediction.status === 'succeeded') {
      return prediction;
    }
    
    if (prediction.status === 'failed') {
      throw new Error(prediction.error || 'Prediction failed');
    }
    
    if (prediction.status === 'canceled') {
      throw new Error('Prediction was canceled');
    }
    
    await new Promise(resolve => setTimeout(resolve, 3000));
  }
  
  throw new Error('Prediction timed out');
}

export async function POST(req: Request) {
  try {
    const { userId } = await auth();
    const user = await currentUser();

    if (!userId || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const email = user.emailAddresses[0]?.emailAddress;
    if (!email) return NextResponse.json({ error: "Email required" }, { status: 400 });

    const body = await req.json();
    const { imageUrl, scale = '2x' } = body;

    if (!imageUrl) {
      return NextResponse.json({ error: "Image URL is required" }, { status: 400 });
    }

    if (!['2x', '4x', '8x'].includes(scale)) {
      return NextResponse.json({ error: "Invalid scale. Must be 2x, 4x, or 8x" }, { status: 400 });
    }

    const creditCost = UPSCALE_CREDIT_COSTS[scale];
    // Pure BYOK: runs on the user's own Replicate key or not at all.
    const { key: token, source: keySource } = await resolveProviderKey(userId, 'replicate');
    if (keySource !== 'byok') return providerSetupResponse('replicate');

    if (!token) {
      console.error('[upscale] missing upstream API token');
      return NextResponse.json({ error: FRIENDLY_ERRORS.serviceUnavailable }, { status: 503 });
    }

    const scaleNum = parseInt(scale.replace('x', ''));
    
    // Create prediction with version-based endpoint
    const response = await fetch(`${REPLICATE_API_BASE}/predictions`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json',
        'Prefer': 'wait',
      },
      body: JSON.stringify({
        version: UPSCALE_MODEL_VERSION,
        input: {
          image: imageUrl,
          scale: scaleNum,
          face_enhance: true,
        },
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      return errorResponse(`upstream ${response.status}: ${errorText}`, { context: 'upscale' });
    }

    const prediction = await response.json();
    const completedPrediction = await waitForPrediction(prediction.id, token);

    if (!completedPrediction.output) {
      throw new Error("No output received from model");
    }

    const resultUrl = Array.isArray(completedPrediction.output)
      ? completedPrediction.output[0]
      : completedPrediction.output;

    if (!resultUrl || typeof resultUrl !== 'string') {
      throw new Error("No upscaled image received");
    }

    // Download the upscaled image
    const upscaledResponse = await fetch(resultUrl);
    if (!upscaledResponse.ok) {
      throw new Error(`Failed to download result: ${upscaledResponse.status}`);
    }
    const upscaledBlob = await upscaledResponse.blob();
    const filename = `upscaled-${scale}-${userId}-${Date.now()}.png`;

    // Upload to Vercel Blob
    let finalImageUrl = resultUrl;
    if (isStorageConfigured()) {
      const blob = await put(filename, upscaledBlob, {
        access: 'public',
        contentType: 'image/png',
      });
      finalImageUrl = blob.url;
    }

    // Usage log only — nothing is charged.
    await chargeForGenerationByEmail(email, creditCost, { 
      type: 'upscale', 
      scale,
      model: 'real-esrgan',
      inputImage: imageUrl,
      keySource,
    }, userId);

    // Log to database
    await prisma.generation.create({
      data: {
        userId,
        prompt: `Upscaled ${scale}`,
        imageUrl: finalImageUrl,
        type: "upscale",
      },
    });

    return NextResponse.json({
      success: true,
      url: finalImageUrl,
      scale,
      creditsUsed: 0,
    });

  } catch (error: unknown) {
    return errorResponse(error, { context: 'upscale' });
  }
}

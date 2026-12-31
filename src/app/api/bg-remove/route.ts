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

// Background removal - https://replicate.com/lucataco/remove-bg
const BG_REMOVE_MODEL_VERSION = '95fcc2a26d3899cd6c2691c900465aaeff466285a65c14638cc5f36f34befaf1';

// Credit cost for background removal
const BG_REMOVE_CREDIT_COST = 3;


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
    const { imageUrl } = body;

    if (!imageUrl) {
      return NextResponse.json({ error: "Image URL is required" }, { status: 400 });
    }

    // Pure BYOK: runs on the user's own Replicate key or not at all.
    const { key: token, source: keySource } = await resolveProviderKey(userId, 'replicate');
    if (keySource !== 'byok') return providerSetupResponse('replicate');

    if (!token) {
      console.error('[bg-remove] missing upstream API token');
      return NextResponse.json({ error: FRIENDLY_ERRORS.serviceUnavailable }, { status: 503 });
    }

    // Create prediction with version-based endpoint
    const response = await fetch(`${REPLICATE_API_BASE}/predictions`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json',
        'Prefer': 'wait',
      },
      body: JSON.stringify({
        version: BG_REMOVE_MODEL_VERSION,
        input: {
          image: imageUrl,
        },
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      return errorResponse(`upstream ${response.status}: ${errorText}`, { context: 'bg-remove' });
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
      throw new Error("No processed image received");
    }

    // Download the processed image
    const processedResponse = await fetch(resultUrl);
    if (!processedResponse.ok) {
      throw new Error(`Failed to download result: ${processedResponse.status}`);
    }
    const processedBlob = await processedResponse.blob();
    const filename = `bgremove-${userId}-${Date.now()}.png`;

    // Upload to Vercel Blob
    let finalImageUrl = resultUrl;
    if (isStorageConfigured()) {
      const blob = await put(filename, processedBlob, {
        access: 'public',
        contentType: 'image/png',
      });
      finalImageUrl = blob.url;
    }

    // Usage log only — nothing is charged.
    await chargeForGenerationByEmail(email, BG_REMOVE_CREDIT_COST, { 
      type: 'bgremove', 
      model: 'remove-bg',
      inputImage: imageUrl,
      keySource,
    }, userId);

    // Log to database
    await prisma.generation.create({
      data: {
        userId,
        prompt: "Background removed",
        imageUrl: finalImageUrl,
        type: "bgremove",
      },
    });

    return NextResponse.json({
      success: true,
      url: finalImageUrl,
      creditsUsed: 0,
    });

  } catch (error: unknown) {
    return errorResponse(error, { context: 'bg-remove' });
  }
}

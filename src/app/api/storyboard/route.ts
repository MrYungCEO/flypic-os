import { NextResponse } from "next/server";
import { resolveProviderKey } from "@/lib/byok/resolve";
import { resolveJobKeySource } from "@/lib/byok/job-source";
import { providerSetupResponse } from "@/lib/byok/guard";
import { auth, currentUser } from "@clerk/nextjs/server";
import { prisma } from "@/lib/db";
import { put, isStorageConfigured } from "@/lib/storage";
import { createPrediction, waitForPrediction, getReplicateToken } from "@/lib/replicate";
import { errorResponse, FRIENDLY_ERRORS } from "@/lib/errors";
import type {
  StoryboardProject,
  StoryboardScene,
  Platform,
  PLATFORM_PRESETS,
} from "@/types/storyboard";

export const maxDuration = 300;

// OpenRouter key: the user's own (BYOK) if present, else the platform key
// (env, then admin Config).
async function getApiKey(userId: string) {
  return resolveProviderKey(userId, 'openrouter');
}

// OpenRouter request helper
async function callOpenRouter(
  apiKey: string,
  body: any,
  timeout = 120000
): Promise<any> {
  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "HTTP-Referer": process.env.NEXT_PUBLIC_SITE_URL || "https://flypic.app",
      "X-Title": "FlyPic Storyboard Studio",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeout),
  });

  if (!response.ok) {
    const errText = await response.text();
    // Keep the raw body in the thrown message for our logs + the sanitizer to
    // classify (e.g. quota/rate-limit), but never surface it to the user.
    throw new Error(`upstream ${response.status}: ${errText}`);
  }

  return response.json();
}

// ═══════════════════════════════════════════════════════════════
// ACTION: Generate Script
// ═══════════════════════════════════════════════════════════════

async function generateScript(
  apiKey: string,
  prompt: string,
  platform: Platform,
  targetDuration: number,
  style?: string,
  tone?: string
): Promise<{ script: string; estimatedDuration: number }> {
  const systemPrompt = `You are an elite viral content writer who creates scripts that get millions of views.

YOUR MISSION: Write a ${targetDuration}-minute ${platform} script that hooks viewers in 3 seconds and keeps them glued until the end.

CRITICAL RULES - FOLLOW EXACTLY:
1. OUTPUT ONLY THE SPOKEN NARRATION TEXT - Nothing else
2. NO scene markers, headers, timestamps, or annotations
3. NO "Visual:", "Scene:", "Duration:", or any formatting tags
4. NO asterisks, brackets, or markdown formatting
5. NO stage directions or production notes
6. Just pure, spoken words that will be read aloud

VIRAL SCRIPT STRUCTURE:
- HOOK (0-3 sec): Start with a pattern interrupt. Question, shocking fact, or bold claim
- TENSION (next 30%): Build curiosity, create stakes, make them NEED to know
- VALUE (middle 40%): Deliver insights with energy, use power words
- PAYOFF (final 30%): Reward attention, end with a memorable mic-drop moment

VOICE STYLE:
${tone === "professional" ? "Authoritative but accessible. Like a TED talk speaker." : 
  tone === "casual" ? "Like talking to a friend. Relatable, warm, real." :
  tone === "dramatic" ? "High energy. Intense. Storytelling with stakes." :
  "Conversational but punchy. Like a top creator on ${platform}."}

PACING TECHNIQUES:
- Short punchy sentences for impact
- Longer flowing sentences to build momentum  
- Strategic pauses marked by new paragraphs
- Callbacks to earlier points for satisfaction
- Questions to create mental engagement

MAKE IT VIRAL BY:
- Triggering emotions (curiosity, surprise, fear, hope, anger, joy)
- Creating "wait, what?" moments
- Making viewers feel smarter for watching
- Ending segments with mini-cliffhangers
- Using "you" language - make it personal

Write in a way that sounds AMAZING when spoken aloud. Natural rhythm. Conversational flow. 
Every sentence should earn its place. Cut the filler.`;

  const data = await callOpenRouter(apiKey, {
    model: "google/gemini-2.0-flash-001",
    messages: [
      { role: "system", content: systemPrompt },
      {
        role: "user",
        content: `Topic: ${prompt}

Write the complete spoken narration for a ${targetDuration}-minute ${platform} video. 
Remember: Output ONLY the words to be spoken. No formatting, no annotations, no scene markers.
Start immediately with the hook - the first words the viewer hears.`,
      },
    ],
    max_tokens: 8000,
    temperature: 0.85,
  }, 180000); // 3 minute timeout for script generation

  const script = data.choices?.[0]?.message?.content || "";
  return {
    script,
    estimatedDuration: targetDuration,
  };
}

// ═══════════════════════════════════════════════════════════════
// ACTION: Split Script to Scenes
// ═══════════════════════════════════════════════════════════════

async function splitScriptToScenes(
  apiKey: string,
  script: string,
  platform: Platform,
  targetDuration: number,
  imageStyle: string
): Promise<Omit<StoryboardScene, "id" | "projectId" | "imageUrl" | "thumbnailUrl" | "imageStatus">[]> {
  const systemPrompt = `You are an AI director breaking down a script into visual scenes.
For each scene, create a detailed image generation prompt.

Output JSON array with this structure:
[
  {
    "index": 0,
    "title": "Scene title",
    "description": "Brief scene description",
    "dialogue": "Any dialogue in scene",
    "voiceover": "Narration text",
    "durationSeconds": 5,
    "imagePrompt": "Detailed prompt for image generation: subject, action, lighting, mood, camera angle, style"
  }
]

Image prompts should be highly detailed and include:
- Main subject and their action/pose
- Environment/setting details
- Lighting (golden hour, dramatic, soft, etc.)
- Camera angle (wide shot, close-up, aerial, etc.)
- Mood/atmosphere
- Style: ${imageStyle}, 8K, cinematic

Platform: ${platform}
Target duration: ${targetDuration} minutes`;

  const data = await callOpenRouter(apiKey, {
    model: "google/gemini-2.0-flash-001",
    messages: [
      { role: "system", content: systemPrompt },
      {
        role: "user",
        content: `Break down this script into scenes with detailed image prompts:\n\n${script}`,
      },
    ],
    response_format: { type: "json_object" },
    max_tokens: 8000,
    temperature: 0.7,
  }, 180000); // 3 minute timeout for scene splitting

  const content = data.choices?.[0]?.message?.content || "[]";
  
  try {
    const parsed = JSON.parse(content);
    const scenes = Array.isArray(parsed) ? parsed : (parsed.scenes || []);
    return scenes.map((s: any, i: number) => ({
      index: s.index ?? i,
      title: s.title || `Scene ${i + 1}`,
      description: s.description || "",
      dialogue: s.dialogue,
      voiceover: s.voiceover,
      durationSeconds: s.durationSeconds || 5,
      imagePrompt: s.imagePrompt || s.description,
    }));
  } catch (e) {
    console.error("Failed to parse scenes JSON:", e);
    throw new Error("Failed to parse scene breakdown");
  }
}

// ═══════════════════════════════════════════════════════════════
// ACTION: Generate Scene Image (Multi-Provider Support)
// ═══════════════════════════════════════════════════════════════

function getImageDimensions(aspectRatio: string): { width: number; height: number } {
  switch (aspectRatio) {
    case "9:16": return { width: 768, height: 1344 };
    case "1:1": return { width: 1024, height: 1024 };
    case "4:3": return { width: 1184, height: 864 };
    default: return { width: 1344, height: 768 }; // 16:9
  }
}

// Generate via OpenRouter (Gemini models)
async function generateImageOpenRouter(
  apiKey: string,
  modelId: string,
  prompt: string,
  style: string,
  aspectRatio: string,
  referenceImages?: string[]
): Promise<string> {
  const { width, height } = getImageDimensions(aspectRatio);
  
  const enhancedPrompt = `${prompt}

Style: ${style}, ultra high quality, 8K resolution, cinematic lighting, professional photography`;

  const content: any[] = [];
  if (referenceImages?.length) {
    referenceImages.forEach((imgUrl) => {
      content.push({ type: "image_url", image_url: { url: imgUrl } });
    });
  }
  content.push({ type: "text", text: enhancedPrompt });

  const data = await callOpenRouter(apiKey, {
    model: modelId,
    messages: [{ role: "user", content: content.length === 1 ? enhancedPrompt : content }],
    modalities: ["image", "text"],
    width,
    height,
  }, 180000);

  const imageUrl = data.choices?.[0]?.message?.images?.[0]?.image_url?.url;
  if (!imageUrl) throw new Error("No image generated from OpenRouter");
  
  return imageUrl;
}

// Generate via Replicate (FLUX, SDXL, etc.)
async function generateImageReplicate(
  modelId: string,
  prompt: string,
  style: string,
  aspectRatio: string,
  userId?: string
): Promise<string> {
  const { width, height } = getImageDimensions(aspectRatio);
  
  const enhancedPrompt = `${prompt}, ${style} style, ultra high quality, professional`;

  // Parse model ID (format: "owner/name" or "owner/name:version")
  const [ownerAndName, version] = modelId.split(':');
  const [owner, name] = ownerAndName.split('/');
  
  if (!owner || !name) {
    throw new Error(`Invalid Replicate model ID: ${modelId}`);
  }

  // Build input based on common parameters
  const input: Record<string, any> = {
    prompt: enhancedPrompt,
    width,
    height,
    num_outputs: 1,
  };

  // Model-specific adjustments
  if (modelId.includes('flux')) {
    input.aspect_ratio = aspectRatio.replace(':', ':');
    delete input.width;
    delete input.height;
  }

  const prediction = await createPrediction(owner, name, input, version, userId);
  const completed = await waitForPrediction(prediction.id, 300000, undefined, userId); // 5 min timeout

  let imageUrl: string;
  if (typeof completed.output === 'string') {
    imageUrl = completed.output;
  } else if (Array.isArray(completed.output)) {
    imageUrl = completed.output[0];
  } else {
    throw new Error('Unexpected output format from Replicate');
  }

  return imageUrl;
}

// Main image generation function
async function generateSceneImage(
  apiKey: string,
  prompt: string,
  style: string,
  aspectRatio: string,
  modelId?: string,
  referenceImages?: string[],
  userId?: string
): Promise<{ imageUrl: string; modelUsed: string }> {
  // Default to Gemini if no model specified
  const model = modelId || "google/gemini-3-pro-image-preview";
  
  // Get model info from database to determine provider
  let provider = "openrouter"; // default
  try {
    const modelInfo = await prisma.aiModel.findUnique({
      where: { modelId: model },
      select: { provider: true }
    });
    if (modelInfo?.provider) {
      provider = modelInfo.provider;
    }
  } catch (e) {
    // If DB fails, infer from model ID
    if (model.includes('black-forest-labs') || model.includes('stability-ai') || 
        model.includes('ideogram') || model.includes('recraft') || model.includes('playground')) {
      provider = "replicate";
    }
  }

  let imageUrl: string;
  
  if (provider === "replicate") {
    imageUrl = await generateImageReplicate(model, prompt, style, aspectRatio, userId);
  } else {
    imageUrl = await generateImageOpenRouter(apiKey, model, prompt, style, aspectRatio, referenceImages);
  }

  // Upload to Vercel Blob if configured
  let finalUrl = imageUrl;
  if (isStorageConfigured()) {
    try {
      const imageRes = await fetch(imageUrl);
      const imageBlob = await imageRes.blob();
      const filename = `storyboard-${Date.now()}.png`;
      const blob = await put(filename, imageBlob, { access: "public" });
      finalUrl = blob.url;
    } catch (e) {
      console.error("Blob upload failed, using original URL:", e);
    }
  }

  return { imageUrl: finalUrl, modelUsed: model };
}

// ═══════════════════════════════════════════════════════════════
// MAIN API HANDLER
// ═══════════════════════════════════════════════════════════════

export async function POST(req: Request) {
  try {
    const { userId } = await auth();
    const user = await currentUser();

    if (!userId || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const openRouterKey = await getApiKey(userId);
    const apiKey = openRouterKey.key;
    // Pure BYOK: storyboard text steps run on the user's own OpenRouter key.
    if (openRouterKey.source !== 'byok' || !apiKey) {
      return providerSetupResponse('openrouter');
    }

    const body = await req.json();
    const { action } = body;

    switch (action) {
      case "generate_script": {
        const { prompt, platform, targetDuration, style, tone } = body;
        
        if (!prompt) {
          return NextResponse.json({ error: "Prompt required" }, { status: 400 });
        }

        const result = await generateScript(
          apiKey,
          prompt,
          platform || "youtube",
          targetDuration || 5,
          style,
          tone
        );


        return NextResponse.json({ success: true, ...result });
      }

      case "split_scenes": {
        const { script, platform, targetDuration, imageStyle } = body;
        
        if (!script) {
          return NextResponse.json({ error: "Script required" }, { status: 400 });
        }

        const scenes = await splitScriptToScenes(
          apiKey,
          script,
          platform || "youtube",
          targetDuration || 5,
          imageStyle || "cinematic"
        );


        return NextResponse.json({ success: true, scenes });
      }

      case "generate_image": {
        const { prompt, style, aspectRatio, referenceImages, modelId } = body;
        
        if (!prompt) {
          return NextResponse.json({ error: "Prompt required" }, { status: 400 });
        }


        // Pure BYOK: runs on the user's own key for this model's provider or not at all.
        const imageKey = await resolveJobKeySource(userId, modelId || "google/gemini-3-pro-image-preview", 'openrouter', ['replicate']);
        if (imageKey.source !== 'byok') return providerSetupResponse(imageKey.provider);

        const result = await generateSceneImage(
          apiKey,
          prompt,
          style || "cinematic",
          aspectRatio || "16:9",
          modelId,
          referenceImages,
          userId
        );

        // Save generation (nothing is charged)
        try {
          await prisma.$transaction([
            prisma.generation.create({
              data: {
                userId,
                prompt,
                imageUrl: result.imageUrl,
                type: "storyboard",
                keySource: imageKey.source,
              },
            }),
          ]);
        } catch (e) {
          console.warn("Credit/generation save failed:", e);
        }

        return NextResponse.json({ success: true, imageUrl: result.imageUrl });
      }

      default:
        return NextResponse.json({ error: "Invalid action" }, { status: 400 });
    }
  } catch (error: unknown) {
    return errorResponse(error, { context: 'storyboard' });
  }
}

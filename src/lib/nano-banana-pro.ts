/**
 * Nano Banana Pro - Gemini Image Generation
 * 
 * Direct integration with Google's Gemini image generation API.
 * Supports text-to-image and image editing.
 */

import { GoogleGenerativeAI } from '@google/generative-ai';
import { put, isStorageConfigured } from '@/lib/storage';
import { resolveProviderKey, type KeySource } from '@/lib/byok/resolve';

// ==================== Types ====================

export interface NanoBananaOptions {
  prompt: string;
  inputImages?: string[];  // URLs or base64
  resolution?: '1K' | '2K' | '4K';
  aspectRatio?: '1:1' | '3:4' | '4:3' | '9:16' | '16:9';
}

export interface NanoBananaResult {
  success: boolean;
  imageUrl?: string;
  error?: string;
  model: string;
  resolution: string;
  /** Whose key produced the image ('byok' = caller should not charge credits) */
  keySource?: KeySource;
}

// ==================== Resolution Config ====================

const RESOLUTION_MAP = {
  '1K': { width: 1024, height: 1024 },
  '2K': { width: 2048, height: 2048 },
  '4K': { width: 4096, height: 4096 },
};

// ==================== Helper Functions ====================

/**
 * Fetch image and convert to base64
 */
async function imageUrlToBase64(url: string): Promise<{ data: string; mimeType: string }> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to fetch image: ${response.status}`);
  }
  
  const arrayBuffer = await response.arrayBuffer();
  const base64 = Buffer.from(arrayBuffer).toString('base64');
  
  // Detect mime type
  const contentType = response.headers.get('content-type') || 'image/jpeg';
  
  return { data: base64, mimeType: contentType };
}

/**
 * Check if string is base64
 */
function isBase64(str: string): boolean {
  if (str.startsWith('data:')) return true;
  try {
    return Buffer.from(str, 'base64').toString('base64') === str;
  } catch {
    return false;
  }
}

/**
 * Parse base64 data URL
 */
function parseBase64(str: string): { data: string; mimeType: string } {
  if (str.startsWith('data:')) {
    const match = str.match(/^data:([^;]+);base64,(.+)$/);
    if (match) {
      return { mimeType: match[1], data: match[2] };
    }
  }
  return { data: str, mimeType: 'image/png' };
}

// ==================== Main Generation Function ====================

/**
 * Generate or edit image using Nano Banana Pro (Gemini)
 */
export async function generateWithNanoBanana(
  options: NanoBananaOptions,
  userId?: string
): Promise<NanoBananaResult> {
  // BYOK → platform. `nano_banana` also accepts the user's Gemini key.
  const geminiKey = await resolveProviderKey(userId, 'nano_banana');
  const apiKey = geminiKey.key;
  
  if (!apiKey) {
    return {
      success: false,
      error: 'GEMINI_API_KEY not configured',
      model: 'nano-banana-pro',
      resolution: options.resolution || '4K',
    };
  }

  // Source of the key that actually produced the image (editing = Gemini,
  // text-to-image = OpenRouter). Callers use it to skip credits on BYOK.
  let keySource: KeySource = geminiKey.source;

  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    const resolution = options.resolution || '4K';
    
    // Use imagen model for pure generation, gemini for editing
    const isEditing = options.inputImages && options.inputImages.length > 0;
    
    if (isEditing) {
      // Use Gemini 2.0 Flash for image editing (multimodal)
      const model = genAI.getGenerativeModel({ model: 'gemini-2.0-flash-001' });
      
      // Build content parts
      const parts: any[] = [];
      
      // Add input images
      for (const img of options.inputImages!) {
        let imageData: { data: string; mimeType: string };
        
        if (isBase64(img)) {
          imageData = parseBase64(img);
        } else {
          imageData = await imageUrlToBase64(img);
        }
        
        parts.push({
          inlineData: {
            mimeType: imageData.mimeType,
            data: imageData.data,
          },
        });
      }
      
      // Add text prompt
      parts.push({ text: options.prompt });
      
      const result = await model.generateContent(parts);
      const response = result.response;
      
      // Check for image in response
      const candidates = response.candidates || [];
      for (const candidate of candidates) {
        const contentParts = candidate.content?.parts || [];
        for (const part of contentParts) {
          if ('inlineData' in part && part.inlineData) {
            const imageData = part.inlineData.data;
            const mimeType = part.inlineData.mimeType || 'image/png';
            
            // Upload to Vercel Blob
            if (isStorageConfigured()) {
              const buffer = Buffer.from(imageData, 'base64');
              const extension = mimeType.split('/')[1] || 'png';
              const filename = `${userId || 'anon'}-${Date.now()}.${extension}`;
              
              const blob = await put(filename, buffer, {
                access: 'public',
                contentType: mimeType,
              });
              
              return {
                success: true,
                keySource,
                imageUrl: blob.url,
                model: 'nano-banana-pro',
                resolution,
              };
            } else {
              return {
                success: true,
                keySource,
                imageUrl: `data:${mimeType};base64,${imageData}`,
                model: 'nano-banana-pro',
                resolution,
              };
            }
          }
        }
      }
      
      return {
        success: false,
        error: 'No image in editing response - model may not support image output',
        model: 'nano-banana-pro',
        resolution,
      };
      
    } else {
      // Pure text-to-image: Use OpenRouter's Gemini endpoint which supports image generation
      // The @google/generative-ai SDK doesn't directly support Imagen
      // Route through OpenRouter for image generation
      
      const openRouterResolved = await resolveProviderKey(userId, 'openrouter');
      const openRouterKey = openRouterResolved.key;
      keySource = openRouterResolved.source;
      if (!openRouterKey) {
        return {
          success: false,
          error: 'OPENROUTER_API_KEY required for image generation',
          model: 'nano-banana-pro',
          resolution,
        };
      }
      
      // Apply resolution dimensions
      const dims = RESOLUTION_MAP[resolution] || RESOLUTION_MAP['1K'];

      const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${openRouterKey}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': process.env.NEXT_PUBLIC_SITE_URL || 'https://flypic.ai',
          'X-Title': 'FlyPic',
        },
        body: JSON.stringify({
          model: 'google/gemini-3-pro-image-preview',
          messages: [{ role: 'user', content: options.prompt }],
          width: dims.width,
          height: dims.height,
          ...(options.aspectRatio ? { image_config: { aspect_ratio: options.aspectRatio } } : {}),
        }),
      });
      
      if (!response.ok) {
        const error = await response.text();
        return {
          success: false,
          error: `OpenRouter error: ${response.status} - ${error}`,
          model: 'nano-banana-pro',
          resolution,
        };
      }
      
      const data = await response.json();
      console.log('[NanoBananaPro] OpenRouter response:', JSON.stringify(data, null, 2).slice(0, 1000));
      
      // Try multiple response formats
      let imageUrl = data.choices?.[0]?.message?.images?.[0]?.image_url?.url;
      
      // Alternative format: inline image in content
      if (!imageUrl && data.choices?.[0]?.message?.content) {
        const content = data.choices[0].message.content;
        if (Array.isArray(content)) {
          for (const part of content) {
            if (part.type === 'image_url' && part.image_url?.url) {
              imageUrl = part.image_url.url;
              break;
            }
          }
        }
      }
      
      // Try base64 in message
      if (!imageUrl && data.choices?.[0]?.message?.images?.[0]) {
        const imgData = data.choices[0].message.images[0];
        if (imgData.b64_json) {
          imageUrl = `data:image/png;base64,${imgData.b64_json}`;
        }
      }
      
      if (!imageUrl) {
        console.log('[NanoBananaPro] No image found in response structure');
        return {
          success: false,
          error: 'No image generated - response format may have changed',
          model: 'nano-banana-pro',
          resolution,
        };
      }
      
      // Re-upload to Vercel Blob for persistence
      if (isStorageConfigured()) {
        try {
          const imgRes = await fetch(imageUrl);
          const imgBlob = await imgRes.blob();
          const filename = `${userId || 'anon'}-${Date.now()}.png`;
          
          const blob = await put(filename, imgBlob, { access: 'public' });
          
          return {
            success: true,
            keySource,
            imageUrl: blob.url,
            model: 'nano-banana-pro',
            resolution,
          };
        } catch {
          // Return original URL if upload fails
          return {
            success: true,
            keySource,
            imageUrl,
            model: 'nano-banana-pro',
            resolution,
          };
        }
      }
      
      return {
        success: true,
        keySource,
        imageUrl,
        model: 'nano-banana-pro',
        resolution,
      };
    }
    
  } catch (error) {
    console.error('[NanoBananaPro] Generation error:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
      model: 'nano-banana-pro',
      resolution: options.resolution || '4K',
    };
  }
}

/**
 * Quick generate - simplified interface
 */
export async function nanoBananaGenerate(
  prompt: string,
  userId?: string
): Promise<NanoBananaResult> {
  return generateWithNanoBanana({ prompt }, userId);
}

/**
 * Edit image - simplified interface with aspect ratio support
 */
export async function nanoBananaEdit(
  prompt: string,
  inputImage: string,
  userId?: string,
  aspectRatio?: string
): Promise<NanoBananaResult> {
  return generateWithNanoBanana({ 
    prompt, 
    inputImages: [inputImage],
    aspectRatio: aspectRatio as any,
  }, userId);
}

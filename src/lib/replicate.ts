/**
 * Replicate API Service
 * Handles video generation and other Replicate model predictions
 * 
 * API Reference: https://replicate.com/docs/reference/http
 */

import { resolveProviderKey, type ResolvedKey } from "@/lib/byok/resolve";

const REPLICATE_API_BASE = 'https://api.replicate.com/v1';

export interface ReplicatePrediction {
    id: string;
    model: string;
    version: string;
    input: Record<string, any>;
    logs?: string;
    output?: string | string[] | null;
    error?: string | null;
    status: 'starting' | 'processing' | 'succeeded' | 'failed' | 'canceled';
    created_at: string;
    started_at?: string;
    completed_at?: string;
    metrics?: {
        predict_time?: number;
        total_time?: number;
    };
    urls?: {
        get: string;
        cancel: string;
    };
}

export interface ReplicateModel {
    url: string;
    owner: string;
    name: string;
    description: string;
    visibility: string;
    run_count: number;
    cover_image_url?: string;
    latest_version?: {
        id: string;
        created_at: string;
        openapi_schema?: {
            components?: {
                schemas?: {
                    Input?: {
                        properties?: Record<string, any>;
                        required?: string[];
                    };
                };
            };
        };
    };
}

/**
 * Resolve the Replicate key for a user: their own BYOK key if they have one,
 * otherwise the platform key (env, then admin Config). Returns the source so
 * callers can skip credit charges for BYOK jobs.
 */
export async function resolveReplicateKey(userId?: string | null): Promise<ResolvedKey> {
    return resolveProviderKey(userId, 'replicate');
}

/**
 * Get the Replicate API token (BYOK → platform). Pass `userId` so a user's
 * own key is used when they have one.
 */
export async function getReplicateToken(userId?: string | null): Promise<string | null> {
    return (await resolveReplicateKey(userId)).key;
}

/**
 * Create a prediction using a Replicate model
 */
export async function createPrediction(
    modelOwner: string,
    modelName: string,
    input: Record<string, any>,
    version?: string,
    userId?: string | null
): Promise<ReplicatePrediction> {
    const token = await getReplicateToken(userId);

    if (!token) {
        throw new Error('Replicate API token not configured');
    }

    const headers = {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json',
    };

    let url: string;
    let body: Record<string, any>;

    if (version) {
        // Use version-based prediction endpoint
        url = `${REPLICATE_API_BASE}/predictions`;
        body = {
            version,
            input,
        };
    } else {
        // Use model-based prediction endpoint (uses latest version)
        url = `${REPLICATE_API_BASE}/models/${modelOwner}/${modelName}/predictions`;
        body = { input };
    }

    const response = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
    });

    if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Replicate API error: ${response.status} - ${errorText}`);
    }

    return response.json();
}

/**
 * Get the status of a prediction
 */
export async function getPrediction(predictionId: string, userId?: string | null): Promise<ReplicatePrediction> {
    const token = await getReplicateToken(userId);

    if (!token) {
        throw new Error('Replicate API token not configured');
    }

    const response = await fetch(`${REPLICATE_API_BASE}/predictions/${predictionId}`, {
        headers: {
            'Authorization': `Bearer ${token}`,
        },
    });

    if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Replicate API error: ${response.status} - ${errorText}`);
    }

    return response.json();
}

/**
 * Wait for a prediction to complete with polling
 */
export async function waitForPrediction(
    predictionId: string,
    maxWaitMs: number = 900000, // 15 minutes default (video generation can be slow)
    pollIntervalMs: number = 3000, // 3 seconds
    userId?: string | null
): Promise<ReplicatePrediction> {
    const startTime = Date.now();

    while (Date.now() - startTime < maxWaitMs) {
        const prediction = await getPrediction(predictionId, userId);

        if (prediction.status === 'succeeded') {
            return prediction;
        }

        if (prediction.status === 'failed') {
            throw new Error(prediction.error || 'Prediction failed');
        }

        if (prediction.status === 'canceled') {
            throw new Error('Prediction was canceled');
        }

        // Wait before polling again
        await new Promise(resolve => setTimeout(resolve, pollIntervalMs));
    }

    throw new Error('Prediction timed out');
}

/**
 * Cancel a running prediction
 */
export async function cancelPrediction(predictionId: string, userId?: string | null): Promise<ReplicatePrediction> {
    const token = await getReplicateToken(userId);

    if (!token) {
        throw new Error('Replicate API token not configured');
    }

    const response = await fetch(`${REPLICATE_API_BASE}/predictions/${predictionId}/cancel`, {
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${token}`,
        },
    });

    if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Replicate API error: ${response.status} - ${errorText}`);
    }

    return response.json();
}

/**
 * Get details about a Replicate model
 */
export async function getModel(modelOwner: string, modelName: string): Promise<ReplicateModel> {
    const token = await getReplicateToken();

    if (!token) {
        throw new Error('Replicate API token not configured');
    }

    const response = await fetch(`${REPLICATE_API_BASE}/models/${modelOwner}/${modelName}`, {
        headers: {
            'Authorization': `Bearer ${token}`,
        },
    });

    if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Replicate API error: ${response.status} - ${errorText}`);
    }

    return response.json();
}

/**
 * List public models from Replicate (paginated)
 */
export async function listModels(cursor?: string): Promise<{
    results: ReplicateModel[];
    next?: string;
}> {
    const token = await getReplicateToken();

    if (!token) {
        throw new Error('Replicate API token not configured');
    }

    const url = new URL(`${REPLICATE_API_BASE}/models`);
    if (cursor) {
        url.searchParams.set('cursor', cursor);
    }

    const response = await fetch(url.toString(), {
        headers: {
            'Authorization': `Bearer ${token}`,
        },
    });

    if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Replicate API error: ${response.status} - ${errorText}`);
    }

    return response.json();
}

/**
 * Search models by query (uses collections endpoint for video models)
 */
export async function searchVideoModels(): Promise<ReplicateModel[]> {
    const token = await getReplicateToken();

    if (!token) {
        throw new Error('Replicate API token not configured');
    }

    // Get the video-generation collection
    const response = await fetch(`${REPLICATE_API_BASE}/collections/video-generation`, {
        headers: {
            'Authorization': `Bearer ${token}`,
        },
    });

    if (!response.ok) {
        // If collection doesn't exist, return empty array
        if (response.status === 404) {
            return [];
        }
        const errorText = await response.text();
        throw new Error(`Replicate API error: ${response.status} - ${errorText}`);
    }

    const data = await response.json();
    return data.models || [];
}

/**
 * Generate video using a Replicate model
 */
export async function generateVideo(
    modelId: string, // Format: "owner/name" or "owner/name:version"
    prompt: string,
    options: {
        duration?: number;
        aspectRatio?: string;
        fps?: number;
        seed?: number;
        additionalInputs?: Record<string, any>;
        userId?: string | null;
    } = {}
): Promise<{ videoUrl: string; prediction: ReplicatePrediction }> {
    // Parse model ID
    const [ownerAndName, version] = modelId.split(':');
    const [owner, name] = ownerAndName.split('/');

    if (!owner || !name) {
        throw new Error('Invalid model ID format. Expected "owner/name" or "owner/name:version"');
    }

    // Build input based on common video model parameters
    const input: Record<string, any> = {
        prompt,
        ...options.additionalInputs,
    };

    // Add optional parameters if provided
    if (options.duration) input.duration = options.duration;
    if (options.aspectRatio) input.aspect_ratio = options.aspectRatio;
    if (options.fps) input.fps = options.fps;
    if (options.seed !== undefined) input.seed = options.seed;

    // Create the prediction
    const prediction = await createPrediction(owner, name, input, version, options.userId);

    // Wait for completion
    const completedPrediction = await waitForPrediction(prediction.id, undefined, undefined, options.userId);

    // Extract video URL from output
    let videoUrl: string;
    if (typeof completedPrediction.output === 'string') {
        videoUrl = completedPrediction.output;
    } else if (Array.isArray(completedPrediction.output)) {
        videoUrl = completedPrediction.output[0];
    } else {
        throw new Error('Unexpected output format from video model');
    }

    return { videoUrl, prediction: completedPrediction };
}

/**
 * Popular video generation models on Replicate
 */
export const POPULAR_VIDEO_MODELS = [
    // === Kling Models (Official KwaiVGI) ===
    {
        id: 'kwaivgi/kling-v3-video',
        name: 'Kling 3.0',
        description: 'Latest Kling - up to 15 seconds, 1080p, multi-shot control, native audio generation',
    },
    {
        id: 'kwaivgi/kling-v2.6',
        name: 'Kling 2.6',
        description: 'Image-to-video with cinematic visuals, fluid motion, native audio',
    },
    {
        id: 'kwaivgi/kling-v2.6-motion-control',
        name: 'Kling 2.6 Motion Control',
        description: 'Precise control of character actions from reference image',
    },
    // === Seedance 2.0 (Replicate) ===
    {
        id: 'bytedance/seedance-2.0',
        name: 'Seedance 2.0',
        description: 'ByteDance Seedance 2.0 — cinematic image-to-video and text-to-video',
    },
    {
        id: 'bytedance/seedance-2.0-fast',
        name: 'Seedance 2.0 Fast',
        description: 'Speed-optimized Seedance 2.0 with near-equal quality',
    },
    // === Atlas Cloud Models ===
    {
        id: 'alibaba/wan-2.6/image-to-video',
        name: 'WAN 2.6 Video (Uncensored)',
        description: 'Uncensored image-to-video via Atlas Cloud — high fidelity, no content filters',
    },
    // === Higgsfield (routed via src/lib/higgsfield.ts) ===
    {
        id: 'higgsfield/kling-2.5-turbo-pro-t2v',
        name: 'Kling 2.5 Turbo Pro · Text to Video',
        description: 'Kling 2.5 Turbo Pro via Higgsfield (runs on your Higgsfield key)',
    },
    {
        id: 'higgsfield/hailuo-2.3-standard-t2v',
        name: 'Minimax Hailuo 2.3 · Text to Video',
        description: 'Minimax Hailuo 2.3 via Higgsfield (runs on your Higgsfield key)',
    },
    // === Other Popular Models ===
    {
        id: 'minimax/video-01',
        name: 'Minimax Video-01',
        description: 'High-quality text-to-video generation model',
    },
    {
        id: 'luma/ray',
        name: 'Luma Ray',
        description: 'Fast, high-quality video generation',
    },
    {
        id: 'stability-ai/stable-video-diffusion',
        name: 'Stable Video Diffusion',
        description: 'Image-to-video model from Stability AI',
    },
    {
        id: 'cjwbw/damo-text-to-video',
        name: 'DAMO Text to Video',
        description: 'Text-to-video model from Alibaba DAMO Academy',
    },
];

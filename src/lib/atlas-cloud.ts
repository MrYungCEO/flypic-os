/**
 * Atlas Cloud API Service
 * Provider for WAN 2.6 uncensored image & video generation
 *
 * API:
 *   POST /api/v1/model/prediction  — create prediction (returns { data: { id } })
 *   GET  /api/v1/model/prediction/{id} — poll status (outputs[0] on completed)
 */

import { prisma } from "@/lib/db";

const ATLAS_API_BASE = "https://api.atlascloud.ai/api/v1";

export interface AtlasPrediction {
    id: string;
    status: "pending" | "processing" | "completed" | "failed" | "cancelled";
    outputs?: string[] | null;
    error?: string | null;
    created_at?: string;
    completed_at?: string;
    metrics?: {
        predict_time?: number;
    };
}

/**
 * Resolve Atlas Cloud API key from env → database config
 */
export async function getAtlasCloudToken(): Promise<string | null> {
    let token = process.env.ATLAS_CLOUD_API_KEY;
    if (!token) {
        try {
            const config = await prisma.config.findUnique({
                where: { key: "ATLAS_CLOUD_API_KEY" },
            });
            token = config?.value;
        } catch (err) {
            console.error("[atlas-cloud] Config lookup failed:", err);
        }
    }
    return token || null;
}

/**
 * Create a prediction on Atlas Cloud
 *
 * Body format (matches their cURL):
 * {
 *   "model": "alibaba/wan-2.6/image-edit",
 *   "prompt": "...",
 *   "images": ["https://..."],
 *   "negative_prompt": "...",
 *   "size": "1280*1280",
 *   "seed": 0,
 *   "enable_prompt_expansion": false,
 *   "enable_base64_output": false,
 *   "enable_sync_mode": false
 * }
 *
 * Response: { "code": 200, "data": { "id": "prediction_id" } }
 */
export async function createAtlasTask(
    model: string,
    input: Record<string, any>
): Promise<AtlasPrediction> {
    const token = await getAtlasCloudToken();
    if (!token) throw new Error("Atlas Cloud API key not configured");

    // Flatten input into top-level body (Atlas Cloud expects flat body, not nested "input")
    const body: Record<string, any> = {
        model,
        ...input,
    };

    // Defaults
    if (body.enable_prompt_expansion === undefined) body.enable_prompt_expansion = false;
    if (body.enable_base64_output === undefined) body.enable_base64_output = false;
    if (body.enable_sync_mode === undefined) body.enable_sync_mode = false;

    console.log("[atlas-cloud] Creating prediction:", { model, inputKeys: Object.keys(body) });

    const response = await fetch(`${ATLAS_API_BASE}/model/prediction`, {
        method: "POST",
        headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
    });

    if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Atlas Cloud API error: ${response.status} - ${errorText}`);
    }

    const result = await response.json();

    // Response: { "code": 200, "data": { "id": "prediction_id" } }
    if (result.code !== 200 || !result.data?.id) {
        throw new Error(`Atlas Cloud API error: ${JSON.stringify(result)}`);
    }

    return { id: result.data.id, status: "pending" };
}

/**
 * Get prediction status
 *
 * Response when completed:
 * { "code": 200, "data": { "id": "...", "status": "completed", "outputs": ["https://..."] } }
 */
export async function getAtlasTask(predictionId: string): Promise<AtlasPrediction> {
    const token = await getAtlasCloudToken();
    if (!token) throw new Error("Atlas Cloud API key not configured");

    const response = await fetch(`${ATLAS_API_BASE}/model/prediction/${predictionId}`, {
        headers: {
            Authorization: `Bearer ${token}`,
        },
    });

    if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Atlas Cloud API error: ${response.status} - ${errorText}`);
    }

    const result = await response.json();
    const data = result.data || result;

    return {
        id: data.id || predictionId,
        status: data.status || "pending",
        outputs: data.outputs || null,
        error: data.error || null,
        metrics: data.metrics || undefined,
    };
}

/**
 * Poll until prediction completes or times out
 */
export async function waitForAtlasTask(
    predictionId: string,
    maxWaitMs: number = 600000,
    pollIntervalMs: number = 4000
): Promise<AtlasPrediction> {
    const startTime = Date.now();

    while (Date.now() - startTime < maxWaitMs) {
        const prediction = await getAtlasTask(predictionId);

        if (prediction.status === "completed") {
            console.log("[atlas-cloud] Prediction completed:", predictionId);
            return prediction;
        }
        if (prediction.status === "failed") {
            throw new Error(prediction.error || "Atlas Cloud prediction failed");
        }
        if (prediction.status === "cancelled") {
            throw new Error("Atlas Cloud prediction cancelled");
        }

        await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
    }

    throw new Error("Atlas Cloud prediction timed out");
}

/**
 * Cancel a running prediction
 */
export async function cancelAtlasTask(predictionId: string): Promise<void> {
    const token = await getAtlasCloudToken();
    if (!token) throw new Error("Atlas Cloud API key not configured");

    const response = await fetch(`${ATLAS_API_BASE}/model/prediction/${predictionId}/cancel`, {
        method: "POST",
        headers: {
            Authorization: `Bearer ${token}`,
        },
    });

    if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Atlas Cloud API error: ${response.status} - ${errorText}`);
    }
}

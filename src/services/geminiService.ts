/**
 * Service for interacting with the AI API via the Next.js backend proxy.
 */

import { handleFeatureLocked } from '@/components/plans/featureUpgradeBus';
import { handleProviderSetupError, noteFreeImageUsed } from '@/hooks/useProviderReadiness';

const API_ENDPOINT = '/api/generate';

/**
 * Helper to call the backend API
 */
async function callApi(payload: any) {
    // If payload contains large base64 images, upload them first
    const processedPayload = await uploadLargeImages(payload);

    const response = await fetch(API_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(processedPayload),
    });

    if (!response.ok) {
        // Handle non-JSON error responses (e.g., 413 Request Entity Too Large)
        let errorMsg = `API Error: ${response.status}`;
        let errorCode: string | undefined;
        try {
            const text = await response.text();
            try {
                const json = JSON.parse(text);
                errorMsg = json.detail || json.error || errorMsg;
                errorCode = json.code;
                // Plan-gated feature → open the shared upgrade modal.
                handleFeatureLocked(json);
                // Missing provider key (pure BYOK hard gate) → open the guided setup;
                // free daily image allowance used up → the daily-limit upgrade panel.
                handleProviderSetupError(json, payload?.model);
            } catch {
                // Response was plain text (e.g., "Request Entity Too Large")
                if (text.includes('Entity Too Large') || text.includes('too large') || response.status === 413) {
                    errorMsg = 'Image is too large. Please use a smaller image or lower resolution.';
                } else {
                    errorMsg = text.slice(0, 200) || errorMsg;
                }
            }
        } catch { /* ignore */ }
        const err = new Error(errorMsg) as Error & { code?: string };
        if (errorCode) err.code = errorCode;
        throw err;
    }

    const data = await response.json();

    // 202 with { jobId, status: 'queued' } → poll the job until it finishes.
    if (response.status === 202 && data?.jobId && data?.status === 'queued') {
        const result = await pollJob(data.jobId);
        // Ran on the free daily allowance → update "N/7 free images left".
        if (typeof data.freeImagesRemaining === 'number') noteFreeImageUsed(data.freeImagesRemaining);
        return result;
    }

    if (typeof data?.freeImagesRemaining === 'number') noteFreeImageUsed(data.freeImagesRemaining);
    return data;
}

/** Poll /api/jobs/[id] until the job reaches a terminal state. */
async function pollJob(jobId: string): Promise<any> {
    const POLL_INTERVAL_MS = 1500;
    const MAX_WAIT_MS = 10 * 60_000; // 10 min — well over the server function ceiling
    const DRAIN_INTERVAL_MS = 6_000; // nudge the queue drain every ~6s while queued
    const start = Date.now();
    let lastDrainAt = 0;

    while (Date.now() - start < MAX_WAIT_MS) {
        await new Promise(r => setTimeout(r, POLL_INTERVAL_MS));

        const res = await fetch(`/api/jobs/${jobId}`);
        if (!res.ok) {
            if (res.status === 404) continue; // transient
            throw new Error(`Failed to poll job: ${res.status}`);
        }
        const job = await res.json();

        if (job.status === 'succeeded') {
            // Normalize to the legacy response shape callers expect.
            if (job.resultUrl) return { imageUrl: job.resultUrl, jobId };
            if (job.resultText) return { text: job.resultText, jobId };
            if (job.resultScenarios) return { scenarios: job.resultScenarios, jobId };
            return { success: true, jobId };
        }
        if (job.status === 'failed') {
            const err = new Error(job.error || 'Generation failed') as Error & { code?: string };
            if (job.errorCode) err.code = job.errorCode;
            handleProviderSetupError({ code: job.errorCode });
            throw err;
        }
        // queued / running — kick the drain periodically so the job starts
        // even if the server-side after()/cron didn't fire. Fire-and-forget.
        if (job.status === 'queued' && Date.now() - lastDrainAt > DRAIN_INTERVAL_MS) {
            lastDrainAt = Date.now();
            fetch('/api/queue/drain', { method: 'POST' }).catch(() => {});
        }
    }

    throw new Error('Generation timed out — please try again');
}

/** Upload base64 images > 1MB to blob storage, replace with URLs */
async function uploadLargeImages(payload: any): Promise<any> {
    const MAX_INLINE_SIZE = 1_000_000; // 1MB threshold
    const result = { ...payload };

    const uploadIfLarge = async (value: string): Promise<string> => {
        if (!value || !value.startsWith('data:') || value.length < MAX_INLINE_SIZE) return value;
        try {
            // Convert base64 to blob and upload
            const res = await fetch(value);
            const blob = await res.blob();
            const formData = new FormData();
            formData.append('file', blob, `ref-${Date.now()}.png`);
            const uploadRes = await fetch('/api/upload', { method: 'POST', body: formData });
            if (uploadRes.ok) {
                const data = await uploadRes.json();
                return data.url || data.imageUrl || value;
            }
        } catch (err) {
            console.warn('[callApi] Failed to pre-upload large image, sending inline:', err);
        }
        return value;
    };

    // Process single image
    if (result.image && typeof result.image === 'string') {
        result.image = await uploadIfLarge(result.image);
    }

    // Process image arrays
    if (Array.isArray(result.images)) {
        result.images = await Promise.all(result.images.map(uploadIfLarge));
    }
    if (Array.isArray(result.referenceImages)) {
        result.referenceImages = await Promise.all(result.referenceImages.map(uploadIfLarge));
    }

    return result;
}

/**
 * Generates an image from a text prompt.
 */
export const generateImageFromText = async (prompt: string, model?: string, aspectRatio?: string, referenceImages?: string[], quality?: string, batchSize?: number): Promise<string> => {
    const data = await callApi({
        action: 'generate',
        // Lets the server apply the `batch` plan feature to multi-image runs.
        ...(batchSize && batchSize > 1 ? { batchSize } : {}),
        prompt,
        model,
        aspectRatio,
        quality: quality || 'hd',
        images: referenceImages,
    });
    return data.imageUrl;
};

/**
 * Generates multiple images from a text prompt in parallel.
 */
export interface BatchResult {
    urls: (string | null)[];
    errors: string[];
    successCount: number;
    failCount: number;
}

export const generateImagesBatch = async (prompt: string, count: number, model?: string, aspectRatio?: string, referenceImages?: string[], onProgress?: (index: number, url: string | null, error?: string) => void, quality?: string): Promise<BatchResult> => {
    const errors: string[] = [];

    const promises = Array.from({ length: count }).map(async (_, index) => {
        try {
            const url = await generateImageFromText(prompt, model, aspectRatio, referenceImages, quality, count);
            if (onProgress) onProgress(index, url);
            return url;
        } catch (e: any) {
            console.error("Individual batch item failed", e);
            const msg = e.message || "Generation failed";
            errors.push(msg);
            if (onProgress) onProgress(index, null, msg);
            return null;
        }
    });

    const urls = await Promise.all(promises);
    const successCount = urls.filter(u => u !== null).length;

    return {
        urls,
        errors,
        successCount,
        failCount: count - successCount,
    };
};

/**
 * Edits an existing image using a text prompt.
 */
export const editImageWithPrompt = async (base64Image: string, mimeType: string, prompt: string, mask?: string, model?: string, aspectRatio?: string, referenceImages?: string[]): Promise<string> => {
    const data = await callApi({
        action: 'edit',
        prompt,
        image: base64Image,
        mask,
        model,
        aspectRatio,
        mimeType,
        referenceImages // Pass array of reference images
    });
    return data.imageUrl;
};

/**
 * Generates a variation of an image with a specific camera angle.
 */
export const generateAngleVariation = async (base64Image: string, mimeType: string, angle: string): Promise<string> => {
    const prompt = `Change camera angle to ${angle}. Keep the subject and style consistent.`;
    const data = await callApi({
        action: 'edit',
        prompt,
        image: base64Image,
        mimeType
    });
    return data.imageUrl;
};

/**
 * Generates the next scene in a sequence using the previous image as a reference.
 */
export const generateNextScene = async (referenceImage: string, prompt: string): Promise<string> => {
    const data = await callApi({
        action: 'next_scene',
        prompt,
        image: referenceImage
    });
    return data.imageUrl;
};

/**
 * Enhances a simple user prompt to be more descriptive and artistic.
 */
export const enhancePrompt = async (originalPrompt: string): Promise<string> => {
    try {
        const data = await callApi({
            action: 'enhance',
            prompt: originalPrompt
        });
        return data.text || originalPrompt;
    } catch (error) {
        console.error("Error enhancing prompt:", error);
        return originalPrompt;
    }
};

/**
 * Rewrites a prompt that was rejected by AI safety filters, softening
 * identity/ethnicity changes, real-person references, and other policy
 * triggers while preserving creative intent.
 */
export const adjustPromptForSafety = async (originalPrompt: string): Promise<string> => {
    const data = await callApi({
        action: 'adjust',
        prompt: originalPrompt,
    });
    const rewritten = (data.text || '').trim();
    if (!rewritten) throw new Error('Auto-adjust returned no text — try rewording manually.');
    return rewritten;
};

/**
 * Generates a list of scene descriptions from a story premise.
 */
export const generateStoryboardScenarios = async (premise: string, count: number): Promise<string[]> => {
    try {
        const data = await callApi({
            action: 'storyboard',
            prompt: premise,
            count
        });
        return data.scenarios || new Array(count).fill(`Scene based on: ${premise}`);
    } catch (error) {
        console.error("Error generating scenarios:", error);
        return new Array(count).fill(`Scene based on: ${premise}`);
    }
};

/**
 * Utility to convert File to Base64
 */
export const fileToBase64 = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.readAsDataURL(file);
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = (error) => reject(error);
    });
};

/**
 * Generates text from a prompt.
 */
export const generateText = async (model: string, systemPrompt: string, prompt: string, image?: string): Promise<{ text: string }> => {
    const data = await callApi({
        action: 'text',
        prompt,
        systemPrompt,
        model,
        // If image provided, pass it (API handles it if model supports)
        image
    });
    // API returns { text: string }
    return { text: data.choices?.[0]?.message?.content || data.text || '' };
};

/**
 * Generates multiple text responses.
 */
export const generateMultipleTexts = async (model: string, systemPrompt: string, prompt: string, count: number): Promise<{ texts: string[], text: string }> => {
    const promises = Array.from({ length: count }).map(() => generateText(model, systemPrompt, prompt));
    const results = await Promise.all(promises);
    const texts = results.map(r => r.text);
    return { texts, text: texts.join('\n\n') };
};

/**
 * Enhances skin in an image using AI.
 * Uses a hidden system prompt — user only uploads an image.
 */
export const generateSkinEnhancement = async (
    sourceImage: string,
    prompt: string,
    model?: string,
    quality?: string
): Promise<string> => {
    const data = await callApi({
        action: 'skin-enhance',
        prompt,
        image: sourceImage,
        model,
        quality: quality || 'hd',
    });
    return data.imageUrl;
};

// Aliases for compatibility
export const generateImage = generateImageFromText;

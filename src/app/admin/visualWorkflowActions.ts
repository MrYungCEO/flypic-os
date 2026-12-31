'use server';

import { prisma } from '@/lib/db';
import { currentUser } from '@clerk/nextjs/server';
import { revalidatePath } from 'next/cache';
import { getActiveModels } from '@/lib/openrouter';
import { withHiggsfieldCatalog, ensureHiggsfieldModelRow } from '@/lib/higgsfield-models';
import { isHiggsfieldModel, resolveHiggsfieldKey, runHiggsfield } from '@/lib/higgsfield';
import { handoffHiggsfieldTimeout, handoffReplicateTimeout } from '@/lib/provider-jobs/handoff';
import { generateContent } from "@/lib/ai-generation";
import { createPrediction, waitForPrediction, resolveReplicateKey } from '@/lib/replicate';
import { resolveProviderKey } from '@/lib/byok/resolve';
import { ProviderSetupRequiredError, providerSetupMessage } from '@/lib/byok/policy';
import { checkFeatureForUser, assertFeatureForUser } from '@/lib/plans/guard';
import { put, isStorageConfigured } from '@/lib/storage';
import { getCameraAnglePrompt, BEST_ANGLES } from '@/components/CameraAngleSphere';

// Safe access to model
const getVisualWorkflowDelegate = () => {
    const p = prisma as any;
    if (!p.visualWorkflow) {
        console.warn('VisualWorkflow model not available. Run: npx prisma generate');
        return null;
    }
    return p.visualWorkflow;
};

export async function getWorkflowModels() {
    const textModels = await getActiveModels('text');
    // Higgsfield catalog models are listed even before they are seeded.
    const user = await currentUser().catch(() => null);
    const imageModels = await withHiggsfieldCatalog(await getActiveModels('image'), 'image', { userId: user?.id });
    const videoModels = await withHiggsfieldCatalog(await getActiveModels('video'), 'video', { userId: user?.id });
    return { textModels, imageModels, videoModels };
}

export interface WorkflowNode {
    id: string;
    type: 'ai-text' | 'ai-image' | 'ai-video' | 'motion-control' | 'text-input' | 'list-picker' | 'telegram' | 'input' | 'output' | 'image-set' | 'condition';
    position: { x: number; y: number };
    data: {
        label?: string;
        model?: string;
        systemPrompt?: string;
        userPrompt?: string;
        imageModel?: string;
        image?: string; // Base64 data or URL
        imageInputId?: string; // Connection ID for image source
        prompt?: string;
        negativePrompt?: string; // Negative prompt for image generation
        aspectRatio?: string;
        // Multi-output mode for text nodes
        multiOutput?: boolean;
        outputCount?: number;
        // AI Text Enhancements
        maxContext?: number;
        rerunEnabled?: boolean;
        runTimes?: number;
        loopPrompt?: string;
        loopEnabled?: boolean; // General loop toggle
        batchProcessing?: boolean; // Batch processing mode
        // AI Image Loop Mode
        imageLoopEnabled?: boolean; // Independent image loop mode
        imageLoopCount?: number; // Number of images to generate
        imageLoopPrompt?: string; // Variation instruction for loop
        quality?: 'standard' | 'hd' | 'ultra'; // Image quality tier
        // Text input node
        inputValue?: string;
        inputPlaceholder?: string;
        // List picker node
        listItems?: string[];
        selectionMode?: 'random' | 'sequential' | 'all';
        currentIndex?: number;
        pickCount?: number; // How many items to pick (for multi-output)
        // Telegram node
        chatId?: string;
        // Image Set Node
        images?: string[]; // Array of base64/URLs for gallery
        mode?: 'random' | 'sequential' | 'all';
        imageCategory?: 'none' | 'clothing' | 'location' | 'model' | 'style';
        message?: string;
        // Video Node Fields
        videoModel?: string; // Selected video generation model
        videoDuration?: string; // Video duration (5s, 10s, etc.)
        videoLoop?: boolean; // Loop video option
        startFrameImage?: string; // Start frame image (base64/URL)
        endFrameImage?: string; // End frame image (base64/URL)
        // Motion Control Fields
        motionStrength?: number; // Motion intensity (0-100)
        cameraMotion?: string; // Camera movement preset
        // Media Picker Fields
        mediaType?: 'image' | 'video'; // Media picker type selection
        videos?: string[]; // Array of video URLs for media picker
        // Condition Node Fields
        conditionType?: 'contains' | 'length' | 'random';
        conditionValue?: string; // Text to search for (contains) or threshold value
        conditionThreshold?: number; // Length threshold or random percentage
        randomSplit?: number; // 0-100 percentage for random routing
        // Camera Angle Control
        cameraAngleEnabled?: boolean;
        cameraRotation?: number;  // 0-360
        cameraTilt?: number;      // -90 to 90
        cameraZoom?: number;      // 0-100
        cameraBestAngles?: boolean; // Generate from 12 preset angles
    };
}

export interface NodeConnection {
    id: string;
    sourceId: string;
    targetId: string;
}

export interface VisualWorkflowData {
    id?: string;
    name: string;
    description?: string;
    thumbnail?: string | null;
    thumbnailType?: string | null;
    nodes: WorkflowNode[];
    connections: NodeConnection[];
    isPublic?: boolean;
}

// Get user's visual workflows
export async function getUserVisualWorkflows() {
    const user = await currentUser();

    if (!user) {
        console.log('[getUserVisualWorkflows] ❌ No user authenticated via currentUser()');
        // Try to see if auth() works to debug
        // const { userId } = auth();
        // console.log('[getUserVisualWorkflows] auth().userId:', userId);
        return [];
    }

    console.log('[getUserVisualWorkflows] ✅ User authenticated:', user.id);

    const delegate = getVisualWorkflowDelegate();
    if (!delegate) {
        console.warn('[getUserVisualWorkflows] VisualWorkflow model not available');
        return [];
    }

    const workflows = await delegate.findMany({
        where: { userId: user.id },
        orderBy: { updatedAt: 'desc' },
        // Fetch all fields (like getPublicVisualWorkflows) to avoid serialization issues with partial objects in dev
    });

    console.log('[getUserVisualWorkflows] Found', workflows.length, 'workflows');

    // Robust serialization for React Server Components
    const plainWorkflows = workflows.map((w: any) => ({
        id: w.id,
        name: w.name,
        description: w.description,
        thumbnail: w.thumbnail ?? null,
        thumbnailType: w.thumbnailType ?? null,
        category: w.category ?? 'general',
        runCount: w.runCount ?? 0,
        likeCount: w.likeCount ?? 0,
        isPublic: w.isPublic,
        createdAt: w.createdAt instanceof Date ? w.createdAt.toISOString() : String(w.createdAt),
        updatedAt: w.updatedAt instanceof Date ? w.updatedAt.toISOString() : String(w.updatedAt),
        nodes: w.nodes ? JSON.parse(JSON.stringify(w.nodes)) : [],
        connections: w.connections ? JSON.parse(JSON.stringify(w.connections)) : [],
    }));

    return plainWorkflows;
}

// Get single visual workflow by ID (for execution preview)
export async function getVisualWorkflowById(id: string) {
    const user = await currentUser();
    if (!user) return null;

    const delegate = getVisualWorkflowDelegate();
    if (!delegate) return null;

    return await delegate.findUnique({
        where: { id },
        select: {
            id: true,
            name: true,
            nodes: true,
            connections: true,
            thumbnail: true,
            thumbnailType: true,
            isPublic: true,
        },
    });
}

// Strip sensitive per-node fields (e.g. Telegram chat IDs) before returning a
// workflow to someone who doesn't own it. Currently just `chatId` on telegram
// nodes, but future sensitive fields should be added here.
function redactSensitiveNodeFields(nodes: unknown): unknown {
    if (!Array.isArray(nodes)) return nodes;
    return nodes.map((node: any) => {
        if (node?.type === 'telegram' && node.data && typeof node.data === 'object') {
            const { chatId: _chatId, ...safeData } = node.data;
            return { ...node, data: safeData };
        }
        return node;
    });
}

// Get public visual workflows. Telegram chat IDs are always stripped here —
// callers that need owner-level access should use `loadVisualWorkflow` or
// `getUserVisualWorkflows` instead, which preserve them for the owner.
export async function getPublicVisualWorkflows() {
    const delegate = getVisualWorkflowDelegate();
    if (!delegate) return [];

    const workflows = await delegate.findMany({
        where: { isPublic: true },
        orderBy: { updatedAt: 'desc' },
        include: {
            user: {
                select: {
                    displayName: true,
                    avatarUrl: true,
                    email: true // Fallback if displayName missing
                }
            }
        }
    });

    return workflows.map((w: any) => ({
        ...w,
        nodes: redactSensitiveNodeFields(w.nodes),
    }));
}

// Toggle public status
export async function toggleWorkflowPublic(id: string, isPublic: boolean) {
    const user = await currentUser();
    if (!user) throw new Error("Unauthorized");

    const delegate = getVisualWorkflowDelegate();
    if (!delegate) throw new Error("Model not available");

    await delegate.update({
        where: { id, userId: user.id },
        data: { isPublic }
    });
    revalidatePath('/app');
    return { success: true };
}

// Load a visual workflow
export async function loadVisualWorkflow(id: string) {
    try {
        const user = await currentUser();
        // Allow loading if it's public OR if the user owns it

        const delegate = getVisualWorkflowDelegate();
        if (!delegate) {
            console.error('[loadVisualWorkflow] Model not available');
            return null;
        }

        console.log('[loadVisualWorkflow] Loading workflow:', id);

        const workflow = await delegate.findUnique({
            where: { id },
        });

        if (!workflow) {
            console.log('[loadVisualWorkflow] Workflow not found:', id);
            return null;
        }

        // Check permissions
        const canAccess = workflow.isPublic || (user && workflow.userId === user.id);
        if (!canAccess) {
            console.error('[loadVisualWorkflow] Access denied for workflow:', id);
            throw new Error("Unauthorized access to private workflow");
        }

        console.log('[loadVisualWorkflow] ✅ Loaded:', workflow.name, '| Nodes:', Array.isArray(workflow.nodes) ? workflow.nodes.length : 'json');

        const isOwner = user && workflow.userId === user.id;

        // Deep-clone then strip sensitive per-node fields for non-owners
        let sanitizedNodes = workflow.nodes ? JSON.parse(JSON.stringify(workflow.nodes)) : [];
        if (!isOwner) {
            sanitizedNodes = redactSensitiveNodeFields(sanitizedNodes);
        }

        // Ensure proper serialization for Next.js
        return {
            id: workflow.id,
            userId: workflow.userId,
            name: workflow.name,
            description: workflow.description,
            category: workflow.category ?? 'general',
            isPublic: workflow.isPublic,
            thumbnail: workflow.thumbnail ?? null,
            thumbnailType: workflow.thumbnailType ?? null,
            createdAt: workflow.createdAt instanceof Date ? workflow.createdAt.toISOString() : String(workflow.createdAt),
            updatedAt: workflow.updatedAt instanceof Date ? workflow.updatedAt.toISOString() : String(workflow.updatedAt),
            nodes: sanitizedNodes,
            connections: workflow.connections ? JSON.parse(JSON.stringify(workflow.connections)) : [],
        };
    } catch (error: any) {
        console.error('[loadVisualWorkflow] Error:', error);
        throw error;
    }
}

// Save a visual workflow
export async function saveVisualWorkflow(data: VisualWorkflowData): Promise<{ id: string; name: string; success: true } | { success: false; error: string }> {
    try {
        const user = await currentUser();
        if (!user) {
            console.error('[saveVisualWorkflow] No user authenticated');
            return { success: false, error: "Unauthorized - please sign in" };
        }

        // Plan feature gate (the builder surface, not usage volume)
        const saveGate = await checkFeatureForUser(user.id, 'visualWorkflows');
        if (!saveGate.allowed) {
            return { success: false, error: saveGate.error || 'Upgrade required' };
        }

        const delegate = getVisualWorkflowDelegate();
        if (!delegate) {
            console.error('[saveVisualWorkflow] VisualWorkflow model not available');
            return { success: false, error: "Database model not available" };
        }

        let workflow;
        if (data.id) {
            // UPDATE: Verify ownership first
            const existing = await delegate.findUnique({ where: { id: data.id } });
            if (!existing) {
                console.error('[saveVisualWorkflow] Workflow not found:', data.id);
                return { success: false, error: "Workflow not found" };
            }
            if (existing.userId !== user.id) {
                console.error('[saveVisualWorkflow] User does not own workflow:', data.id);
                return { success: false, error: "You don't have permission to edit this workflow" };
            }

            console.log('[saveVisualWorkflow] Updating workflow:', data.id, 'name:', data.name);
            workflow = await delegate.update({
                where: { id: data.id },
                data: {
                    name: data.name,
                    description: data.description,
                    category: data.category || existing.category,
                    nodes: data.nodes,
                    connections: data.connections,
                    isPublic: data.isPublic ?? existing.isPublic,
                    ...(data.thumbnail !== undefined && { thumbnail: data.thumbnail }),
                    ...(data.thumbnailType !== undefined && { thumbnailType: data.thumbnailType }),
                },
            });
            console.log('[saveVisualWorkflow] ✅ Updated successfully');
        } else {
            // CREATE new workflow
            console.log('[saveVisualWorkflow] Creating new workflow:', data.name);
            workflow = await delegate.create({
                data: {
                    userId: user.id,
                    name: data.name || 'Untitled Workflow',
                    description: data.description,
                    category: data.category || 'general',
                    nodes: data.nodes || [],
                    connections: data.connections || [],
                    isPublic: data.isPublic || false
                },
            });
            console.log('[saveVisualWorkflow] ✅ Created with ID:', workflow.id);
        }

        revalidatePath('/app');
        revalidatePath('/workflows');
        revalidatePath('/admin/visual-builder');
        
        return { id: workflow.id, name: workflow.name, success: true };
    } catch (error: any) {
        console.error('[saveVisualWorkflow] Error:', error);
        return { success: false, error: error.message || 'Failed to save workflow' };
    }
}

// Delete a visual workflow
export async function deleteVisualWorkflow(id: string) {
    const user = await currentUser();
    if (!user) throw new Error("Unauthorized");

    const delegate = getVisualWorkflowDelegate();
    if (!delegate) throw new Error("Model not available");

    await delegate.delete({ where: { id } });
    revalidatePath('/app');
    return { success: true };
}

// Extended connection with source port
interface ExtendedConnection extends NodeConnection {
    sourcePort?: number;
}

// Execute a single node (for step-by-step client-side execution)
export async function executeNode(node: WorkflowNode, inputData: any = {}): Promise<{ success: boolean, output?: any, error?: string }> {
    // Minimal delay for visual effect (reduced from 500ms for speed)
    await new Promise(resolve => setTimeout(resolve, 50));

    // Get User Context for AI nodes
    const user = await currentUser();
    const userId = user?.id || '';
    const userEmail = user?.emailAddresses?.[0]?.emailAddress || '';

    // Plan feature gate for interactive runs: running a workflow needs the
    // `workflows` feature (building/saving one needs `visualWorkflows`).
    // Cron-driven scheduled runs have no session and were gated when scheduled.
    if (userId) {
        const runGate = await checkFeatureForUser(userId, 'workflows');
        if (!runGate.allowed) {
            return { success: false, error: runGate.error || 'Upgrade required' };
        }
    }

    try {
        let output: any = null;
        const inputText = inputData.text || '';

        if (node.type === 'text-input') {
            output = { text: node.data.inputValue || '' };
        } else if (node.type === 'list-picker') {
            // ... list picker logic ...
            const items = node.data.listItems || [];
            const pickCount = node.data.pickCount || 1;

            if (items.length > 0) {
                if (pickCount > 1) {
                    const texts: string[] = [];
                    if (node.data.selectionMode === 'random') {
                        const shuffled = [...items].sort(() => Math.random() - 0.5);
                        for (let i = 0; i < Math.min(pickCount, items.length); i++) {
                            texts.push(shuffled[i]);
                        }
                    } else {
                        const startIdx = node.data.currentIndex || 0;
                        for (let i = 0; i < Math.min(pickCount, items.length); i++) {
                            texts.push(items[(startIdx + i) % items.length]);
                        }
                    }
                    output = { texts, text: texts.join('\n\n') };
                } else {
                    let selectedText = '';
                    if (node.data.selectionMode === 'random') {
                        const randomIdx = Math.floor(Math.random() * items.length);
                        selectedText = items[randomIdx];
                    } else {
                        const idx = (node.data.currentIndex || 0) % items.length;
                        selectedText = items[idx];
                    }
                    output = { text: selectedText };
                }
            } else {
                output = { text: '' };
            }
        } else if (node.type === 'ai-text') {
            if (!userId) return { success: false, error: "Authentication required for AI nodes" };

            const prompt = node.data.userPrompt || '';
            let fullPrompt = inputText ? `${inputText}\n\n${prompt}` : prompt;

            // Inject image category context
            const categoryPrompts: Record<string, string> = {
                'clothing': 'The attached image is a reference for CLOTHING/OUTFIT. Ensure all characters in your response are described as wearing this exact clothing style, fabric, and design details shown in the reference image.',
                'location': 'The attached image is a reference for LOCATION/BACKGROUND. Ensure your response describes scenes set in this exact location, capturing its atmosphere, lighting, and environmental details.',
                'model': 'The attached image is a reference for CHARACTER/MODEL appearance. Ensure all character descriptions match the physical features, pose style, and aesthetic shown in this reference.',
                'style': 'The attached image is a STYLE REFERENCE. Ensure your response adopts the artistic style, color palette, mood, and visual treatment shown in this reference.'
            };

            // Resolve image input
            let image = node.data.image;
            if (inputData.image) {
                image = inputData.image;
            }

            if (image && inputData.imageCategory && inputData.imageCategory !== 'none') {
                const categoryContext = categoryPrompts[inputData.imageCategory];
                if (categoryContext) {
                    fullPrompt = `${categoryContext}\n\n${fullPrompt}`;
                }
            }

            // Memory / Context Slicing
            let contextTexts: string[] = [];
            if (Array.isArray(inputData.texts)) {
                contextTexts = inputData.texts;
            } else if (inputData.text) {
                contextTexts = [inputData.text];
            }

            if (node.data.maxContext && node.data.maxContext > 0 && contextTexts.length > node.data.maxContext) {
                contextTexts = contextTexts.slice(-node.data.maxContext);
            }

            if (contextTexts.length > 0 && inputData.texts) {
                const history = contextTexts.join('\n\n');
                fullPrompt = `${history}\n\n${prompt}`;
            }

            if (node.data.jsonOutput) {
                // JSON structured output — single API call returns array
                const count = node.data.jsonOutputCount || 5;
                const jsonSystemPrompt = (node.data.systemPrompt || '') +
                    `\n\nIMPORTANT: You MUST respond with a valid JSON array containing exactly ${count} items. ` +
                    `Each item should be a complete, standalone text response. ` +
                    `Format: ["item 1 text", "item 2 text", ...]. ` +
                    `Return ONLY the JSON array, no markdown, no explanation, no code fences.`;

                const result = await generateContent(userId, userEmail, {
                    action: 'text',
                    model: node.data.model || 'google/gemini-2.0-flash-001',
                    systemPrompt: jsonSystemPrompt,
                    prompt: fullPrompt,
                    image
                });

                if (result.success && result.text) {
                    try {
                        // Try to parse as JSON array
                        let parsed: string[];
                        const cleaned = result.text.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
                        parsed = JSON.parse(cleaned);
                        if (!Array.isArray(parsed)) {
                            parsed = [result.text];
                        }
                        // Ensure all items are strings
                        const texts = parsed.map(item => typeof item === 'string' ? item : JSON.stringify(item));
                        output = { texts, text: texts.join('\n\n'), jsonItems: texts.length };
                    } catch {
                        // Fallback: split by numbered patterns or newlines
                        const lines = result.text.split(/\n(?=\d+[\.\)]\s)/).filter(l => l.trim());
                        if (lines.length > 1) {
                            const texts = lines.map(l => l.replace(/^\d+[\.\)]\s*/, '').trim());
                            output = { texts, text: texts.join('\n\n'), jsonItems: texts.length };
                        } else {
                            output = { text: result.text, texts: [result.text], jsonItems: 1 };
                        }
                    }
                } else {
                    output = { text: result.text || '', texts: [result.text || ''] };
                }
            } else if (node.data.rerunEnabled && node.data.runTimes && node.data.runTimes > 1) {
                const results: string[] = [];
                const loopPrompt = node.data.loopPrompt || "Make response different from previous responses";

                for (let i = 0; i < node.data.runTimes; i++) {
                    let iterPrompt = fullPrompt;
                    if (i > 0 && results.length > 0) {
                        iterPrompt += `\n\n[System Note: This is iteration ${i + 1} of ${node.data.runTimes}. ${loopPrompt}. You MUST produce something distinctly different from all previous iterations.]`;
                        iterPrompt += `\n\nPrevious iterations (DO NOT repeat these):\n${results.map((t, idx) => `--- Iteration ${idx + 1} ---\n${t}`).join('\n')}`;
                    }
                    const res = await generateContent(userId, userEmail, {
                        action: 'text',
                        model: node.data.model || 'google/gemini-2.0-flash-001',
                        systemPrompt: node.data.systemPrompt || '',
                        prompt: iterPrompt,
                        image
                    });
                    if (res.success && res.text) {
                        results.push(res.text);
                    }
                }
                output = { texts: results, text: results.join('\n\n--- Iteration Break ---\n\n') };

            } else if (node.data.multiOutput && node.data.outputCount) {
                const count = node.data.outputCount;
                const loopPrompt = node.data.loopPrompt || 'Generate a completely different and unique variation';
                const texts: string[] = [];

                for (let i = 0; i < count; i++) {
                    let iterPrompt = fullPrompt;
                    if (i > 0 && texts.length > 0) {
                        iterPrompt += `\n\n[System Note: This is output ${i + 1} of ${count}. ${loopPrompt}. You MUST produce something distinctly different from all previous outputs.]`;
                        iterPrompt += `\n\nPrevious outputs (DO NOT repeat these):\n${texts.map((t, idx) => `--- Output ${idx + 1} ---\n${t}`).join('\n')}`;
                    }
                    const res = await generateContent(userId, userEmail, {
                        action: 'text',
                        model: node.data.model || 'google/gemini-2.0-flash-001',
                        systemPrompt: node.data.systemPrompt || '',
                        prompt: iterPrompt,
                        image
                    });
                    if (res.success && res.text) {
                        texts.push(res.text);
                    }
                }
                output = { texts, text: texts.join('\n\n') };
            } else {
                const result = await generateContent(userId, userEmail, {
                    action: 'text',
                    model: node.data.model || 'google/gemini-2.0-flash-001',
                    systemPrompt: node.data.systemPrompt || '',
                    prompt: fullPrompt,
                    image
                });
                output = { text: result.text || '' };
            }
        } else if (node.type === 'ai-image') {
            if (!userId) return { success: false, error: "Authentication required for AI nodes" };

            const promptTemplate = node.data.prompt || '';
            const incomingTexts = inputData.texts || (inputData.text ? [inputData.text] : []);
            const incomingImages = inputData.images || (inputData.image ? [inputData.image] : []);

            const categoryPrefixes: Record<string, string> = {
                'clothing': 'Generate an image where the subject(s) are wearing the exact clothing/outfit shown in the reference image. Match the fabric, style, and design details precisely. ',
                'location': 'Generate an image set in the exact location/background shown in the reference image. Match the environment, atmosphere, lighting, and architectural details. ',
                'model': 'Generate an image featuring a character with the same appearance, features, and aesthetic as shown in the reference image. ',
                'style': 'Generate an image in the exact artistic style shown in the reference - match the color palette, brushwork, composition style, and visual treatment. '
            };

            let categoryPrefix = '';
            const hasRefImage = incomingImages.length > 0 || node.data.image;
            if (hasRefImage && inputData.imageCategory && inputData.imageCategory !== 'none') {
                categoryPrefix = categoryPrefixes[inputData.imageCategory] || '';
            }

            // Node loop settings control generation count (NOT input counts)
            const imageLoopEnabled = node.data.imageLoopEnabled;
            const imageLoopCount = node.data.imageLoopCount || 1;
            const imageLoopPrompt = node.data.imageLoopPrompt || 'Create a unique variation';

            // Helper to randomly pick from array
            const randomPick = <T>(arr: T[]): T | undefined =>
                arr.length > 0 ? arr[Math.floor(Math.random() * arr.length)] : undefined;

            // Camera best-angles mode generates 12 images at preset angles
            const cameraBestAngles = node.data.cameraAngleEnabled && node.data.cameraBestAngles;

            // Determine how many images to generate:
            // - If cameraBestAngles, generate 12 (one per preset angle)
            // - If multiple texts from upstream, generate one per text (at minimum)
            // - If loop is enabled, use the higher of loop count vs input text count
            // - Otherwise, generate 1
            const hasMultipleInputTexts = incomingTexts.length > 1;
            const genCount = cameraBestAngles
                ? BEST_ANGLES.length
                : hasMultipleInputTexts
                    ? Math.max(incomingTexts.length, imageLoopEnabled ? imageLoopCount : 0)
                    : imageLoopEnabled
                        ? imageLoopCount
                        : 1;

            console.log(`[AI Image] Generating ${genCount} images (loop: ${imageLoopEnabled}, loopCount: ${imageLoopCount}, texts: ${incomingTexts.length}, images: ${incomingImages.length})`);

            const imagePromises = Array.from({ length: genCount }).map((_: unknown, i: number) => {
                // Pick text: cycle through input texts sequentially if multiple exist, otherwise random pick
                const pickedText: string = hasMultipleInputTexts
                    ? (incomingTexts[i % incomingTexts.length] || '')
                    : (randomPick(incomingTexts) || '');
                const pickedImageRaw = randomPick(incomingImages) || node.data.image;
                const pickedImage: string | undefined = typeof pickedImageRaw === 'string' ? pickedImageRaw : undefined;

                // Resolve prompt with picked text
                let resolvedPrompt: string;
                if (!promptTemplate) {
                    // No template — use the incoming text directly as the prompt
                    resolvedPrompt = pickedText;
                } else if (/\{\{[^}]+\}\}/.test(promptTemplate)) {
                    // Template has {{variable}} placeholders — substitute them with the picked text
                    resolvedPrompt = promptTemplate.replace(/\{\{[^}]+\}\}/g, pickedText);
                } else if (pickedText) {
                    // Template exists but no placeholders — combine template with incoming text
                    resolvedPrompt = `${pickedText}\n\n${promptTemplate}`;
                } else {
                    resolvedPrompt = promptTemplate;
                }

                // Add variation instruction for loop iterations after first
                if (i > 0 && imageLoopEnabled) {
                    resolvedPrompt += ` [Variation ${i + 1}: ${imageLoopPrompt}]`;
                }

                // Inject camera angle description if enabled
                let cameraPrefix = '';
                if (node.data.cameraAngleEnabled) {
                    // In best-angles mode, each iteration uses a different preset angle
                    const angle = cameraBestAngles
                        ? BEST_ANGLES[i % BEST_ANGLES.length]
                        : { rotation: node.data.cameraRotation ?? 0, tilt: node.data.cameraTilt ?? 0, zoom: node.data.cameraZoom ?? 20 };
                    const camPrompt = getCameraAnglePrompt(angle.rotation, angle.tilt, angle.zoom);
                    cameraPrefix = `Shot from a ${camPrompt}. `;
                }

                const finalPrompt = categoryPrefix + cameraPrefix + resolvedPrompt;

                console.log(`[AI Image] Iteration ${i + 1}/${genCount} prompt (first 200 chars): "${finalPrompt.substring(0, 200)}..."`);

                // Combine upstream reference image with node's direct reference images
                const nodeRefImages: string[] = Array.isArray(node.data.referenceImages) ? node.data.referenceImages : [];
                const allRefImages = [
                    ...(pickedImage ? [pickedImage] : []),
                    ...nodeRefImages,
                ].filter(Boolean);

                return generateContent(userId, userEmail, {
                    action: 'generate',
                    model: node.data.imageModel || node.data.model || undefined,
                    prompt: finalPrompt,
                    aspectRatio: node.data.aspectRatio || '1:1',
                    quality: node.data.quality || 'standard',
                    image: allRefImages[0],
                    images: allRefImages.length > 1 ? allRefImages : undefined,
                });
            });

            const results = await Promise.all(imagePromises);

            // Log all results for debugging
            results.forEach((r, i) => {
                console.log(`[AI Image] Result ${i}:`, { success: r.success, hasUrl: !!r.imageUrl, error: r.error });
            });

            const allImages = results.map(r => r.imageUrl).filter(url => url) as string[];

            // If no images were generated, propagate the first error
            if (allImages.length === 0) {
                const firstError = results.find(r => r.error)?.error || 'No images generated';
                return { success: false, error: firstError };
            }

            output = { images: allImages, image: allImages[0] || null };
        } else if (node.type === 'telegram') {
            // ... existing telegram logic ...
            const chatId = node.data.chatId;
            if (!chatId) return { success: false, error: "Missing Chat ID" };

            // Use local helper which checks ENV first, then DB
            // Use Flypic_bot (TELEGRAM_DESIGN_BOT_TOKEN), fall back to generic TELEGRAM_BOT_TOKEN
            const token = await getApiKey('TELEGRAM_DESIGN_BOT_TOKEN') || await getApiKey('TELEGRAM_BOT_TOKEN');
            if (!token) return { success: false, error: "Missing Bot Token" };

            const msgs: string[] = [];
            if (node.data.message) {
                msgs.push(node.data.message);
            } else if (inputData.texts && inputData.texts.length > 0) {
                msgs.push(...inputData.texts);
            } else if (inputData.text) {
                msgs.push(inputData.text);
            }

            const imgs = inputData.images || (inputData.image ? [inputData.image] : []);
            const vids = inputData.videos || (inputData.video ? [inputData.video] : []);
            let successCount = 0;
            let failCount = 0;
            let firstError: string | null = null;

            // Send Videos
            for (const vidUrl of vids) {
                if (!vidUrl) continue;
                try {
                    let res: Response;
                    if (vidUrl.startsWith('data:')) {
                        // Base64 video — upload as file
                        const matches = vidUrl.match(/^data:([^;]+);base64,(.+)$/);
                        if (!matches) { failCount++; continue; }
                        const mimeType = matches[1];
                        const binaryData = Buffer.from(matches[2], 'base64');
                        const ext = mimeType.includes('mp4') ? 'mp4' : mimeType.includes('webm') ? 'webm' : 'mp4';
                        const formData = new FormData();
                        formData.append('chat_id', chatId);
                        formData.append('video', new Blob([binaryData], { type: mimeType }), `video.${ext}`);
                        res = await fetch(`https://api.telegram.org/bot${token}/sendVideo`, { method: 'POST', body: formData });
                    } else {
                        // URL — download and re-upload to avoid Telegram access issues
                        const vidRes = await fetch(vidUrl);
                        if (!vidRes.ok) { failCount++; if (!firstError) firstError = `Video download failed: ${vidRes.status}`; continue; }
                        const contentType = vidRes.headers.get('content-type') || 'video/mp4';
                        const binaryData = Buffer.from(await vidRes.arrayBuffer());
                        const ext = contentType.includes('webm') ? 'webm' : 'mp4';
                        const formData = new FormData();
                        formData.append('chat_id', chatId);
                        formData.append('video', new Blob([binaryData], { type: contentType }), `video.${ext}`);
                        res = await fetch(`https://api.telegram.org/bot${token}/sendVideo`, { method: 'POST', body: formData });
                    }
                    if (res.ok) {
                        successCount++;
                    } else {
                        const errorText = await res.text();
                        console.error(`[Telegram] sendVideo failed (${res.status}), url: ${vidUrl.substring(0, 80)}`, errorText);
                        failCount++;
                        if (!firstError) firstError = `Video Error ${res.status}: ${errorText.substring(0, 100)}`;
                    }
                } catch (e: any) { failCount++; if (!firstError) firstError = `Video Net Error: ${e.message}`; }
            }

            // Send Texts
            for (const Text of msgs) {
                if (!Text) continue;
                try {
                    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ chat_id: chatId, text: Text })
                    });
                    if (res.ok) successCount++;
                    else {
                        const errorText = await res.text();
                        failCount++;
                        if (!firstError) firstError = `Msg Error ${res.status}: ${errorText.substring(0, 50)}`;
                    }
                } catch (e: any) { failCount++; if (!firstError) firstError = `Msg Net Error: ${e.message}`; }
            }

            // Send Images — always upload as file to avoid Telegram URL accessibility issues
            for (const imgUrl of imgs) {
                if (!imgUrl) continue;
                try {
                    let binaryData: Buffer;
                    let mimeType = 'image/png';

                    if (imgUrl.startsWith('data:')) {
                        const matches = imgUrl.match(/^data:([^;]+);base64,(.+)$/);
                        if (!matches) { failCount++; continue; }
                        mimeType = matches[1];
                        binaryData = Buffer.from(matches[2], 'base64');
                    } else {
                        // Download the image server-side so Telegram doesn't need to access the URL
                        const imgRes = await fetch(imgUrl);
                        if (!imgRes.ok) { failCount++; if (!firstError) firstError = `Img download failed: ${imgRes.status}`; continue; }
                        const contentType = imgRes.headers.get('content-type');
                        if (contentType) mimeType = contentType;
                        binaryData = Buffer.from(await imgRes.arrayBuffer());
                    }

                    // Telegram sendPhoto only supports JPEG, PNG, GIF (max 10MB)
                    // For WebP or large files, use sendDocument instead
                    const isWebP = mimeType.includes('webp');
                    const isTooLarge = binaryData.length > 10 * 1024 * 1024;
                    const useDocument = isWebP || isTooLarge;

                    const ext = mimeType.includes('jpeg') || mimeType.includes('jpg') ? 'jpg' : mimeType.includes('gif') ? 'gif' : mimeType.includes('webp') ? 'webp' : 'png';
                    const formData = new FormData();
                    formData.append('chat_id', chatId);

                    let res: Response;
                    if (useDocument) {
                        formData.append('document', new Blob([binaryData], { type: mimeType }), `image.${ext}`);
                        res = await fetch(`https://api.telegram.org/bot${token}/sendDocument`, { method: 'POST', body: formData });
                    } else {
                        formData.append('photo', new Blob([binaryData], { type: mimeType }), `image.${ext}`);
                        res = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, { method: 'POST', body: formData });
                    }

                    if (res.ok) {
                        successCount++;
                    } else {
                        const errorText = await res.text();
                        console.error(`[Telegram] sendPhoto failed (${res.status}), mime: ${mimeType}, size: ${binaryData.length}, url: ${imgUrl.substring(0, 80)}`, errorText);
                        // If sendPhoto failed and we haven't tried sendDocument, retry as document
                        if (!useDocument) {
                            const docForm = new FormData();
                            docForm.append('chat_id', chatId);
                            docForm.append('document', new Blob([binaryData], { type: mimeType }), `image.${ext}`);
                            const docRes = await fetch(`https://api.telegram.org/bot${token}/sendDocument`, { method: 'POST', body: docForm });
                            if (docRes.ok) { successCount++; continue; }
                        }
                        failCount++;
                        if (!firstError) firstError = `Img Error ${res.status}: ${errorText.substring(0, 100)}`;
                    }
                } catch (e: any) { failCount++; if (!firstError) firstError = `Img Net Error: ${e.message}`; }
            }

            // Log detailed telegram results
            console.log(`[Telegram Node] Chat: ${chatId} | Messages: ${msgs.length} | Images: ${imgs.length} | Videos: ${vids.length} | Success: ${successCount} | Failed: ${failCount}`);

            return {
                success: successCount > 0 || (msgs.length === 0 && imgs.length === 0),
                output: { 
                    sentTo: chatId, 
                    messageCount: msgs.filter((m: string) => m).length,
                    imageCount: imgs.filter((img: string) => img).length,
                    successCount,
                    failCount,
                    error: firstError || undefined
                },
                error: failCount > 0 ? firstError || 'Some messages failed to send' : undefined
            };

        } else if (node.type === 'image-set') {
            const images = node.data.images || [];
            const count = node.data.pickCount || 1;
            const mode = node.data.mode || 'random';
            const category = node.data.imageCategory || 'none';

            if (images.length === 0) {
                output = { images: [], imageCategory: category };
            } else if (mode === 'all') {
                output = { images: images, imageCategory: category };
            } else if (mode === 'sequential') {
                output = { images: images.slice(0, count), imageCategory: category };
            } else {
                const shuffled = [...images].sort(() => Math.random() - 0.5);
                output = { images: shuffled.slice(0, count), imageCategory: category };
            }
        } else if (node.type === 'ai-video') {
            if (!userId) return { success: false, error: "Authentication required for AI nodes" };

            const promptTemplate = node.data.prompt || '';
            const incomingTexts = inputData.texts || (inputData.text ? [inputData.text] : []);
            const incomingImages = inputData.images || [];

            // Use incoming images as start/end frames if available
            const startFrame = incomingImages[0] || node.data.startFrameImage || inputData.image;
            const endFrame = incomingImages[1] || node.data.endFrameImage;

            let resolvedPrompt = promptTemplate;
            if (incomingTexts.length > 0) {
                resolvedPrompt = incomingTexts.join(' ');
            }

            // Inject camera angle description if enabled
            if (node.data.cameraAngleEnabled) {
                const camPrompt = getCameraAnglePrompt(
                    node.data.cameraRotation ?? 0,
                    node.data.cameraTilt ?? 0,
                    node.data.cameraZoom ?? 20
                );
                resolvedPrompt = `Shot from a ${camPrompt}. ${resolvedPrompt}`;
            }

            // Get video model from database or use default
            const videoModelId = node.data.videoModel || node.data.model || 'minimax/video-01';

            // Higgsfield models run on the user's own Higgsfield key.
            if (isHiggsfieldModel(videoModelId)) {
                const hfKey = await resolveHiggsfieldKey(userId);
                if (hfKey.source !== 'byok' || !hfKey.key) {
                    return { success: false, error: providerSetupMessage('higgsfield') };
                }
                try {
                    await ensureHiggsfieldModelRow(videoModelId, { userId });
                    const durationInt = parseInt(String(node.data.videoDuration ?? '').replace(/[^0-9]/g, ''), 10);
                    const { url } = await runHiggsfield(
                        videoModelId,
                        {
                            prompt: resolvedPrompt,
                            // Higgsfield takes the start frame as a public URL only.
                            imageUrl: typeof startFrame === 'string' && /^https?:\/\//i.test(startFrame) ? startFrame : null,
                            duration: Number.isNaN(durationInt) ? null : durationInt,
                            aspectRatio: node.data.aspectRatio || null,
                        },
                        { userId, key: hfKey.key, maxWaitMs: 300000 }
                    );
                    let finalVideoUrl = url;
                    if (isStorageConfigured()) {
                        try {
                            const videoBlob = await (await fetch(url)).blob();
                            const blob = await put(`video-${userId}-${Date.now()}.mp4`, videoBlob, { access: 'public' });
                            finalVideoUrl = blob.url;
                        } catch (blobError) {
                            console.error('Vercel Blob upload failed:', blobError);
                        }
                    }
                    await prisma.generation.create({
                        data: { userId, prompt: resolvedPrompt, imageUrl: finalVideoUrl, type: 'video', isPublic: false },
                    });
                    output = { video: finalVideoUrl, videos: [finalVideoUrl] };
                } catch (videoError: any) {
                    // Our wait ended while Higgsfield still runs it: adopt as a durable
                    // job (saved to the feed when done), never resubmit.
                    const handed = await handoffHiggsfieldTimeout(videoError, {
                        userId, modelId: videoModelId, kind: 'video', label: videoModelId,
                        output: {
                            prompt: resolvedPrompt, model: videoModelId, generationType: 'video', isPublic: false,
                            keySource: 'byok', creditsUsed: 0, storagePrefix: 'video', contentType: 'video/mp4', ext: 'mp4',
                        },
                    });
                    if (handed) return { success: false, error: handed.message };
                    console.error('Higgsfield video generation error:', videoError);
                    return { success: false, error: videoError.message || 'Video generation failed' };
                }
                return { success: true, output };
            }

            // Pure BYOK: runs on the user's own Replicate key or not at all.
            const videoKey = await resolveReplicateKey(userId);
            const replicateToken = videoKey.key;
            if (videoKey.source !== 'byok' || !replicateToken) {
                return { success: false, error: providerSetupMessage('replicate') };
            }
            
            // Parse model ID (format: "owner/name" or "owner/name:version")
            const [ownerAndName, version] = videoModelId.split(':');
            const [owner, name] = ownerAndName.split('/');

            if (!owner || !name) {
                return { success: false, error: 'Invalid video model ID format' };
            }

            // Build input based on model-specific parameters
            const videoInput: Record<string, any> = {
                prompt: resolvedPrompt,
            };

            const modelLower = videoModelId.toLowerCase();

            // Aspect ratio
            if (node.data.aspectRatio) {
                videoInput.aspect_ratio = node.data.aspectRatio;
            }

            // Duration
            if (node.data.videoDuration) {
                const durationInt = parseInt(String(node.data.videoDuration).replace(/[^0-9]/g, ''), 10);
                if (!isNaN(durationInt)) {
                    videoInput.duration = durationInt;
                }
            }

            // Loop - supported by Luma Ray
            if (node.data.videoLoop && (modelLower.includes('luma') || modelLower.includes('ray'))) {
                videoInput.loop = node.data.videoLoop;
            }

            // Image inputs for image-to-video generation
            if (startFrame) {
                if (modelLower.includes('minimax')) {
                    videoInput.first_frame_image = startFrame;
                } else if (modelLower.includes('luma') || modelLower.includes('ray')) {
                    videoInput.start_image = startFrame;
                } else if (modelLower.includes('kling') || modelLower.includes('kwaivgi')) {
                    videoInput.start_image = startFrame;
                } else {
                    videoInput.image = startFrame;
                }
            }
            
            if (endFrame) {
                if (modelLower.includes('luma') || modelLower.includes('ray')) {
                    videoInput.end_image = endFrame;
                } else if (modelLower.includes('kling') || modelLower.includes('kwaivgi')) {
                    videoInput.end_image = endFrame;
                }
            }

            try {
                // Create the prediction directly via Replicate
                const prediction = await createPrediction(owner, name, videoInput, version, userId);
                const submittedAt = Date.now();

                // Wait inline up to 5 min; past that, adopt the still-running
                // prediction as a durable job (saved to the feed when done).
                let completedPrediction;
                try {
                    completedPrediction = await waitForPrediction(prediction.id, 300000, undefined, userId);
                } catch (waitErr) {
                    const handed = await handoffReplicateTimeout(waitErr, {
                        userId, predictionId: prediction.id, modelId: `${owner}/${name}`, submitModelId: `${owner}/${name}${version ? `:${version}` : ''}`,
                        input: videoInput, kind: 'video', submittedAt,
                        output: {
                            prompt: String(videoInput.prompt ?? '') || 'video', model: `${owner}/${name}`, generationType: 'video', isPublic: false,
                            keySource: 'byok', creditsUsed: 0, storagePrefix: 'video', contentType: 'video/mp4', ext: 'mp4',
                        },
                    });
                    if (handed) return { success: false, error: handed.message };
                    throw waitErr;
                }

                // Extract video URL from output
                let videoUrl: string;
                if (typeof completedPrediction.output === 'string') {
                    videoUrl = completedPrediction.output;
                } else if (Array.isArray(completedPrediction.output) && completedPrediction.output.length > 0) {
                    videoUrl = completedPrediction.output[0];
                } else {
                    return { success: false, error: 'No video generated from model' };
                }

                // Optionally upload to Vercel Blob for permanent storage
                let finalVideoUrl = videoUrl;
                if (isStorageConfigured()) {
                    try {
                        const videoRes = await fetch(videoUrl);
                        const videoBlob = await videoRes.blob();
                        const filename = `video-${userId}-${Date.now()}.mp4`;
                        const blob = await put(filename, videoBlob, { access: 'public' });
                        finalVideoUrl = blob.url;
                    } catch (blobError) {
                        console.error('Vercel Blob upload failed:', blobError);
                        // Continue with original URL
                    }
                }

                await prisma.$transaction([
                    prisma.generation.create({
                        data: {
                            userId: userId,
                            prompt: resolvedPrompt,
                            imageUrl: finalVideoUrl,
                            type: 'video',
                            isPublic: false,
                        }
                    })
                ]);

                output = { video: finalVideoUrl, videos: [finalVideoUrl] };
            } catch (videoError: any) {
                console.error('Video generation error:', videoError);
                return { success: false, error: videoError.message || 'Video generation failed' };
            }
        } else if (node.type === 'motion-control') {
            if (!userId) return { success: false, error: "Authentication required for AI nodes" };

            const referenceImage = inputData.image || node.data.image;
            const referenceVideo = inputData.video || node.data.videos?.[0];

            if (!referenceImage || !referenceVideo) {
                return { success: false, error: "Motion control requires both image and video inputs" };
            }

            // Pure BYOK: runs on the user's own Replicate key or not at all.
            const motionKey = await resolveReplicateKey(userId);
            const replicateToken = motionKey.key;
            if (motionKey.source !== 'byok' || !replicateToken) {
                return { success: false, error: providerSetupMessage('replicate') };
            }

            const MODEL_KEY = "kwaivgi/kling-v2.6-motion-control";
            const prompt = node.data.prompt || '';

            try {
                // Upload image and video to Vercel Blob first (Replicate needs public URLs)
                let imageUrl = referenceImage;
                let videoUrl = referenceVideo;

                if (isStorageConfigured()) {
                    // Upload image if it's base64
                    if (referenceImage.startsWith('data:')) {
                        const matches = referenceImage.match(/^data:([^;]+);base64,(.+)$/);
                        if (matches) {
                            const binaryData = Buffer.from(matches[2], 'base64');
                            const blob = await put(`motion-ctrl/image-${Date.now()}.jpg`, binaryData, { access: 'public' });
                            imageUrl = blob.url;
                        }
                    } else if (!referenceImage.startsWith('http')) {
                        // Fetch and re-upload for consistent URLs
                        const imgRes = await fetch(referenceImage);
                        const imgBlob = await imgRes.blob();
                        const blob = await put(`motion-ctrl/image-${Date.now()}.jpg`, imgBlob, { access: 'public' });
                        imageUrl = blob.url;
                    }

                    // Upload video if needed
                    if (referenceVideo.startsWith('data:')) {
                        const matches = referenceVideo.match(/^data:([^;]+);base64,(.+)$/);
                        if (matches) {
                            const binaryData = Buffer.from(matches[2], 'base64');
                            const blob = await put(`motion-ctrl/video-${Date.now()}.mp4`, binaryData, { access: 'public' });
                            videoUrl = blob.url;
                        }
                    }
                }

                // Parse model ID
                const [ownerAndName, version] = MODEL_KEY.split(':');
                const [owner, name] = ownerAndName.split('/');

                // Call Replicate directly
                const motionInput = {
                    image: imageUrl,
                    video: videoUrl,
                    prompt: prompt,
                    mode: 'std', // or 'pro' for 1080p
                };

                const prediction = await createPrediction(owner, name, motionInput, version, userId);
                const submittedAt = Date.now();

                // Wait inline up to 5 min; past that, adopt the still-running
                // prediction as a durable job (saved to the feed when done).
                let completedPrediction;
                try {
                    completedPrediction = await waitForPrediction(prediction.id, 300000, undefined, userId);
                } catch (waitErr) {
                    const handed = await handoffReplicateTimeout(waitErr, {
                        userId, predictionId: prediction.id, modelId: `${owner}/${name}`, submitModelId: `${owner}/${name}${version ? `:${version}` : ''}`,
                        input: motionInput, kind: 'motion-transfer', submittedAt,
                        output: {
                            prompt: String(motionInput.prompt ?? '') || 'motion', model: `${owner}/${name}`, generationType: 'video', isPublic: false,
                            keySource: 'byok', creditsUsed: 0, storagePrefix: 'motion-transfer/kling', contentType: 'video/mp4', ext: 'mp4',
                        },
                    });
                    if (handed) return { success: false, error: handed.message };
                    throw waitErr;
                }

                // Extract video URL from output
                let resultVideoUrl: string;
                if (typeof completedPrediction.output === 'string') {
                    resultVideoUrl = completedPrediction.output;
                } else if (Array.isArray(completedPrediction.output) && completedPrediction.output.length > 0) {
                    resultVideoUrl = completedPrediction.output[0];
                } else {
                    return { success: false, error: 'No video generated from motion control' };
                }

                // Upload result to Blob for permanent storage
                let finalVideoUrl = resultVideoUrl;
                if (isStorageConfigured()) {
                    try {
                        const videoRes = await fetch(resultVideoUrl);
                        const videoBlob = await videoRes.blob();
                        const blob = await put(`motion-ctrl/result-${userId}-${Date.now()}.mp4`, videoBlob, { access: 'public' });
                        finalVideoUrl = blob.url;
                    } catch (blobError) {
                        console.error('Vercel Blob upload failed:', blobError);
                    }
                }

                await prisma.$transaction([
                    prisma.generation.create({
                        data: {
                            userId: userId,
                            prompt: prompt || 'Motion control transfer',
                            imageUrl: finalVideoUrl,
                            type: 'video',
                            isPublic: false,
                        }
                    })
                ]);

                output = { video: finalVideoUrl, videos: [finalVideoUrl] };
            } catch (motionError: any) {
                console.error('Motion control error:', motionError);
                return { success: false, error: motionError.message || 'Motion transfer failed' };
            }
        } else if (node.type === 'condition') {
            // Condition node: routes input based on condition evaluation
            const inputText = inputData.text || '';
            const conditionType = node.data.conditionType || 'contains';
            const conditionValue = node.data.conditionValue || '';
            const threshold = node.data.conditionThreshold || 0;
            const randomSplit = node.data.randomSplit || 50;

            let conditionMet = false;

            switch (conditionType) {
                case 'contains':
                    // Check if input text contains the specified value
                    conditionMet = inputText.toLowerCase().includes(conditionValue.toLowerCase());
                    break;

                case 'length':
                    // Check if input text length exceeds threshold
                    conditionMet = inputText.length > threshold;
                    break;

                case 'random':
                    // Random split based on percentage (0-100)
                    conditionMet = Math.random() * 100 < randomSplit;
                    break;

                default:
                    conditionMet = false;
            }

            // Output includes the original text plus routing info
            output = {
                text: inputText,
                conditionMet,
                branch: conditionMet ? 'yes' : 'no',
                conditionType,
                conditionValue: conditionType === 'contains' ? conditionValue : 
                                conditionType === 'length' ? threshold : randomSplit
            };
        }

        return { success: true, output };
    } catch (e: any) {
        console.error("Execute Workflow Node Error:", e);
        return { success: false, error: e.message };
    }
}

// Execute a visual workflow
export async function executeVisualWorkflow(nodes: WorkflowNode[], connections: ExtendedConnection[]) {
    // ... existing implementation implementation using executeNode logic internally if we wanted to refactor completely, 
    // but for now keeping it as legacy or batch mode.
    // To allow reuse, we could update this to use executeNode, but let's leave it for now.

    // ... (rest of executeVisualWorkflow omitted for brevity, logic is duplicated but that's fine for now)

    const user = await currentUser();
    if (!user) throw new Error("Unauthorized");

    // Build execution order from connections (topological sort)
    const nodeMap = new Map(nodes.map(n => [n.id, n]));
    const inDegree = new Map<string, number>();
    const adjacency = new Map<string, string[]>();

    nodes.forEach(n => {
        inDegree.set(n.id, 0);
        adjacency.set(n.id, []);
    });

    connections.forEach(c => {
        adjacency.get(c.sourceId)?.push(c.targetId);
        inDegree.set(c.targetId, (inDegree.get(c.targetId) || 0) + 1);
    });

    const queue: string[] = [];
    inDegree.forEach((deg, id) => {
        if (deg === 0) queue.push(id);
    });

    const executionOrder: string[] = [];
    while (queue.length > 0) {
        const nodeId = queue.shift()!;
        executionOrder.push(nodeId);
        for (const next of adjacency.get(nodeId) || []) {
            inDegree.set(next, (inDegree.get(next) || 0) - 1);
            if (inDegree.get(next) === 0) queue.push(next);
        }
    }

    // Execute nodes in order, collecting outputs
    const outputs = new Map<string, any>();
    const results: { nodeId: string; type: string; output: any }[] = [];

    for (const nodeId of executionOrder) {
        const node = nodeMap.get(nodeId);
        if (!node) continue;

        let inputData: any = {};
        // Find incoming connections and extract multimodal data
        const incomingConns = connections.filter(c => c.targetId === nodeId);
        const incomingTexts: string[] = [];
        const incomingImages: string[] = [];

        for (const conn of incomingConns) {
            const sourceOutput = outputs.get(conn.sourceId);
            if (sourceOutput) {
                // Text extraction
                if (sourceOutput.texts && conn.sourcePort !== undefined) {
                    incomingTexts.push(sourceOutput.texts[conn.sourcePort]);
                } else if (sourceOutput.text) {
                    incomingTexts.push(sourceOutput.text);
                }

                // Image extraction
                if (Array.isArray(sourceOutput.images) && sourceOutput.images.length > 0) {
                    incomingImages.push(...sourceOutput.images);
                } else if (sourceOutput.image) {
                    incomingImages.push(sourceOutput.image);
                }
            }
        }

        if (incomingTexts.length > 0) {
            inputData.text = incomingTexts.join('\n\n');
            inputData.texts = incomingTexts;
        }

        if (incomingImages.length > 0) {
            inputData.image = incomingImages[0];
            inputData.images = incomingImages;
        }

        // ----------------------------------------------------------------
        // Server-Side Variable Resolution
        // ----------------------------------------------------------------
        // We need to resolve {{nodeId.output}} variables in specific fields
        // strictly before execution.
        const resolvedData = { ...node.data };

        // Helper to find output by ID in our map
        const findOutput = (id: string) => outputs.get(id);

        const resolve = (text: string) => {
            if (!text) return '';
            return text.replace(/\{\{([^}]+)\}\}/g, (match, path) => {
                const parts = path.match(/^(.+)\.output(?:\[(\d+)\])?$/);
                if (!parts) return match;

                const sourceId = parts[1];
                const index = parts[2] ? parseInt(parts[2]) : undefined;

                const result = findOutput(sourceId);
                if (!result) return '';

                if (index !== undefined) {
                    if (typeof result === 'object' && result !== null && 'texts' in result && Array.isArray(result.texts) && result.texts[index]) {
                        return result.texts[index];
                    }
                    return '';
                } else {
                    if (typeof result === 'string') return result;
                    if (typeof result === 'object' && result.text) return result.text;
                    return JSON.stringify(result);
                }
            });
        };

        if (node.type === 'ai-text' && typeof resolvedData.userPrompt === 'string') {
            resolvedData.userPrompt = resolve(resolvedData.userPrompt);
        }
        if (node.type === 'ai-image' && typeof resolvedData.prompt === 'string') {
            resolvedData.prompt = resolve(resolvedData.prompt);
        }
        if (node.type === 'telegram' && typeof resolvedData.message === 'string') {
            resolvedData.message = resolve(resolvedData.message);
        }

        // Pass resolved data to the node execution
        // We create a temporary node object with resolved data
        const nodeToExecute = { ...node, data: resolvedData };

        const executionResult = await executeNode(nodeToExecute, inputData);

        if (executionResult.success) {
            outputs.set(nodeId, executionResult.output);
            results.push({ nodeId, type: node.type, output: executionResult.output });
        } else {
            // Log error but continue? Or stop?
            // For now, push error result
            results.push({ nodeId, type: node.type, output: { error: executionResult.error } });
        }
    }

    return { success: true, results };
}

// Execute a visual workflow with real-time progress updates
export async function executeVisualWorkflowWithProgress(
    workflowId: string,
    scheduleId: string
) {
    const { updateExecutionProgress } = await import('./scheduledWorkflowActions');

    const user = await currentUser();
    if (!user) throw new Error("Unauthorized");
    await assertFeatureForUser(user.id, 'workflows');

    // Get the workflow
    const delegate = getVisualWorkflowDelegate();
    if (!delegate) throw new Error("Model not available");

    const workflow = await delegate.findUnique({
        where: { id: workflowId },
    });

    if (!workflow) throw new Error("Workflow not found");

    // Increment run count
    await delegate.update({ where: { id: workflowId }, data: { runCount: { increment: 1 } } }).catch(() => {});

    const nodes = workflow.nodes as WorkflowNode[];
    const connections = workflow.connections as ExtendedConnection[];

    // Build execution order (topological sort)
    const nodeMap = new Map(nodes.map(n => [n.id, n]));
    const inDegree = new Map<string, number>();
    const adjacency = new Map<string, string[]>();

    nodes.forEach(n => {
        inDegree.set(n.id, 0);
        adjacency.set(n.id, []);
    });

    connections.forEach(c => {
        adjacency.get(c.sourceId)?.push(c.targetId);
        inDegree.set(c.targetId, (inDegree.get(c.targetId) || 0) + 1);
    });

    const queue: string[] = [];
    inDegree.forEach((deg, id) => {
        if (deg === 0) queue.push(id);
    });

    const executionOrder: string[] = [];
    while (queue.length > 0) {
        const nodeId = queue.shift()!;
        executionOrder.push(nodeId);
        for (const next of adjacency.get(nodeId) || []) {
            inDegree.set(next, (inDegree.get(next) || 0) - 1);
            if (inDegree.get(next) === 0) queue.push(next);
        }
    }

    // Execute nodes with progress tracking
    const outputs = new Map<string, any>();
    const completedNodes: string[] = [];
    const nodeResults: Record<string, any> = {};
    const nodeErrors: Record<string, string> = {};

    // Fetch overrides once before execution
    let overrides: Record<string, any> = {};
    if (scheduleId) {
        try {
            const { getScheduledWorkflowById } = await import('./scheduledWorkflowActions');
            const scheduleItem = await getScheduledWorkflowById(scheduleId);
            if (scheduleItem?.formData) {
                overrides = scheduleItem.formData as Record<string, any>;
            }
        } catch (err) {
            console.error('Failed to fetch scheduled workflow overrides:', err);
        }
    }

    for (const nodeId of executionOrder) {
        const originalNode = nodeMap.get(nodeId);
        if (!originalNode) continue;

        // Update progress: starting this node
        const startTime = Date.now();
        await updateExecutionProgress(scheduleId, {
            currentNode: nodeId,
            completedNodes: [...completedNodes],
            nodeResults,
            nodeErrors,
        });

        // Apply Overrides to a copy of the node
        const node = { ...originalNode, data: { ...originalNode.data } };

        if (node.type === 'text-input') {
            if (overrides[`text_${nodeId}`] !== undefined) node.data.inputValue = overrides[`text_${nodeId}`];
        } else if (node.type === 'list-picker') {
            if (overrides[`picker_${nodeId}`]) node.data.listItems = overrides[`picker_${nodeId}`];
            if (overrides[`pickCount_${nodeId}`]) node.data.pickCount = overrides[`pickCount_${nodeId}`];
            if (overrides[`selectionMode_${nodeId}`]) node.data.selectionMode = overrides[`selectionMode_${nodeId}`];
        } else if (node.type === 'image-set') {
            if (overrides[`images_${nodeId}`]) node.data.images = overrides[`images_${nodeId}`];
            if (overrides[`pickCount_${nodeId}`]) node.data.pickCount = overrides[`pickCount_${nodeId}`];
            if (overrides[`selectionMode_${nodeId}`]) node.data.selectionMode = overrides[`selectionMode_${nodeId}`];
        } else if (node.type === 'telegram') {
            if (overrides[`telegram_chatId_${nodeId}`] !== undefined) node.data.chatId = overrides[`telegram_chatId_${nodeId}`];
            if (overrides[`telegram_message_${nodeId}`] !== undefined) node.data.message = overrides[`telegram_message_${nodeId}`];
        } else if (node.type === 'ai-image') {
            if (overrides[`imgLoop_${nodeId}`] !== undefined) node.data.imageLoopEnabled = overrides[`imgLoop_${nodeId}`];
            if (overrides[`imgLoopCount_${nodeId}`] !== undefined) node.data.imageLoopCount = overrides[`imgLoopCount_${nodeId}`];
            if (overrides[`imgLoopPrompt_${nodeId}`] !== undefined) node.data.imageLoopPrompt = overrides[`imgLoopPrompt_${nodeId}`];
        } else if (node.type === 'ai-text') {
            if (overrides[`txtRerun_${nodeId}`] !== undefined) node.data.rerunEnabled = overrides[`txtRerun_${nodeId}`];
            if (overrides[`txtRunTimes_${nodeId}`] !== undefined) node.data.runTimes = overrides[`txtRunTimes_${nodeId}`];
            if (overrides[`txtLoopPrompt_${nodeId}`] !== undefined) node.data.loopPrompt = overrides[`txtLoopPrompt_${nodeId}`];
        }

        try {
            let inputData: any = {};
            const incomingConns = connections.filter(c => c.targetId === nodeId);
            const incomingTexts: string[] = [];
            const incomingImages: string[] = [];

            for (const conn of incomingConns) {
                const sourceOutput = outputs.get(conn.sourceId);
                if (sourceOutput) {
                    if (sourceOutput.texts && conn.sourcePort !== undefined) {
                        // Specific port selected — push that single output
                        const val = sourceOutput.texts[conn.sourcePort];
                        if (val !== undefined && val !== null) incomingTexts.push(val);
                    } else if (Array.isArray(sourceOutput.texts) && sourceOutput.texts.length > 1) {
                        // Multi-output node without specific port — push ALL texts individually
                        incomingTexts.push(...sourceOutput.texts.filter((t: any) => t !== undefined && t !== null));
                    } else if (sourceOutput.text) {
                        incomingTexts.push(sourceOutput.text);
                    }
                    if (Array.isArray(sourceOutput.images) && sourceOutput.images.length > 0) {
                        const validImages = sourceOutput.images.filter((img: any) => img);
                        incomingImages.push(...validImages);
                    } else if (sourceOutput.image) {
                        incomingImages.push(sourceOutput.image);
                    }
                }
            }

            if (incomingTexts.length > 0) {
                // Double check filter to satisfy Prisma
                const validTexts = incomingTexts.filter(t => t !== undefined && t !== null);
                inputData.text = validTexts.join('\n\n');
                inputData.texts = validTexts;
            }
            if (incomingImages.length > 0) {
                const validImages = incomingImages.filter(i => i !== undefined && i !== null);
                if (validImages.length > 0) {
                    inputData.image = validImages[0];
                    inputData.images = validImages;
                }
            }

            const execResult = await executeNode(node, inputData);

            if (execResult.success) {
                outputs.set(nodeId, execResult.output);
                completedNodes.push(nodeId);
                nodeResults[nodeId] = {
                    type: node.type,
                    label: node.data?.label || node.type,
                    success: true,
                    outputPreview: typeof execResult.output?.text === 'string' ? execResult.output.text.substring(0, 100) : (execResult.output?.images ? `[${execResult.output.images.length} Images]` : null),
                    startTime,
                    endTime: Date.now(),
                    duration: Date.now() - startTime,
                    inputData,
                    output: execResult.output
                };
            } else {
                throw new Error(execResult.error || "Unknown execution error");
            }
        } catch (error: any) {
            completedNodes.push(nodeId);
            nodeErrors[nodeId] = error.message;
            nodeResults[nodeId] = {
                type: node.type,
                label: node.data?.label || node.type,
                success: false,
                error: error.message,
                startTime,
                endTime: Date.now(),
                duration: Date.now() - startTime
            };
        }
    }

    // Final progress update: all done
    await updateExecutionProgress(scheduleId, {
        currentNode: null,
        completedNodes,
        nodeResults,
        nodeErrors,
    });

    // Import and call completeScheduledWorkflow to update final status
    const { completeScheduledWorkflow } = await import('./scheduledWorkflowActions');
    const hasErrors = Object.keys(nodeErrors).length > 0;
    await completeScheduledWorkflow(
        scheduleId,
        !hasErrors,
        { nodeResults },
        hasErrors ? 'One or more nodes failed' : undefined
    );

    return { success: !hasErrors, nodeResults, nodeErrors };
}

// Text generation using OpenRouter or Google Gemini API
// Helper to get API key with DB fallback
async function getApiKey(keyName: string): Promise<string | undefined> {
    // BYOK first: when a signed-in user has their own key for this provider,
    // use it. Outside a request (cron) there is no session → platform key.
    const byokProvider = keyName === 'OPENROUTER_API_KEY' ? 'openrouter' : keyName === 'GEMINI_API_KEY' ? 'gemini' : null;
    if (byokProvider) {
        const signedIn = await currentUser().catch(() => null);
        const resolved = await resolveProviderKey(signedIn?.id, byokProvider);
        if (resolved.key) return resolved.key;
        // Pure BYOK: a signed-in user never falls back to the platform key.
        if (signedIn) throw new ProviderSetupRequiredError(byokProvider);
    }
    let key = process.env[keyName];
    if (!key) {
        const config = await prisma.config.findUnique({
            where: { key: keyName }
        });
        key = config?.value;
    }
    return key;
}

// Text generation using OpenRouter or Google Gemini API
async function generateText(model: string, systemPrompt: string, userPrompt: string, image?: string) {
    const openRouterKey = await getApiKey('OPENROUTER_API_KEY');
    const googleKey = await getApiKey('GEMINI_API_KEY') || await getApiKey('GOOGLE_API_KEY');

    let targetModel = model || 'google/gemini-2.0-flash-001';

    // Try OpenRouter first if available
    if (openRouterKey) {
        try {
            const messages: any[] = [];
            if (systemPrompt) messages.push({ role: "system", content: systemPrompt });

            if (image) {
                messages.push({
                    role: "user",
                    content: [
                        { type: "text", text: userPrompt },
                        { type: "image_url", image_url: { url: image } }
                    ]
                });
            } else {
                messages.push({ role: "user", content: userPrompt });
            }

            const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
                method: "POST",
                headers: {
                    "Authorization": `Bearer ${openRouterKey}`,
                    "Content-Type": "application/json",
                    "HTTP-Referer": process.env.NEXT_PUBLIC_SITE_URL || "https://nanocanvas.com",
                    "X-Title": "Nanocanvas"
                },
                body: JSON.stringify({
                    model: targetModel,
                    messages
                })
            });

            if (response.ok) {
                const data = await response.json();
                if (data.choices?.[0]?.message?.content) {
                    return { text: data.choices[0].message.content };
                }
            } else {
                console.warn('OpenRouter API error:', response.status, await response.text());
            }
        } catch (e) {
            console.error('OpenRouter generation failed:', e);
        }
    }

    // Fallback to Direct Google API
    if (googleKey) {
        const googleModel = targetModel.replace('google/', '');
        try {
            const parts: any[] = [];
            if (systemPrompt) parts.push({ text: systemPrompt });
            // Simplified fallback for now
            parts.push({ text: userPrompt });

            const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${googleModel}:generateContent?key=${googleKey}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    contents: [{ role: "user", parts }],
                    generationConfig: { maxOutputTokens: 2000, temperature: 0.7 }
                })
            });

            if (response.ok) {
                const data = await response.json();
                if (data.candidates?.[0]?.content?.parts?.[0]?.text) {
                    return { text: data.candidates[0].content.parts[0].text };
                }
            } else {
                console.warn('Google API error:', response.status, await response.text());
            }
        } catch (e) {
            console.error('Google generation failed:', e);
        }
    }

    return { text: `[Error: Failed to generate text. Ensure OPENROUTER_API_KEY or GEMINI_API_KEY is configured in Env or Settings. Model: ${targetModel}]` };
}

// Multi-output text generation
async function generateMultipleTexts(model: string, systemPrompt: string, userPrompt: string, count: number) {
    if (count > 5) count = 5;
    const promises = Array.from({ length: count }, () => generateText(model, systemPrompt, userPrompt));
    const results = await Promise.all(promises);
    const texts = results.map(r => r.text);
    return { texts, text: texts.join('\n\n---\n\n') };
}

// Image generation using OpenRouter
export async function generateImage(model: string, prompt: string, aspectRatio: string, image?: string) {
    const apiKey = await getApiKey('OPENROUTER_API_KEY');

    if (!apiKey) {
        console.warn("OPENROUTER_API_KEY is missing from Env and DB");
        return { images: [`https://placehold.co/1024x1024/FF0000/FFF?text=MISSING_API_KEY`] };
    }

    let width = 1024;
    let height = 1024;
    if (aspectRatio) {
        switch (aspectRatio) {
            case '1:1': width = 1024; height = 1024; break;
            case '2:3': width = 832; height = 1248; break;
            case '3:2': width = 1248; height = 832; break;
            case '3:4': width = 864; height = 1184; break;
            case '4:3': width = 1184; height = 864; break;
            case '4:5': width = 896; height = 1152; break;
            case '5:4': width = 1152; height = 896; break;
            case '9:16': width = 768; height = 1344; break;
            case '16:9': width = 1344; height = 768; break;
            case '21:9': width = 1536; height = 672; break;
            default: width = 1024; height = 1024; break;
        }
    }

    try {
        const body: any = {
            model: model,
            messages: [{
                role: "user",
                content: image ?
                    [
                        { type: "image_url", image_url: { url: image } },
                        { type: "text", text: prompt }
                    ] :
                    prompt
            }],
            modalities: ["image", "text"],
            width,
            height
        };

        if (aspectRatio) {
            body.image_config = { aspect_ratio: aspectRatio };
        }

        const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
            method: "POST",
            headers: {
                "Authorization": `Bearer ${apiKey}`,
                "Content-Type": "application/json",
                "HTTP-Referer": process.env.NEXT_PUBLIC_SITE_URL || "https://nanocanvas.com",
                "X-Title": "Nanocanvas"
            },
            body: JSON.stringify(body)
        });

        if (response.ok) {
            const data = await response.json();
            // OpenRouter image response often in choices[0].message.images or content url
            const imageUrl = data.choices?.[0]?.message?.images?.[0]?.image_url?.url;

            if (imageUrl) {
                return { images: [imageUrl] };
            } else {
                console.warn("No image URL in response", data);
            }
        } else {
            console.warn("Image Generation API Error", response.status, await response.text());
        }

    } catch (e) {
        console.error("Image generation failed", e);
    }

    // Fallback error image
    return { images: [`https://placehold.co/1024x1024/700/FFF?text=Error`] };
}


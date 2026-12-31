/**
 * MCP server factory. One server instance is created per request so each
 * tool handler closes over a single authenticated user context — that way the
 * stateless transport doesn't have to thread userId through tool args.
 */

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { ResolvedToken } from './auth';
import { runImageGeneration, pollJob } from './services/generate';
import { runVideoGeneration, runMotionTransfer } from './services/video';
import { runWorkflow } from './services/workflows';
import {
    listGenerations,
    searchGenerations,
    getGeneration,
    getCreditsBalance,
    listModels,
    listWorkflows,
    getUsageSummary,
} from './services/queries';
import { runAutopilotPlanner, PlannerError, type KnownAlias } from '@/lib/agent-autonomy/planner';
import { remoteChannel } from '@/lib/agent-autonomy/remote-channel';
import { runAutopilot } from './autopilot-runner';
import { getAutopilotFallbackMode } from './config';
import { getJob, listJobs, cancelJob, retryJob } from './services/jobs';
import { listAssets, createAsset, deleteAsset, listProjects, createProject, deleteProject } from './services/library';
import { listPresets, createPreset, updatePreset, deletePreset } from './services/presets';
import { getCostEstimate } from './services/billing';
import { listScheduledWorkflows, cancelScheduledWorkflow } from './services/scheduled';
import { parseTrimRequest } from '@/lib/video-trim';
import { trimVideo } from '@/lib/video-trim-service';

const SERVER_NAME = 'flypic';
const SERVER_VERSION = '0.1.0';

export interface McpServerContext {
    user: ResolvedToken;
    /** Origin of the incoming request — used to build studio deep links. */
    baseUrl: string;
}

export function createMcpServer(ctx: McpServerContext): McpServer {
    const server = new McpServer(
        { name: SERVER_NAME, version: SERVER_VERSION },
        {
            instructions:
                'Flypic MCP server. Use these tools to generate images and videos, manage generation jobs (status/cancel/retry) and estimate what a provider will bill for them, trim videos (free, e.g. to fit a reference-to-video duration limit), browse and search your generation history, organize a library of assets/projects/prompt presets, check the plan and its unlocked features, list/run workflows and scheduled runs, and pull metadata about installed AI models. The autopilot_* tools drive the studio UI: autopilot_run is autopilot-first (drives a live signed-in tab when one is attached) and otherwise completes the request via a non-visible headless fallback — the response reports which mode/engine actually ran.',
        },
    );

    // ─── generate_image ──────────────────────────────────────────
    server.registerTool(
        'generate_image',
        {
            title: 'Generate an image',
            description:
                'Generate an image from a text prompt. Optionally pass reference images, a target aspect ratio, a quality tier, or a specific model id. Reference images are only used by models with acceptsReference:true in list_models (e.g. Qwen Image 3 Edit, Marketing Studio Image, Nano Banana, GPT Image); passing them to a text-only model (e.g. higgsfield/soul) returns a reference_not_supported error listing models to use instead. Returns the rendered image URL (or a job id when the request gets queued).',
            inputSchema: {
                prompt: z.string().min(1).describe('What you want generated.'),
                model: z.string().optional().describe('AI model id (see list_models). Defaults to the user\'s configured model.'),
                aspectRatio: z
                    .enum(['1:1', '16:9', '9:16', '4:3', '3:4', '4:5', '3:2', '2:3', '21:9', '5:4', '1:2', '2:1'])
                    .optional(),
                quality: z.enum(['standard', 'hd', 'ultra']).optional(),
                referenceImages: z
                    .array(z.string().url())
                    .max(6)
                    .optional()
                    .describe('Optional reference image URLs the model should condition on. Requires a model with acceptsReference:true (see list_models); up to its maxReferences are forwarded.'),
                count: z.number().int().min(1).max(4).optional(),
            },
        },
        async (args) => {
            const result = await runImageGeneration({
                userId: ctx.user.userId,
                userEmail: ctx.user.email,
                prompt: args.prompt,
                model: args.model,
                aspectRatio: args.aspectRatio,
                quality: args.quality,
                referenceImages: args.referenceImages,
                count: args.count,
            });
            return formatGenerateResult(result);
        },
    );

    // ─── edit_image ──────────────────────────────────────────────
    server.registerTool(
        'edit_image',
        {
            title: 'Edit an image',
            description:
                'Edit an existing image. Provide the image URL and a natural-language description of the edit. Optionally include extra reference images.',
            inputSchema: {
                imageUrl: z.string().url().describe('URL of the image to edit. Use get_generation or list_generations to find one.'),
                prompt: z.string().min(1).describe('Describe the edit you want.'),
                model: z.string().optional(),
                quality: z.enum(['standard', 'hd', 'ultra']).optional(),
                referenceImages: z.array(z.string().url()).max(6).optional(),
            },
        },
        async (args) => {
            const result = await runImageGeneration({
                userId: ctx.user.userId,
                userEmail: ctx.user.email,
                prompt: args.prompt,
                action: 'edit',
                image: args.imageUrl,
                model: args.model,
                quality: args.quality,
                referenceImages: args.referenceImages,
            });
            return formatGenerateResult(result);
        },
    );

    // ─── generate_video ──────────────────────────────────────────
    server.registerTool(
        'generate_video',
        {
            title: 'Generate a video',
            description:
                'Generate a short video from a prompt (and optional starting image). Models that take a source/reference video (list_models shows videoInput — e.g. Genjutsu, Kling motion control, Seedance video edit/reference, Grok Imagine video edit) also accept videoUrl; any other model rejects it. Synchronous — returns when the video is ready, which may take 30–120s.',
            inputSchema: {
                prompt: z.string().describe('Required, except for video-driven models given a videoUrl (e.g. motion transfer).'),
                model: z.string().optional().describe('Video model id (see list_models with type=video).'),
                duration: z.string().regex(/^\d{1,2}$/).optional().describe('Duration in seconds, e.g. "5".'),
                aspectRatio: z.string().optional(),
                startImage: z.string().url().optional().describe('Image-to-video starting frame URL.'),
                referenceImages: z.array(z.string().url()).max(6).optional().describe('Extra reference image URLs (Higgsfield models send them after the start frame).'),
                videoUrl: z.string().url().optional().describe('Source/reference video URL (public https) — only for models with video input.'),
                isPublic: z.boolean().optional().describe('Whether the resulting video appears in the public feed.'),
            },
        },
        async (args) => {
            const result = await runVideoGeneration({
                videoUrl: args.videoUrl,
                userId: ctx.user.userId,
                userEmail: ctx.user.email,
                prompt: args.prompt,
                modelId: args.model,
                duration: args.duration,
                aspectRatio: args.aspectRatio,
                startImage: args.startImage,
                referenceImages: args.referenceImages,
                isPublic: args.isPublic,
            });
            if (result.kind === 'video') {
                return {
                    content: [
                        { type: 'text', text: `Generated ${args.duration ?? '5'}s video.` },
                        { type: 'text', text: result.videoUrl },
                    ],
                };
            }
            if (result.kind === 'job') {
                return {
                    content: [
                        { type: 'text', text: `${result.message} Call poll_job with jobId="${result.jobId}" (it can take several minutes).` },
                    ],
                };
            }
            return errorBlock(result.error);
        },
    );

    // ─── motion_transfer ─────────────────────────────────────────
    server.registerTool(
        'motion_transfer',
        {
            title: 'Motion transfer (Higgsfield Genjutsu)',
            description:
                "Keep a source video's motion and re-perform it with a new character: Higgsfield Genjutsu, run on the user's own Higgsfield key. Source video 4–30s (longer is trimmed to 30s), 1–8 character images, all public https URLs. Synchronous — can take several minutes.",
            inputSchema: {
                videoUrl: z.string().url().describe('Source video whose motion is kept (public https, 4–30s).'),
                characterImages: z.array(z.string().url()).min(1).max(8).describe('Character reference images (public https), in order.'),
                prompt: z.string().max(10000).optional(),
                resolution: z.enum(['480p', '720p', '1080p']).optional(),
                isPublic: z.boolean().optional(),
            },
        },
        async (args) => {
            const result = await runMotionTransfer({
                userId: ctx.user.userId,
                userEmail: ctx.user.email,
                videoUrl: args.videoUrl,
                characterImages: args.characterImages,
                prompt: args.prompt,
                resolution: args.resolution,
                isPublic: args.isPublic,
            });
            if (result.kind === 'video') {
                return { content: [{ type: 'text', text: 'Motion transfer done.' }, { type: 'text', text: result.videoUrl }] };
            }
            if (result.kind === 'job') return { content: [{ type: 'text', text: `${result.message} Call poll_job with jobId="${result.jobId}".` }] };
            return errorBlock(result.error);
        },
    );

    // ─── list_generations ────────────────────────────────────────
    server.registerTool(
        'list_generations',
        {
            title: 'List generations',
            description: 'Paginated history of the user\'s past generations (newest first).',
            inputSchema: {
                limit: z.number().int().min(1).max(100).optional(),
                cursor: z.string().nullable().optional().describe('Pass the previous response\'s nextCursor for the next page.'),
                mediaType: z.enum(['image', 'video']).optional(),
            },
        },
        async (args) => {
            const data = await listGenerations({
                userId: ctx.user.userId,
                limit: args.limit,
                cursor: args.cursor ?? null,
                mediaType: args.mediaType ?? null,
            });
            return jsonBlock(data);
        },
    );

    // ─── search_generations ──────────────────────────────────────
    server.registerTool(
        'search_generations',
        {
            title: 'Search generations',
            description: 'Keyword search over the user\'s past generation prompts.',
            inputSchema: {
                query: z.string().min(1),
                limit: z.number().int().min(1).max(40).optional(),
                mediaType: z.enum(['image', 'video']).optional(),
            },
        },
        async (args) => {
            const data = await searchGenerations({
                userId: ctx.user.userId,
                query: args.query,
                limit: args.limit,
                mediaType: args.mediaType ?? null,
            });
            return jsonBlock(data);
        },
    );

    // ─── get_generation ──────────────────────────────────────────
    server.registerTool(
        'get_generation',
        {
            title: 'Get a generation',
            description: 'Fetch a single generation by id (must be owned by the authenticated user).',
            inputSchema: { id: z.string() },
        },
        async ({ id }) => {
            const row = await getGeneration({ userId: ctx.user.userId, id });
            if (!row) return errorBlock('Generation not found');
            return jsonBlock(row);
        },
    );

    // ─── get_credits ─────────────────────────────────────────────
    server.registerTool(
        'get_credits',
        {
            title: 'Get plan and usage model',
            description: 'Subscription plan and the features it unlocks for the authenticated user. FlyPic has no credit balance: every model runs on the user\'s own AI provider keys with unlimited usage.',
            inputSchema: {},
        },
        async () => {
            const data = await getCreditsBalance(ctx.user.userId);
            return jsonBlock(data);
        },
    );

    // ─── get_usage ───────────────────────────────────────────────
    server.registerTool(
        'get_usage',
        {
            title: 'Get usage summary',
            description: 'Generation counts for today / week / month plus the current plan.',
            inputSchema: {},
        },
        async () => jsonBlock(await getUsageSummary(ctx.user.userId)),
    );

    // ─── list_models ─────────────────────────────────────────────
    server.registerTool(
        'list_models',
        {
            title: 'List AI models',
            description: 'List the AI models currently enabled in Flypic, optionally filtered by type. Each model reports acceptsReference / imageToImage (true = it actually uses reference images), maxReferences and referenceRequired — pick an acceptsReference:true model when passing referenceImages. Models with provider "local" (e.g. motion-swap) run free on the user\'s own machine through FlyPic Desktop: they report ready (true only while the desktop app is online), badge and hint — when ready is false, tell the user to open FlyPic Desktop instead of adding a provider key.',
            inputSchema: {
                type: z.enum(['image', 'video', 'text']).optional(),
            },
        },
        async ({ type }) => jsonBlock(await listModels(type, { userId: ctx.user.userId })),
    );

    // ─── list_workflows ──────────────────────────────────────────
    server.registerTool(
        'list_workflows',
        {
            title: 'List workflows',
            description: 'List built-in template workflows plus the user\'s own visual workflows.',
            inputSchema: {},
        },
        async () => jsonBlock(await listWorkflows(ctx.user.userId)),
    );

    // ─── run_workflow ────────────────────────────────────────────
    server.registerTool(
        'run_workflow',
        {
            title: 'Run a workflow',
            description:
                'Run a workflow by id. Template workflows fire their webhook server-side; visual (per-user, node-graph) workflows return a studio URL to open in a browser.',
            inputSchema: {
                workflowId: z.string(),
                formData: z.record(z.string(), z.unknown()).optional(),
            },
        },
        async ({ workflowId, formData }) => {
            const r = await runWorkflow({
                userId: ctx.user.userId,
                workflowId,
                formData: formData as Record<string, unknown> | undefined,
                baseUrl: ctx.baseUrl,
            });
            if (r.kind === 'not_found') return errorBlock('Workflow not found');
            if (r.kind === 'template_failed') return errorBlock(r.error);
            return jsonBlock(r);
        },
    );

    // ─── autopilot_status ────────────────────────────────────────
    server.registerTool(
        'autopilot_status',
        {
            title: 'Check autopilot remote-control connection',
            description:
                'Returns whether the authenticated user has a live Flypic studio tab connected to the autopilot remote-control channel. Call this before autopilot_run to confirm a browser is available to execute UI commands.',
            inputSchema: {},
        },
        async () => {
            const connected = await remoteChannel.isConnected(ctx.user.userId);
            const fallback = getAutopilotFallbackMode();
            return jsonBlock({
                connected,
                fallbackMode: fallback,
                studioUrl: `${ctx.baseUrl.replace(/\/$/, '')}/app`,
                hint: connected
                    ? 'A studio tab is attached. autopilot_run will drive that tab (mode: autopilot).'
                    : fallback === 'headless'
                        ? 'No studio tab attached, but autopilot_run will still complete your request via the headless fallback (mode: headless-fallback). Open the studio for a visible run.'
                        : 'No studio tab attached and the headless fallback is disabled. Open the studio in a signed-in browser tab, then retry.',
            });
        },
    );

    // ─── autopilot_plan ──────────────────────────────────────────
    server.registerTool(
        'autopilot_plan',
        {
            title: 'Plan an autopilot run (no UI execution)',
            description:
                'Given a natural-language request and optional current UI state, returns the ordered list of UI commands the autopilot would run plus a narration line. Does not execute anything. Useful for previewing what autopilot_run will do, or for clients that want to drive the UI themselves.',
            inputSchema: {
                message: z.string().min(1).describe('What you want autopilot to do (natural language).'),
                currentMode: z.string().optional().describe('Current studio tab — e.g. "generate", "video", "edit". Optional.'),
                currentPrompt: z.string().nullable().optional(),
                knownAliases: z.array(z.object({
                    alias: z.string(),
                    id: z.string(),
                    imageUrl: z.string(),
                    prompt: z.string().optional(),
                })).optional().describe('Aliases the studio has registered from previous history searches in this session.'),
                attachedImages: z.array(z.string()).optional(),
                model: z.string().optional().describe('Override the OpenRouter model id used to plan.'),
            },
        },
        async (args) => {
            try {
                const result = await runAutopilotPlanner({
                    userId: ctx.user.userId,
                    message: args.message,
                    currentMode: args.currentMode,
                    currentPrompt: args.currentPrompt ?? null,
                    knownAliases: (args.knownAliases ?? []) as KnownAlias[],
                    attachedImages: args.attachedImages,
                    model: args.model,
                });
                return jsonBlock(result);
            } catch (err) {
                if (err instanceof PlannerError) return errorBlock(err.message);
                return errorBlock(err instanceof Error ? err.message : 'Planner failed');
            }
        },
    );

    // ─── autopilot_run ───────────────────────────────────────────
    server.registerTool(
        'autopilot_run',
        {
            title: 'Run autopilot end-to-end (autopilot-first, headless fallback)',
            description:
                'Plan a request and execute it. Autopilot-first: if a signed-in studio tab is attached, drive that live tab through the in-browser autonomy bus (mode: "autopilot"). If no tab is attached — or the live tab disconnects mid-run — automatically fall back to a non-visible headless run so the request still completes (mode: "headless-fallback"): a real headless browser when available, otherwise a server-side replay against the generation services. The response\'s "mode" and "engine" fields report which path actually ran. Set FLYPIC_AUTOPILOT_FALLBACK=none to disable the fallback.',
            inputSchema: {
                message: z.string().min(1).describe('What you want autopilot to do.'),
                currentMode: z.string().optional(),
                currentPrompt: z.string().nullable().optional(),
                knownAliases: z.array(z.object({
                    alias: z.string(),
                    id: z.string(),
                    imageUrl: z.string(),
                    prompt: z.string().optional(),
                })).optional(),
                attachedImages: z.array(z.string()).optional(),
                generateTimeoutMs: z.number().int().min(10_000).max(300_000).optional()
                    .describe('Per-step timeout for the "generate" command. Defaults to 180000 (3 min).'),
                stepTimeoutMs: z.number().int().min(1_000).max(60_000).optional()
                    .describe('Per-step timeout for non-generate commands. Defaults to 10000.'),
                model: z.string().optional(),
            },
        },
        async (args) => {
            const result = await runAutopilot(
                { userId: ctx.user.userId, userEmail: ctx.user.email, baseUrl: ctx.baseUrl },
                {
                    message: args.message,
                    currentMode: args.currentMode,
                    currentPrompt: args.currentPrompt ?? null,
                    knownAliases: (args.knownAliases ?? []) as KnownAlias[],
                    attachedImages: args.attachedImages,
                    generateTimeoutMs: args.generateTimeoutMs,
                    stepTimeoutMs: args.stepTimeoutMs,
                    model: args.model,
                },
            );
            if (result.error && result.timeline.length === 0) return errorBlock(result.error);
            return jsonBlock(result);
        },
    );

    // ─── poll_job ────────────────────────────────────────────────
    server.registerTool(
        'poll_job',
        {
            title: 'Poll a queued job',
            description: 'Poll a previously-queued generation job for completion. Use this when generate_image returns a queued response.',
            inputSchema: {
                jobId: z.string(),
                timeoutMs: z.number().int().min(1000).max(120_000).optional(),
            },
        },
        async ({ jobId, timeoutMs }) => {
            const r = await pollJob(jobId, { timeoutMs });
            return jsonBlock(r);
        },
    );

    // ─── get_cost_estimate ───────────────────────────────────────
    server.registerTool(
        'get_cost_estimate',
        {
            title: 'Estimate generation cost',
            description: 'Estimate roughly what the AI provider will bill the user directly (on their own key) for a generation with a given model. FlyPic itself charges nothing per generation. Also reports whether the user can run the model on their current plan.',
            inputSchema: {
                modelId: z.string().describe('Model id (see list_models).'),
                mediaType: z.enum(['image', 'video']),
                durationSeconds: z.number().int().min(1).max(60).optional().describe('Required for video; ignored for image.'),
            },
        },
        async (args) => jsonBlock(await getCostEstimate({
            userId: ctx.user.userId,
            modelId: args.modelId,
            mediaType: args.mediaType,
            durationSeconds: args.durationSeconds,
        })),
    );

    // ─── get_job ─────────────────────────────────────────────────
    server.registerTool(
        'get_job',
        {
            title: 'Get a generation job',
            description: 'Fetch a single generation job by id (status, result, error). Owned by the authenticated user.',
            inputSchema: { jobId: z.string() },
        },
        async ({ jobId }) => {
            const job = await getJob({ userId: ctx.user.userId, jobId });
            if (!job) return errorBlock('Job not found');
            return jsonBlock(job);
        },
    );

    // ─── list_jobs ───────────────────────────────────────────────
    server.registerTool(
        'list_jobs',
        {
            title: 'List recent jobs',
            description: 'List the user\'s recent generation jobs, newest first, optionally filtered by status.',
            inputSchema: {
                status: z.enum(['queued', 'running', 'succeeded', 'failed', 'cancelled']).optional(),
                limit: z.number().int().min(1).max(100).optional(),
            },
        },
        async (args) => jsonBlock(await listJobs({ userId: ctx.user.userId, status: args.status, limit: args.limit })),
    );

    // ─── cancel_job ──────────────────────────────────────────────
    server.registerTool(
        'cancel_job',
        {
            title: 'Cancel a job',
            description: 'Cancel a queued or running generation job. Already-finished jobs can\'t be cancelled.',
            inputSchema: { jobId: z.string() },
        },
        async ({ jobId }) => {
            const r = await cancelJob({ userId: ctx.user.userId, jobId });
            if (r.kind === 'not_found') return errorBlock('Job not found');
            if (r.kind === 'not_cancellable') return errorBlock(`Job is already ${r.status} and can't be cancelled.`);
            return jsonBlock(r);
        },
    );

    // ─── retry_job ───────────────────────────────────────────────
    server.registerTool(
        'retry_job',
        {
            title: 'Retry a job',
            description: 'Re-run a finished (failed/cancelled) job by re-enqueueing its original parameters. Returns the new job id.',
            inputSchema: { jobId: z.string() },
        },
        async ({ jobId }) => {
            const r = await retryJob({ userId: ctx.user.userId, jobId, userEmail: ctx.user.email });
            if (r.kind === 'not_found') return errorBlock('Job not found');
            if (r.kind === 'no_params') return errorBlock('Job has no stored parameters to retry.');
            if (r.kind === 'rate_limited') return errorBlock(`Rate limited (${r.perMinute}/min). Retry after ${r.retryAfterSec}s.`);
            return jsonBlock(r);
        },
    );

    // ─── list_assets ─────────────────────────────────────────────
    server.registerTool(
        'list_assets',
        {
            title: 'List library assets',
            description: 'List the user\'s saved assets (characters, locations, props).',
            inputSchema: {
                type: z.enum(['character', 'location', 'prop']).optional(),
                limit: z.number().int().min(1).max(200).optional(),
            },
        },
        async (args) => jsonBlock(await listAssets({ userId: ctx.user.userId, type: args.type, limit: args.limit })),
    );

    // ─── create_asset ────────────────────────────────────────────
    server.registerTool(
        'create_asset',
        {
            title: 'Create a library asset',
            description: 'Save a new asset (character, location, or prop) to the user\'s library.',
            inputSchema: {
                name: z.string().min(1),
                type: z.enum(['character', 'location', 'prop']).optional(),
                description: z.string().optional(),
                tags: z.array(z.string()).optional(),
                images: z.array(z.string().url()).max(12).optional().describe('Image URLs for this asset.'),
                color: z.string().optional(),
            },
        },
        async (args) => jsonBlock(await createAsset({ userId: ctx.user.userId, ...args })),
    );

    // ─── delete_asset ────────────────────────────────────────────
    server.registerTool(
        'delete_asset',
        {
            title: 'Delete a library asset',
            description: 'Delete an asset owned by the authenticated user.',
            inputSchema: { id: z.string() },
        },
        async ({ id }) => {
            const r = await deleteAsset({ userId: ctx.user.userId, id });
            if (r.kind === 'not_found') return errorBlock('Asset not found');
            return jsonBlock(r);
        },
    );

    // ─── list_projects ───────────────────────────────────────────
    server.registerTool(
        'list_projects',
        {
            title: 'List projects',
            description: 'List the user\'s projects with their generation counts.',
            inputSchema: { limit: z.number().int().min(1).max(200).optional() },
        },
        async (args) => jsonBlock(await listProjects({ userId: ctx.user.userId, limit: args.limit })),
    );

    // ─── create_project ──────────────────────────────────────────
    server.registerTool(
        'create_project',
        {
            title: 'Create a project',
            description: 'Create a new project to organize generations.',
            inputSchema: {
                name: z.string().min(1),
                description: z.string().optional(),
                color: z.string().optional(),
            },
        },
        async (args) => jsonBlock(await createProject({ userId: ctx.user.userId, ...args })),
    );

    // ─── delete_project ──────────────────────────────────────────
    server.registerTool(
        'delete_project',
        {
            title: 'Delete a project',
            description: 'Delete a project (its generations are detached, not deleted).',
            inputSchema: { id: z.string() },
        },
        async ({ id }) => {
            const r = await deleteProject({ userId: ctx.user.userId, id });
            if (r.kind === 'not_found') return errorBlock('Project not found');
            return jsonBlock(r);
        },
    );

    // ─── list_presets ────────────────────────────────────────────
    server.registerTool(
        'list_presets',
        {
            title: 'List prompt presets',
            description: 'List the user\'s prompt-template presets, optionally including public presets.',
            inputSchema: {
                includePublic: z.boolean().optional(),
                limit: z.number().int().min(1).max(200).optional(),
            },
        },
        async (args) => jsonBlock(await listPresets({ userId: ctx.user.userId, includePublic: args.includePublic, limit: args.limit })),
    );

    // ─── create_preset ───────────────────────────────────────────
    server.registerTool(
        'create_preset',
        {
            title: 'Create a prompt preset',
            description: 'Save a reusable prompt-template preset.',
            inputSchema: {
                title: z.string().min(1),
                prompt: z.string().min(1),
                description: z.string().optional(),
                negativePrompt: z.string().optional(),
                category: z.string().optional(),
                tags: z.array(z.string()).optional(),
                aspectRatio: z.string().optional(),
                recommendedModel: z.string().optional(),
                isPublic: z.boolean().optional(),
            },
        },
        async (args) => jsonBlock(await createPreset({ userId: ctx.user.userId, ...args })),
    );

    // ─── update_preset ───────────────────────────────────────────
    server.registerTool(
        'update_preset',
        {
            title: 'Update a prompt preset',
            description: 'Update fields of a preset owned by the authenticated user.',
            inputSchema: {
                id: z.string(),
                title: z.string().optional(),
                prompt: z.string().optional(),
                description: z.string().optional(),
                negativePrompt: z.string().optional(),
                category: z.string().optional(),
                tags: z.array(z.string()).optional(),
                aspectRatio: z.string().optional(),
                recommendedModel: z.string().optional(),
                isPublic: z.boolean().optional(),
            },
        },
        async (args) => {
            const r = await updatePreset({ userId: ctx.user.userId, ...args });
            if (r.kind === 'not_found') return errorBlock('Preset not found');
            return jsonBlock(r.preset);
        },
    );

    // ─── delete_preset ───────────────────────────────────────────
    server.registerTool(
        'delete_preset',
        {
            title: 'Delete a prompt preset',
            description: 'Delete a preset owned by the authenticated user.',
            inputSchema: { id: z.string() },
        },
        async ({ id }) => {
            const r = await deletePreset({ userId: ctx.user.userId, id });
            if (r.kind === 'not_found') return errorBlock('Preset not found');
            return jsonBlock(r);
        },
    );

    // ─── list_scheduled_workflows ────────────────────────────────
    server.registerTool(
        'list_scheduled_workflows',
        {
            title: 'List scheduled workflows',
            description: 'List the user\'s scheduled workflow runs, optionally filtered by status.',
            inputSchema: {
                status: z.enum(['pending', 'running', 'completed', 'failed', 'cancelled']).optional(),
                limit: z.number().int().min(1).max(200).optional(),
            },
        },
        async (args) => jsonBlock(await listScheduledWorkflows({ userId: ctx.user.userId, status: args.status, limit: args.limit })),
    );

    // ─── cancel_scheduled_workflow ───────────────────────────────
    server.registerTool(
        'cancel_scheduled_workflow',
        {
            title: 'Cancel a scheduled workflow',
            description: 'Cancel a pending scheduled workflow run owned by the authenticated user.',
            inputSchema: { id: z.string() },
        },
        async ({ id }) => {
            const r = await cancelScheduledWorkflow({ userId: ctx.user.userId, id });
            if (r.kind === 'not_found') return errorBlock('Scheduled workflow not found');
            if (r.kind === 'not_cancellable') return errorBlock(`Scheduled workflow is ${r.status} and can't be cancelled.`);
            return jsonBlock(r);
        },
    );

    // ─── trim_video ──────────────────────────────────────────────
    server.registerTool(
        'trim_video',
        {
            title: 'Trim a video',
            description:
                'Cut a video down to [start, end] seconds and save the shorter clip to the library as a new video item. Free (server-side ffmpeg; no AI provider, no credits). Use it when a reference video is longer than a reference-to-video model allows (e.g. Wan 3.0 "reference + output duration exceeds limit"), then pass the returned url as the reference. Source: a libraryId (generation id from list_generations) or a sourceUrl from the user\'s FlyPic library/uploads. Stream-copies when the cut lands on keyframes, otherwise re-encodes for an exact length; set precise:true to always re-encode.',
            inputSchema: {
                libraryId: z.string().optional().describe('Id of a video in the user\'s library (see list_generations).'),
                sourceUrl: z.string().url().optional().describe('URL of a video in the user\'s FlyPic library or storage.'),
                startSec: z.number().min(0).describe('Start of the kept range, in seconds.'),
                endSec: z.number().positive().describe('End of the kept range, in seconds (clamped to the video length).'),
                precise: z.boolean().optional().describe('Always re-encode for a frame-accurate cut (slower).'),
            },
        },
        async (args) => {
            const parsed = parseTrimRequest(args);
            if (!parsed.ok) return errorBlock(parsed.error);
            const r = await trimVideo(ctx.user.userId, parsed.value);
            if (!r.ok) return errorBlock(`${r.error} (${r.code})`);
            return jsonBlock(r.item);
        },
    );

    return server;
}

// ─── content helpers ─────────────────────────────────────────────

function jsonBlock(data: unknown) {
    return {
        content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }],
    };
}

function errorBlock(message: string) {
    return {
        isError: true,
        content: [{ type: 'text' as const, text: message }],
    };
}

function formatGenerateResult(r: Awaited<ReturnType<typeof runImageGeneration>>) {
    if (r.kind === 'image') {
        return {
            content: [
                { type: 'text' as const, text: 'Generated image.' },
                { type: 'text' as const, text: r.imageUrl },
            ],
        };
    }
    if (r.kind === 'text') {
        return {
            content: [
                                { type: 'text' as const, text: r.text },
            ],
        };
    }
    if (r.kind === 'queued') {
        return {
            content: [
                { type: 'text' as const, text: `Queued at position ${r.position}. Call poll_job with jobId="${r.jobId}" to wait for completion.` },
            ],
        };
    }
    if (r.kind === 'rate_limited') {
        return errorBlock(`Rate limited (${r.perMinute}/min). Retry after ${r.retryAfterSec}s.`);
    }
    if (r.kind === 'reference_not_supported') {
        const { kind: _kind, ...hint } = r;
        return {
            isError: true,
            content: [
                { type: 'text' as const, text: r.error },
                { type: 'text' as const, text: JSON.stringify(hint, null, 2) },
            ],
        };
    }
    return errorBlock(r.error || 'Generation failed');
}

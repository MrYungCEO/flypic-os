import Link from 'next/link';
import { ArrowLeft, Wand2, KeyRound, ShieldCheck, Zap, BookOpen } from 'lucide-react';

export const metadata = {
    title: 'Flypic MCP tool reference',
    description: 'Tools exposed by the Flypic MCP server, rate limits, and how to revoke access.',
};

const TOOLS: Array<{
    name: string;
    description: string;
    inputs: string;
    returns: string;
    usage?: string;
}> = [
    {
        name: 'generate_image',
        description: 'Generate an image from a text prompt. Mirrors the studio Generate tab.',
        inputs: 'prompt (required), model, aspectRatio, quality, referenceImages[], count',
        returns: 'Image URL once rendered, or jobId + queue position when work is queued.',
        usage: 'Runs on your own AI provider key. Flypic does not charge per generation.',
    },
    {
        name: 'edit_image',
        description: 'Edit an existing image using a natural-language instruction.',
        inputs: 'imageUrl (required), prompt (required), model, quality, referenceImages[]',
        returns: 'New image URL.',
        usage: 'Same as generate_image.',
    },
    {
        name: 'generate_video',
        description: 'Generate a short video from a prompt and optional starting frame.',
        inputs: 'prompt (required unless a videoUrl drives the model), model, duration ("3"–"10"), aspectRatio, startImage, referenceImages[], videoUrl (only models with video input), isPublic',
        returns: 'Video URL (mp4) once the model finishes — typically 30–120s.',
        usage: 'Runs on your own AI provider key; your provider bills you directly for the video.',
    },
    {
        name: 'motion_transfer',
        description: "Higgsfield Genjutsu: keep a source video's motion and re-perform it with your character.",
        inputs: 'videoUrl (required, 4–30s), characterImages[] (required, 1–8), prompt, resolution ("480p" | "720p" | "1080p"), isPublic',
        returns: 'Video URL (mp4) — output length follows the source video.',
        usage: 'Runs on your own Higgsfield key; Higgsfield bills per input second.',
    },
    {
        name: 'list_generations',
        description: 'Paginated history of your generations, newest first.',
        inputs: 'limit (≤100), cursor, mediaType ("image" | "video")',
        returns: 'Array of summaries + nextCursor.',
    },
    {
        name: 'search_generations',
        description: 'Keyword search over your past prompts. Same tokenizer the in-app autopilot uses.',
        inputs: 'query (required), limit (≤40), mediaType',
        returns: 'Ranked array of summaries.',
    },
    {
        name: 'get_generation',
        description: 'Fetch a single generation by id.',
        inputs: 'id (required)',
        returns: 'Full generation row (prompt, urls, model, dimensions).',
    },
    {
        name: 'get_credits',
        description: 'Your subscription plan and the features it unlocks. There is no credit balance — usage is unlimited on your own AI provider keys. (The tool name is kept for existing clients.)',
        inputs: '—',
        returns: '{ usage: "unlimited", note, plan, features[], planId, renewalDate }',
    },
    {
        name: 'get_usage',
        description: 'Generation counts for today / this week / this month, plus your current plan.',
        inputs: '—',
        returns: '{ usage: "unlimited", plan, generations: { total, today, week, month } }',
    },
    {
        name: 'list_models',
        description: 'List the AI models currently enabled in Flypic.',
        inputs: 'type ("image" | "video" | "text")',
        returns: 'Array of { modelId, name, description, type, provider, isDefault }.',
    },
    {
        name: 'list_workflows',
        description: 'Built-in template workflows plus your own visual workflows.',
        inputs: '—',
        returns: '{ templates[], visualWorkflows[] }',
    },
    {
        name: 'run_workflow',
        description:
            'Run a workflow by id. Template workflows fire their webhook server-side; visual workflows return a studio URL since their graph nodes require an in-browser session.',
        inputs: 'workflowId (required), formData',
        returns: 'For templates: { status, response }. For visual: { studioUrl } to open in a browser.',
    },
    {
        name: 'autopilot_status',
        description:
            'Check whether the user has a live signed-in Flypic studio tab attached to the autopilot remote-control channel, and what the headless fallback policy is.',
        inputs: '—',
        returns: '{ connected, fallbackMode, studioUrl, hint }',
    },
    {
        name: 'autopilot_plan',
        description:
            'Plan an autopilot run from a natural-language request — returns the ordered UI commands + narration without executing anything. Useful for previews or for clients that want to drive the UI themselves.',
        inputs: 'message (required), currentMode, currentPrompt, knownAliases[], attachedImages[], model',
        returns: '{ narration, commands[] }',
    },
    {
        name: 'autopilot_run',
        description:
            'Plan a request and execute it. Drives the live studio tab when one is attached; otherwise transparently falls back to a non-visible headless run (Playwright browser or a server-side service replay) so the request still completes.',
        inputs: 'message (required), currentMode, currentPrompt, knownAliases[], attachedImages[], generateTimeoutMs, stepTimeoutMs, model',
        returns: '{ mode, engine, narration, timeline[], error? }',
        usage: 'Same as the underlying generate_* tool the plan ends up running.',
    },
    {
        name: 'poll_job',
        description: 'Poll a queued generation job to completion.',
        inputs: 'jobId (required), timeoutMs (1s–120s)',
        returns: '{ status, imageUrl | text, error }',
    },
    {
        name: 'get_cost_estimate',
        description:
            'Estimate roughly what your AI provider will bill you directly for a generation with a given model. Flypic itself charges nothing per generation. Also reports whether your plan can run the model.',
        inputs: 'modelId (required), mediaType ("image" | "video"), durationSeconds (video only)',
        returns: '{ usage: "unlimited", estimatedProviderCostUsd, canProceed, blockReason?, model }',
    },
    {
        name: 'get_job',
        description: 'Fetch a single generation job by id (status, result, error).',
        inputs: 'jobId (required)',
        returns: 'Full job row.',
    },
    {
        name: 'list_jobs',
        description: "List the user's recent generation jobs, newest first, optionally filtered by status.",
        inputs: 'status ("queued" | "running" | "succeeded" | "failed" | "cancelled"), limit (≤100)',
        returns: 'Array of job summaries.',
    },
    {
        name: 'cancel_job',
        description: "Cancel a queued or running generation job. Already-finished jobs can't be cancelled.",
        inputs: 'jobId (required)',
        returns: '{ status: "cancelled" }',
    },
    {
        name: 'retry_job',
        description: 'Re-run a finished (failed/cancelled) job by re-enqueueing its original parameters.',
        inputs: 'jobId (required)',
        returns: '{ jobId } — the new job id.',
        usage: 'Re-runs the original generation on your own AI provider key.',
    },
    {
        name: 'list_assets',
        description: "List the user's saved library assets (characters, locations, props).",
        inputs: 'type ("character" | "location" | "prop"), limit (≤200)',
        returns: 'Array of asset rows.',
    },
    {
        name: 'create_asset',
        description: 'Save a new asset (character, location, or prop) to the library.',
        inputs: 'name (required), type, description, tags[], images[] (≤12 URLs), color',
        returns: 'The created asset row.',
    },
    {
        name: 'delete_asset',
        description: 'Delete an asset owned by the authenticated user.',
        inputs: 'id (required)',
        returns: '{ ok: true }',
    },
    {
        name: 'list_projects',
        description: "List the user's projects with their generation counts.",
        inputs: 'limit (≤200)',
        returns: 'Array of project rows.',
    },
    {
        name: 'create_project',
        description: 'Create a new project to organize generations.',
        inputs: 'name (required), description, color',
        returns: 'The created project row.',
    },
    {
        name: 'delete_project',
        description: 'Delete a project. Its generations are detached, not deleted.',
        inputs: 'id (required)',
        returns: '{ ok: true }',
    },
    {
        name: 'list_presets',
        description: "List the user's prompt-template presets, optionally including public presets.",
        inputs: 'includePublic, limit (≤200)',
        returns: 'Array of preset rows.',
    },
    {
        name: 'create_preset',
        description: 'Save a reusable prompt-template preset.',
        inputs: 'title (required), prompt (required), description, negativePrompt, category, tags[], aspectRatio, recommendedModel, isPublic',
        returns: 'The created preset row.',
    },
    {
        name: 'update_preset',
        description: 'Update fields of a preset owned by the authenticated user.',
        inputs: 'id (required), plus any updatable preset field',
        returns: 'The updated preset row.',
    },
    {
        name: 'delete_preset',
        description: 'Delete a preset owned by the authenticated user.',
        inputs: 'id (required)',
        returns: '{ ok: true }',
    },
    {
        name: 'list_scheduled_workflows',
        description: "List the user's scheduled workflow runs, optionally filtered by status.",
        inputs: 'status ("pending" | "running" | "completed" | "failed" | "cancelled"), limit (≤200)',
        returns: 'Array of scheduled workflow rows.',
    },
    {
        name: 'cancel_scheduled_workflow',
        description: 'Cancel a pending scheduled workflow run owned by the authenticated user.',
        inputs: 'id (required)',
        returns: '{ status: "cancelled" }',
    },
];

export default function McpDocsPage() {
    return (
        <div className="min-h-screen bg-[#050505] text-white">
            <div className="fixed inset-0 z-0 pointer-events-none overflow-hidden">
                <div className="absolute top-[-20%] left-[-10%] w-[60%] h-[60%] rounded-full bg-purple-900/10 blur-[150px]" />
            </div>

            <div className="relative z-10 mx-auto max-w-4xl px-4 sm:px-6 py-8 sm:py-14 space-y-10">
                <div className="flex items-center justify-between">
                    <Link
                        href="/mcp"
                        className="inline-flex items-center gap-1.5 text-sm text-neutral-500 hover:text-white transition-colors"
                    >
                        <ArrowLeft className="w-4 h-4" />
                        Back to install
                    </Link>
                    <Link href="/app" className="text-sm text-neutral-500 hover:text-white transition-colors">
                        Studio →
                    </Link>
                </div>

                <header className="space-y-3">
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/5 border border-white/10">
                        <BookOpen className="w-3.5 h-3.5 text-purple-400" />
                        <span className="text-xs font-semibold tracking-wider uppercase text-purple-300">Reference</span>
                    </div>
                    <h1 className="text-3xl sm:text-4xl font-bold">Flypic MCP tool reference</h1>
                    <p className="text-neutral-400 max-w-2xl">
                        The full surface area of <code className="bg-white/5 px-1.5 py-0.5 rounded text-neutral-300">/api/mcp</code>.
                        These tools are exposed to every MCP-compatible AI client connected with a valid Flypic API token.
                    </p>
                </header>

                {/* Tools */}
                <section className="space-y-4">
                    <h2 className="text-lg font-semibold flex items-center gap-2 text-white">
                        <Wand2 className="w-5 h-5 text-purple-400" />
                        Tools ({TOOLS.length})
                    </h2>
                    <div className="space-y-3">
                        {TOOLS.map((t) => (
                            <article
                                key={t.name}
                                className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-5 hover:bg-white/[0.03] transition-colors"
                            >
                                <header className="flex flex-wrap items-baseline gap-3 mb-2">
                                    <code className="text-base font-mono font-semibold text-white">{t.name}</code>
                                </header>
                                <p className="text-sm text-neutral-300 mb-3">{t.description}</p>
                                <dl className="grid grid-cols-1 sm:grid-cols-[5rem_1fr] gap-x-4 gap-y-1.5 text-xs">
                                    <dt className="text-neutral-500 uppercase tracking-wider font-semibold">Inputs</dt>
                                    <dd className="text-neutral-300 font-mono">{t.inputs}</dd>
                                    <dt className="text-neutral-500 uppercase tracking-wider font-semibold">Returns</dt>
                                    <dd className="text-neutral-300">{t.returns}</dd>
                                    {t.usage && (
                                        <>
                                            <dt className="text-neutral-500 uppercase tracking-wider font-semibold">Usage</dt>
                                            <dd className="text-neutral-400">{t.usage}</dd>
                                        </>
                                    )}
                                </dl>
                            </article>
                        ))}
                    </div>
                </section>

                <section className="space-y-3">
                    <h2 className="text-lg font-semibold flex items-center gap-2 text-white">
                        <Zap className="w-5 h-5 text-amber-400" />
                        Rate limits & quotas
                    </h2>
                    <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-5 text-sm text-neutral-300 space-y-2">
                        <p>
                            Generation tools go through the exact same queue as the studio: per-minute caps and concurrency
                            caps match your plan. Generations run on your own AI provider keys, so Flypic does not meter or
                            charge for usage. There is no separate MCP rate limit.
                        </p>
                        <p>
                            Read-only tools (<code className="bg-white/5 px-1.5 py-0.5 rounded">list_generations</code>,{' '}
                            <code className="bg-white/5 px-1.5 py-0.5 rounded">get_credits</code>, etc.) are unmetered.
                        </p>
                    </div>
                </section>

                <section className="space-y-3">
                    <h2 className="text-lg font-semibold flex items-center gap-2 text-white">
                        <KeyRound className="w-5 h-5 text-purple-400" />
                        Tokens
                    </h2>
                    <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-5 text-sm text-neutral-300 space-y-2">
                        <p>
                            Tokens are <code className="bg-white/5 px-1.5 py-0.5 rounded">fp_live_</code>-prefixed and shown
                            plaintext exactly once. Server-side we store only{' '}
                            <code className="bg-white/5 px-1.5 py-0.5 rounded">sha256(token)</code>. If you lose a token,
                            revoke it and create a new one — recovery isn&apos;t possible.
                        </p>
                        <p>
                            Each token is scoped to a single user account; there&apos;s no per-token capability scoping yet
                            — a token can do everything the owning user can do in the studio.
                        </p>
                    </div>
                </section>

                <section className="space-y-3">
                    <h2 className="text-lg font-semibold flex items-center gap-2 text-white">
                        <ShieldCheck className="w-5 h-5 text-emerald-400" />
                        Revoking access
                    </h2>
                    <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-5 text-sm text-neutral-300">
                        <p>
                            Go to{' '}
                            <Link href="/mcp" className="text-purple-300 hover:text-purple-200 underline underline-offset-2">
                                /mcp
                            </Link>{' '}
                            and click <em>Revoke</em> on any token. Revocation is instant — the next request from any AI
                            client using that token will get a 401.
                        </p>
                    </div>
                </section>
            </div>
        </div>
    );
}

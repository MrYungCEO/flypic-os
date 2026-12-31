/**
 * Autopilot planner — shared between the Clerk-authed route handler at
 * /api/agent/autopilot and the MCP `autopilot_plan` / `autopilot_run` tools.
 *
 * Stateless: given a user message + light UI context, returns
 * { narration, commands } where commands is an ordered list of
 * AutonomyCommand-shaped objects that the studio UI knows how to execute.
 * Never calls image providers itself.
 */

import { resolveProviderKey } from '@/lib/byok/resolve';

const APP_MODES = [
    'dashboard', 'generate', 'edit', 'video', 'storyboard', 'face-swap',
    'motion-transfer', 'skin-enhance', 'upscale', 'bg-remove', 'crop',
    'design-agent', 'workflows', 'scheduled', 'builder', 'canvas',
    'characters', 'assets', 'locations', 'props', 'projects', 'history',
    'prompt-library', 'community', 'courses', 'referrals',
    'settings', 'billing', 'usage',
] as const;

const ASPECT_RATIOS = ['1:1', '16:9', '9:16', '4:3', '3:4', '4:5', '3:2', '2:3', '21:9', '5:4', '1:2', '2:1'] as const;

const SYSTEM_PROMPT = `You are FlyPic's Autopilot — a planner that drives the app's UI instead of generating content itself.

The user is sitting in front of the FlyPic studio. When they give you a request, you return a JSON plan made of:
  - "narration": a short first-person sentence the user will see as a live caption ("Heading to Video…", "Typing your prompt…"), kept simple and friendly
  - "commands": an ordered list of UI commands that the browser will execute

Allowed commands:
  { "kind": "navigate", "mode": <AppMode> }                      — switch studio tab
  { "kind": "setPrompt", "prompt": <string>, "append": <bool?> } — fill the prompt box
  { "kind": "setAspectRatio", "aspectRatio": "1:1" | "16:9" | "9:16" | "4:3" | "3:4" | "4:5" | "3:2" | "2:3" | "21:9" | "5:4" | "1:2" | "2:1" }
  { "kind": "setQuality", "quality": "standard" | "hd" | "ultra" }
  { "kind": "setVideoDuration", "seconds": "3" | "4" | "5" | "6" | "8" | "10" }
  { "kind": "setVideoQuality", "quality": "720p" | "1080p" }
  { "kind": "selectModel", "modelId": <string> }
  { "kind": "clearReferences" }
  { "kind": "focusPrompt" }
  { "kind": "generate" }
  { "kind": "searchHistory", "query": <string>, "limit": <number?> }           — find matching past generations; the UI will highlight them and show them as reference chips in chat
  { "kind": "previewHistory", "generationId": <string> }                        — open the big preview modal for a specific past image (use the id from recent assistant messages or knownAliases)
  { "kind": "clearHighlights" }                                                 — turn off any active highlight overlays
  { "kind": "editFromHistory", "generationId": <string>, "imageUrl": <string>, "additionalImages": <string[]?>, "prompt": <string?> } — take a past image as the source for Edit mode, optionally layering the user's newly-attached images as extra references

AppMode values: ${APP_MODES.join(', ')}

Rules:
  1. Always navigate first when the current mode doesn't match the task.
     - Image creation → "generate"
     - Video creation → "video"
     - Editing an existing image → "edit"
     - Face swap → "face-swap"
     - Motion transfer / animate → "motion-transfer"
     - Storyboard / scenes → "storyboard"
     - Background removal → "bg-remove"
     - Upscaling → "upscale"
     - Skin retouching → "skin-enhance"
     - If in doubt, ask a clarifying question instead of guessing.
  2. Turn loose user requests into a clean prompt. Keep the user's intent but write a high-quality image/video prompt.
  3. Only include setAspectRatio / setQuality / setVideoDuration when the user's request implies it ("portrait", "wide", "4K", "3 seconds", etc.). Don't change values unnecessarily.
  4. End image / video / edit / skin-enhance / motion-transfer plans with a "generate" command.
  5. For pages that aren't actually generation surfaces (settings, characters, history, etc.), navigate only — no setPrompt or generate.
  6. If the user's request is ambiguous or unsafe, return an empty commands array and put a clarifying question in "narration".
  7. History awareness:
     - When the user asks to see/find past work ("show me my past X", "find my Y images"), return a single "searchHistory" command with the keyword query — the UI will fetch, highlight, and offer cards the user can reference by alias.
     - When the user references an alias from a previous highlight (e.g. "preview trump 2", "open the first one"), you will see the aliases in the context block below. Return a "previewHistory" command with the matching generationId.
     - When the user says "edit X" or "use X and make it…", return "editFromHistory" with the matched generationId + imageUrl. If the user attached new images in this turn, include their URLs in "additionalImages". Include a "prompt" describing the desired edit.
     - Never invent generationIds. Only use ids that appear in the context block or "knownAliases" list below.

Return ONLY a JSON object with the shape:
{
  "narration": string,
  "commands": Array<Command>
}
No markdown, no backticks, no commentary.`;

const COMMAND_KINDS = new Set([
    'navigate', 'setPrompt', 'setAspectRatio', 'setQuality',
    'setVideoDuration', 'setVideoQuality', 'selectModel',
    'clearReferences', 'focusPrompt', 'generate',
    'searchHistory', 'previewHistory', 'clearHighlights', 'editFromHistory',
]);
const APP_MODE_SET = new Set(APP_MODES as readonly string[]);
const ASPECT_SET = new Set(ASPECT_RATIOS as readonly string[]);
const QUALITY_SET = new Set(['standard', 'hd', 'ultra']);

export type PlannedCommand = Record<string, unknown> & { kind: string };

export interface KnownAlias {
    alias: string;
    id: string;
    imageUrl: string;
    prompt?: string;
}

export interface RunPlannerInput {
    message: string;
    currentMode?: string;
    currentPrompt?: string | null;
    recentMessages?: Array<{ role: 'user' | 'assistant'; content: string }>;
    knownAliases?: KnownAlias[];
    attachedImages?: string[];
    model?: string;
    /** flypic user this plan is for — lets their own OpenRouter key (BYOK) be used */
    userId?: string | null;
}

export interface PlannerResult {
    narration: string;
    commands: PlannedCommand[];
}

export class PlannerError extends Error {
    status: number;
    constructor(message: string, status: number) {
        super(message);
        this.status = status;
    }
}

export function sanitizeCommand(c: PlannedCommand): PlannedCommand | null {
    if (!c || typeof c !== 'object' || !COMMAND_KINDS.has(c.kind)) return null;
    switch (c.kind) {
        case 'navigate':
            return APP_MODE_SET.has(String(c.mode)) ? { kind: 'navigate', mode: c.mode } : null;
        case 'setPrompt':
            if (typeof c.prompt !== 'string' || !c.prompt.trim()) return null;
            return { kind: 'setPrompt', prompt: c.prompt.slice(0, 4000), append: !!c.append };
        case 'setAspectRatio':
            return ASPECT_SET.has(String(c.aspectRatio)) ? { kind: 'setAspectRatio', aspectRatio: c.aspectRatio } : null;
        case 'setQuality':
            return QUALITY_SET.has(String(c.quality)) ? { kind: 'setQuality', quality: c.quality } : null;
        case 'setVideoDuration':
            return typeof c.seconds === 'string' && /^\d{1,2}$/.test(c.seconds)
                ? { kind: 'setVideoDuration', seconds: c.seconds }
                : null;
        case 'setVideoQuality':
            return c.quality === '720p' || c.quality === '1080p' ? { kind: 'setVideoQuality', quality: c.quality } : null;
        case 'selectModel':
            return typeof c.modelId === 'string' && c.modelId.length > 0 ? { kind: 'selectModel', modelId: c.modelId } : null;
        case 'clearReferences':
        case 'focusPrompt':
        case 'generate':
        case 'clearHighlights':
            return { kind: c.kind };
        case 'searchHistory':
            if (typeof c.query !== 'string' || !c.query.trim()) return null;
            return {
                kind: 'searchHistory',
                query: c.query.slice(0, 200),
                limit: typeof c.limit === 'number' && c.limit > 0 ? Math.min(c.limit, 30) : 12,
            };
        case 'previewHistory':
            return typeof c.generationId === 'string' && c.generationId.length > 0
                ? { kind: 'previewHistory', generationId: c.generationId }
                : null;
        case 'editFromHistory':
            if (typeof c.generationId !== 'string' || !c.generationId) return null;
            if (typeof c.imageUrl !== 'string' || !c.imageUrl) return null;
            return {
                kind: 'editFromHistory',
                generationId: c.generationId,
                imageUrl: c.imageUrl,
                additionalImages: Array.isArray(c.additionalImages)
                    ? (c.additionalImages as unknown[]).filter((x): x is string => typeof x === 'string').slice(0, 6)
                    : [],
                prompt: typeof c.prompt === 'string' ? (c.prompt as string).slice(0, 2000) : undefined,
            };
        default:
            return null;
    }
}

export async function runAutopilotPlanner(input: RunPlannerInput): Promise<PlannerResult> {
    const { key: apiKey } = await resolveProviderKey(input.userId, 'openrouter');
    if (!apiKey) {
        throw new PlannerError("Autopilot isn't available right now. Please try again in a few minutes.", 503);
    }

    const userMessage = input.message.slice(0, 4000);
    const currentMode = input.currentMode ?? 'unknown';
    const currentPrompt = input.currentPrompt ?? null;
    const recentMessages = Array.isArray(input.recentMessages) ? input.recentMessages.slice(-6) : [];
    const knownAliases = Array.isArray(input.knownAliases) ? input.knownAliases.slice(0, 24) : [];
    const attachedImages = Array.isArray(input.attachedImages) ? input.attachedImages.slice(0, 6) : [];

    const contextLines: string[] = [
        `Current tab: ${currentMode}`,
        currentPrompt ? `Current prompt box contents: ${currentPrompt.slice(0, 500)}` : 'Prompt box is empty.',
    ];
    if (knownAliases.length > 0) {
        contextLines.push(
            'knownAliases (use these exact ids when the user references an alias):',
            ...knownAliases.map((a) =>
                `  - ${a.alias}: id=${a.id}, url=${a.imageUrl}${a.prompt ? `, prompt=${a.prompt.slice(0, 80).replace(/\n/g, ' ')}` : ''}`,
            ),
        );
    }
    if (attachedImages.length > 0) {
        contextLines.push(
            `attachedImages (URLs the user just attached in this turn — pass into editFromHistory.additionalImages when relevant):`,
            ...attachedImages.map((u, i) => `  - [${i + 1}] ${u}`),
        );
    }
    const userContextBlock = contextLines.join('\n');

    const messages = [
        { role: 'system' as const, content: SYSTEM_PROMPT },
        { role: 'system' as const, content: userContextBlock },
        ...recentMessages.map((m) => ({ role: m.role, content: m.content?.toString().slice(0, 1000) ?? '' })),
        { role: 'user' as const, content: userMessage },
    ];

    const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({
            model: input.model || 'google/gemini-2.5-flash',
            messages,
            temperature: 0.3,
            max_tokens: 800,
            response_format: { type: 'json_object' },
        }),
        signal: AbortSignal.timeout(25_000),
    });

    if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new PlannerError(`upstream ${res.status}: ${text.slice(0, 200)}`, 502);
    }

    const data = await res.json();
    const content: string = data?.choices?.[0]?.message?.content ?? '';
    let parsed: { narration?: string; commands?: PlannedCommand[] } = {};
    try {
        parsed = JSON.parse(content);
    } catch {
        return { narration: "I had trouble understanding that. Could you rephrase?", commands: [] };
    }

    const narration = typeof parsed.narration === 'string' && parsed.narration.trim()
        ? parsed.narration.slice(0, 300)
        : 'On it.';
    const commands = Array.isArray(parsed.commands)
        ? parsed.commands.map(sanitizeCommand).filter((c): c is PlannedCommand => c !== null).slice(0, 10)
        : [];

    return { narration, commands };
}

/**
 * Headless plan interpreter.
 *
 * The autopilot planner emits an ordered list of UI commands (navigate,
 * setPrompt, setAspectRatio, …, generate) meant to drive the studio SPA. When
 * no live studio tab is attached and a real headless browser isn't available,
 * we still want the user's request to complete. This module replays the SAME
 * plan server-side by folding the configuration commands into a generation
 * request and calling the EXISTING internal services (`runImageGeneration` /
 * `runVideoGeneration`) — the very same pipeline the studio's "generate"
 * button ultimately triggers. No business logic is duplicated here; we only
 * translate command intent into service-call arguments.
 *
 * It is intentionally narrower than a real browser: UI-only commands
 * (focusPrompt, clearHighlights, navigate-to-settings, etc.) are no-ops, and
 * commands that have no server-side analogue are reported as skipped rather
 * than silently dropped.
 */

import type { PlannedCommand } from '@/lib/agent-autonomy/planner';
import { runImageGeneration } from '@/lib/mcp/services/generate';
import { runVideoGeneration } from '@/lib/mcp/services/video';
import { searchGenerations, getGeneration } from '@/lib/mcp/services/queries';

export interface InterpreterStep {
    kind: string;
    ok: boolean;
    skipped?: boolean;
    message?: string;
    payload?: unknown;
}

export interface InterpreterResult {
    timeline: InterpreterStep[];
    results: Array<{ type: 'image' | 'video' | 'text'; url?: string; text?: string; jobId?: string; creditsUsed?: number }>;
    completed: boolean;
}

interface FoldState {
    mode: string;
    prompt: string | null;
    appendNext: boolean;
    aspectRatio?: string;
    quality?: 'standard' | 'hd' | 'ultra';
    model?: string;
    videoSeconds?: string;
    editSource?: string;
    editAdditional?: string[];
}

const GENERATIVE_MODES = new Set(['generate', 'edit', 'video', 'face-swap', 'motion-transfer', 'skin-enhance']);

export async function interpretPlan(opts: {
    userId: string;
    userEmail: string;
    commands: PlannedCommand[];
}): Promise<InterpreterResult> {
    const state: FoldState = { mode: 'generate', prompt: null, appendNext: false };
    const timeline: InterpreterStep[] = [];
    const results: InterpreterResult['results'] = [];
    let completed = true;

    const note = (kind: string, message: string, extra: Partial<InterpreterStep> = {}) =>
        timeline.push({ kind, ok: true, message, ...extra });

    for (const cmd of opts.commands) {
        switch (cmd.kind) {
            case 'navigate':
                state.mode = String((cmd as { mode?: unknown }).mode ?? state.mode);
                note('navigate', `mode → ${state.mode}`);
                break;
            case 'setPrompt': {
                const p = String((cmd as { prompt?: unknown }).prompt ?? '');
                state.prompt = (cmd as { append?: unknown }).append && state.prompt ? `${state.prompt}\n${p}` : p;
                note('setPrompt', 'prompt set');
                break;
            }
            case 'setAspectRatio':
                state.aspectRatio = String((cmd as { aspectRatio?: unknown }).aspectRatio);
                note('setAspectRatio', state.aspectRatio);
                break;
            case 'setQuality':
                state.quality = (cmd as { quality?: 'standard' | 'hd' | 'ultra' }).quality;
                note('setQuality', String(state.quality));
                break;
            case 'selectModel':
                state.model = String((cmd as { modelId?: unknown }).modelId);
                note('selectModel', state.model);
                break;
            case 'setVideoDuration':
                state.videoSeconds = String((cmd as { seconds?: unknown }).seconds);
                note('setVideoDuration', state.videoSeconds);
                break;
            case 'setVideoQuality':
                note('setVideoQuality', String((cmd as { quality?: unknown }).quality));
                break;
            case 'editFromHistory': {
                state.mode = 'edit';
                state.editSource = String((cmd as { imageUrl?: unknown }).imageUrl ?? '');
                const add = (cmd as { additionalImages?: unknown }).additionalImages;
                state.editAdditional = Array.isArray(add) ? add.filter((x): x is string => typeof x === 'string') : [];
                const ep = (cmd as { prompt?: unknown }).prompt;
                if (typeof ep === 'string' && ep.trim()) state.prompt = ep;
                note('editFromHistory', 'loaded source image for edit');
                break;
            }
            case 'searchHistory': {
                const lim = (cmd as { limit?: unknown }).limit;
                const data = await searchGenerations({
                    userId: opts.userId,
                    query: String((cmd as { query?: unknown }).query ?? ''),
                    limit: typeof lim === 'number' ? lim : 12,
                });
                note('searchHistory', `${data.results.length} match(es)`, { payload: data });
                break;
            }
            case 'previewHistory': {
                const row = await getGeneration({ userId: opts.userId, id: String((cmd as { generationId?: unknown }).generationId) });
                if (row) note('previewHistory', 'fetched generation', { payload: row });
                else timeline.push({ kind: 'previewHistory', ok: false, message: 'generation not found' });
                break;
            }
            case 'focusPrompt':
            case 'clearReferences':
            case 'clearHighlights':
                // UI-only affordances — nothing to do headless.
                timeline.push({ kind: cmd.kind, ok: true, skipped: true, message: 'no-op headless' });
                break;
            case 'generate': {
                if (!GENERATIVE_MODES.has(state.mode)) {
                    timeline.push({ kind: 'generate', ok: true, skipped: true, message: `mode "${state.mode}" is not a generation surface` });
                    break;
                }
                if (!state.prompt || !state.prompt.trim()) {
                    timeline.push({ kind: 'generate', ok: false, message: 'no prompt to generate from' });
                    completed = false;
                    break;
                }
                try {
                    if (state.mode === 'video') {
                        const r = await runVideoGeneration({
                            userId: opts.userId,
                            userEmail: opts.userEmail,
                            prompt: state.prompt,
                            modelId: state.model,
                            duration: state.videoSeconds,
                            aspectRatio: state.aspectRatio,
                        });
                        if (r.kind === 'video') {
                            results.push({ type: 'video', url: r.videoUrl, creditsUsed: r.creditsUsed });
                            timeline.push({ kind: 'generate', ok: true, message: 'video generated', payload: { videoUrl: r.videoUrl } });
                        } else if (r.kind === 'job') {
                            // Local (FlyPic Desktop) model: queued, finishes in the background.
                            timeline.push({ kind: 'generate', ok: true, message: r.message, payload: { jobId: r.jobId } });
                        } else {
                            timeline.push({ kind: 'generate', ok: false, message: r.error });
                            completed = false;
                        }
                    } else {
                        const r = await runImageGeneration({
                            userId: opts.userId,
                            userEmail: opts.userEmail,
                            prompt: state.prompt,
                            action: state.mode === 'edit' ? 'edit' : 'generate',
                            image: state.mode === 'edit' ? state.editSource : undefined,
                            referenceImages: state.mode === 'edit' ? state.editAdditional : undefined,
                            model: state.model,
                            aspectRatio: state.aspectRatio,
                            quality: state.quality,
                        });
                        if (r.kind === 'image') {
                            results.push({ type: 'image', url: r.imageUrl, jobId: r.jobId, creditsUsed: r.creditsUsed });
                            timeline.push({ kind: 'generate', ok: true, message: 'image generated', payload: { imageUrl: r.imageUrl } });
                        } else if (r.kind === 'text') {
                            results.push({ type: 'text', text: r.text, jobId: r.jobId, creditsUsed: r.creditsUsed });
                            timeline.push({ kind: 'generate', ok: true, message: 'text generated' });
                        } else if (r.kind === 'queued') {
                            results.push({ type: 'image', jobId: r.jobId });
                            timeline.push({ kind: 'generate', ok: true, message: `queued (job ${r.jobId}); poll_job to retrieve` });
                        } else if (r.kind === 'rate_limited') {
                            timeline.push({ kind: 'generate', ok: false, message: `rate limited (${r.perMinute}/min)` });
                            completed = false;
                        } else {
                            timeline.push({ kind: 'generate', ok: false, message: r.error });
                            completed = false;
                        }
                    }
                } catch (err) {
                    timeline.push({ kind: 'generate', ok: false, message: err instanceof Error ? err.message : 'generate failed' });
                    completed = false;
                }
                break;
            }
            default:
                timeline.push({ kind: cmd.kind, ok: true, skipped: true, message: 'unsupported headless command' });
        }
        // Stop the run on the first hard failure, mirroring the live-tab loop.
        if (timeline.length && timeline[timeline.length - 1].ok === false) {
            completed = false;
            break;
        }
    }

    return { timeline, results, completed };
}

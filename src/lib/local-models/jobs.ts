/**
 * In-process job manager for local (ComfyUI) generations — server-only.
 *
 * Local generation runs on the GPU next to this Next.js process, so job state
 * lives in memory (globalThis singleton, survives dev HMR). A job owns its
 * ComfyUI prompt: live progress comes from the WebSocket, completion is
 * double-checked by polling /history (so a dropped socket can't strand a job),
 * and the output is stored + recorded as a Generation without any client
 * needing to stay connected.
 */

import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { comfy, historyError, pickImageOutputs, pickOutputFile, ComfyUIError, type ComfyHistoryEntry, type ComfyOutputFile } from './comfyui/client';
import { ComfyEventStream, type ComfyWsMessage } from './comfyui/events';
import { ingestInput } from './inputs';
import type { ComfyGraph, StageSpec, VideoUpscalePlan } from './minimax-h3/graph';
import type { LocalModelDefinition, LocalRequestSummary } from './registry';
import { storeLocalOutput } from './storage';
import { buildVideoUpscaleSegmentGraph, planVideoSegments } from './upscale/graph';
import { upscaleTargetSize } from './upscale/spec';

const execFileAsync = promisify(execFile);

export type LocalJobStatus = 'queued' | 'running' | 'saving' | 'completed' | 'failed' | 'cancelled';

export interface LocalJobSnapshot {
    id: string;
    modelId: string;
    status: LocalJobStatus;
    stage: string;
    /** 0..1, monotonic. */
    progress: number;
    step?: { value: number; max: number };
    queuePosition?: number;
    createdAt: number;
    startedAt?: number;
    finishedAt?: number;
    /** When the sampler node started (first denoising pass). */
    samplingStartedAt?: number;
    /** When sampler step 1 finished (step 1 carries warm-up, so the rate is measured from here). */
    firstStepAt?: number;
    /** When the latest sampler step was reported — with firstStepAt this gives the step rate (ETA). */
    stepAt?: number;
    /** GPU time of a finished job: finishedAt − startedAt (queue wait excluded). */
    renderMs?: number;
    summary: LocalRequestSummary;
    seed: number;
    result?: {
        url: string;
        generationId?: string;
        storage: 'blob' | 'disk';
        width: number;
        height: number;
        frames: number;
        seed: number;
        /** Image models: every image of the batch (`url` is the first). */
        images?: { url: string; generationId?: string }[];
    };
    error?: string;
    /** Guard note from the graph builder, e.g. "heavy for this GPU — low-VRAM sampling enabled". */
    notice?: string;
}

interface LocalJob extends LocalJobSnapshot {
    /** Model-specific replacement for a raw CUDA out-of-memory error. */
    oomHint?: string;
    /** What the model produces (undefined on jobs created before this field existed = video). */
    mediaType?: 'video' | 'image';
    promptId: string;
    requestKey?: string;
    userId: string | null;
    isPublic: boolean;
    outputNodeId: string;
    nodeClasses: Record<string, string>;
    listeners: Set<(s: LocalJobSnapshot) => void>;
    pollTimer?: ReturnType<typeof setInterval>;
    finalizing?: boolean;
    /** Last WebSocket event for this prompt (stall watchdog). */
    lastActivityAt: number;
    /** Consecutive polls that found the prompt in neither the queue nor history. */
    missingPolls: number;
    describeNode: (classType: string | undefined) => string;
    /** Per-node progress labels from the graph builder (upscale / detail passes). */
    stages?: Record<string, StageSpec>;
    /** List-item completions per staged node ("tile 3/15", "chunk 2"). */
    stageCounts?: Record<string, number>;
    /** Upscale the video after the render (or instead of one, for upscale-only jobs). */
    videoUpscale?: VideoUpscalePlan;
    /** 'upscale' = the job manager is streaming upscale segments (it polls them itself). */
    phase?: 'render' | 'upscale';
    /** "part 2/5" while segments run. */
    partLabel?: string;
}

const TERMINAL: LocalJobStatus[] = ['completed', 'failed', 'cancelled'];
const RETAIN_MS = 60 * 60 * 1000;
const POLL_MS = 2_500;
// No ComfyUI events for this long while running = its worker is wedged (e.g. a
// custom node crashed the prompt thread). Model loads emit events well within this.
const STALL_MS = 10 * 60 * 1000;

// Stage → overall progress. Sampling fills 0.20..0.85 from step value/max.
const STAGE_PROGRESS: Record<string, number> = {
    UNETLoader: 0.03, LoraLoaderModelOnly: 0.05, MiniMaxH3SigmaShift: 0.06, CLIPLoader: 0.08, VAELoader: 0.1,
    LoadImage: 0.11, LoadAudio: 0.11, VHS_LoadVideo: 0.11,
    MiniMaxH3ReferenceToVideo: 0.12, MiniMaxH3ImageToVideo: 0.12, MiniMaxH3AddGuide: 0.18,
    VRAM_Debug: 0.19, MiniMaxChunkFeedForward: 0.19, MiniMaxLowVRAMAttention: 0.19,
    SamplerCustomAdvanced: 0.2, VAEDecode: 0.86, VAEDecodeTiled: 0.86, VAEDecodeAudio: 0.92, VHS_VideoCombine: 0.95,
    // Image models
    CheckpointLoaderSimple: 0.05, CLIPTextEncode: 0.12, Krea2EditRebalance: 0.14, VAEEncode: 0.15, ReferenceLatent: 0.16, SaveImage: 0.95,
};

class LocalJobManager {
    private jobs = new Map<string, LocalJob>();
    private byPrompt = new Map<string, string>();
    /** Idempotency: `${owner}:${clientRequestId}` → the job it created (in flight or done). */
    private byRequestKey = new Map<string, Promise<string>>();
    private wsUnsubscribe?: () => void;
    readonly events = new ComfyEventStream();

    /**
     * Queue a job. A repeated clientRequestId (browser resend after a network
     * change, double click) returns the original job instead of a second render.
     */
    async submit(params: {
        model: LocalModelDefinition<unknown>;
        request: unknown;
        userId: string | null;
        isPublic?: boolean;
        clientRequestId?: string;
    }): Promise<LocalJobSnapshot> {
        this.gc();
        const requestKey = params.clientRequestId ? `${params.userId ?? 'anon'}:${params.clientRequestId}` : undefined;
        const existing = requestKey ? this.byRequestKey.get(requestKey) : undefined;
        if (existing) {
            const snap = this.snapshot(await existing);
            if (snap) return snap;
        }
        const created = this.create(params, requestKey);
        if (requestKey) {
            this.byRequestKey.set(requestKey, created.then(s => s.id));
            created.catch(() => this.byRequestKey.delete(requestKey));
        }
        return created;
    }

    private async create(params: {
        model: LocalModelDefinition<unknown>;
        request: unknown;
        userId: string | null;
        isPublic?: boolean;
    }, requestKey: string | undefined): Promise<LocalJobSnapshot> {
        const id = randomUUID();
        const built = params.model.build(params.request, { filenamePrefix: `flypic/local_${id.slice(0, 8)}` });
        // Upscale-only video jobs have no render prompt: the source is already in ComfyUI's input.
        const pipelineOnly = !!built.videoUpscale?.source;

        // Listen before queueing so the first progress events aren't missed.
        this.wsUnsubscribe ??= this.events.subscribe(msg => this.onMessage(msg));
        await this.events.ensureConnected();

        let promptId = `pipeline:${id}`;
        if (!pipelineOnly) {
            try {
                const queued = await comfy.queuePrompt(built.graph, this.events.clientId, { flypic_job_id: id });
                promptId = queued.prompt_id;
            } catch (err) {
                this.releaseSocketIfIdle();
                throw err;
            }
        }

        const job: LocalJob = {
            id,
            promptId,
            requestKey,
            modelId: params.model.modelId,
            mediaType: params.model.type,
            userId: params.userId,
            isPublic: params.isPublic ?? false,
            status: 'queued',
            stage: 'Queued on local GPU',
            progress: 0,
            createdAt: Date.now(),
            summary: params.model.summarize(params.request),
            seed: built.seed,
            outputNodeId: built.outputNodeId,
            nodeClasses: classMap(built.graph),
            listeners: new Set(),
            describeNode: params.model.describeNode,
            lastActivityAt: Date.now(),
            missingPolls: 0,
            stages: built.stages,
            videoUpscale: built.videoUpscale,
            phase: pipelineOnly ? 'upscale' : 'render',
            notice: built.notice,
            oomHint: built.oomHint,
        };
        this.jobs.set(id, job);
        if (pipelineOnly) {
            void this.runUpscaleOnly(job);
            return snapshot(job);
        }
        this.byPrompt.set(promptId, id);
        job.pollTimer = setInterval(() => void this.poll(job), POLL_MS);
        void this.poll(job);
        return snapshot(job);
    }

    get(id: string): LocalJob | undefined {
        return this.jobs.get(id);
    }

    snapshot(id: string): LocalJobSnapshot | undefined {
        const job = this.jobs.get(id);
        return job ? snapshot(job) : undefined;
    }

    listen(id: string, fn: (s: LocalJobSnapshot) => void): () => void {
        const job = this.jobs.get(id);
        if (!job) return () => {};
        job.listeners.add(fn);
        return () => job.listeners.delete(fn);
    }

    async cancel(id: string): Promise<LocalJobSnapshot | undefined> {
        const job = this.jobs.get(id);
        if (!job) return undefined;
        if (!TERMINAL.includes(job.status) && job.status !== 'saving') {
            await comfy.cancel(job.promptId).catch(err => console.warn('[local-jobs] cancel failed', err));
            this.finish(job, { status: 'cancelled', stage: 'Cancelled', error: 'Generation was cancelled' });
        }
        return snapshot(job);
    }

    // ── internals ────────────────────────────────────────────────────────────

    private update(job: LocalJob, patch: Partial<LocalJobSnapshot>) {
        if (TERMINAL.includes(job.status)) return;
        // A render that gets upscaled afterwards only fills the first part of the bar.
        if (patch.progress !== undefined && job.videoUpscale && !job.videoUpscale.source && job.phase !== 'upscale') {
            patch.progress *= renderShare(job.videoUpscale);
        }
        if (patch.progress !== undefined) patch.progress = Math.max(job.progress, Math.min(1, patch.progress));
        Object.assign(job, patch);
        const snap = snapshot(job);
        for (const fn of job.listeners) {
            try { fn(snap); } catch { /* listener gone */ }
        }
    }

    /** Jobs not yet finished, oldest first (GPU status pill). */
    active(): LocalJob[] {
        return [...this.jobs.values()].filter(j => !TERMINAL.includes(j.status)).sort((a, b) => a.createdAt - b.createdAt);
    }

    private finish(job: LocalJob, patch: Partial<LocalJobSnapshot>) {
        if (TERMINAL.includes(job.status)) return;
        const finishedAt = Date.now();
        const renderMs = patch.status === 'completed' ? finishedAt - (job.startedAt ?? job.createdAt) : undefined;
        this.update(job, { ...patch, finishedAt, renderMs });
        if (job.pollTimer) clearInterval(job.pollTimer);
        job.pollTimer = undefined;
        this.releaseSocketIfIdle();
    }

    private releaseSocketIfIdle() {
        const active = [...this.jobs.values()].some(j => !TERMINAL.includes(j.status));
        if (!active && this.wsUnsubscribe) {
            this.wsUnsubscribe();
            this.wsUnsubscribe = undefined;
        }
    }

    private onMessage(msg: ComfyWsMessage) {
        const promptId = msg.data?.prompt_id;
        const job = promptId ? this.jobs.get(this.byPrompt.get(promptId) ?? '') : undefined;
        if (!job || TERMINAL.includes(job.status)) return;
        job.lastActivityAt = Date.now();

        switch (msg.type) {
            case 'execution_start':
                // Upscale segments start their own prompts: keep the job's clock and stage.
                if (job.phase === 'upscale') break;
                this.update(job, { status: 'running', stage: 'Starting', startedAt: job.startedAt ?? Date.now(), queuePosition: undefined, progress: 0.01 });
                break;
            case 'executing': {
                const node = msg.data.node as string | null | undefined;
                if (!node) break; // prompt finished; history poll finalizes
                const cls = job.nodeClasses[node];
                const staged = job.stages?.[node];
                if (job.phase === 'upscale') {
                    this.update(job, { status: 'running', stage: this.withPart(job, staged?.label ?? 'Upscaling') });
                    break;
                }
                if (staged) {
                    this.update(job, { status: 'running', stage: staged.label, step: undefined, progress: staged.from, startedAt: job.startedAt ?? Date.now() });
                    break;
                }
                this.update(job, {
                    status: 'running',
                    stage: job.describeNode(cls),
                    step: cls === 'SamplerCustomAdvanced' ? job.step : undefined,
                    progress: STAGE_PROGRESS[cls] ?? job.progress,
                    startedAt: job.startedAt ?? Date.now(),
                    samplingStartedAt: cls === 'SamplerCustomAdvanced' ? (job.samplingStartedAt ?? Date.now()) : job.samplingStartedAt,
                });
                break;
            }
            case 'progress': {
                const value = Number(msg.data.value);
                const max = Number(msg.data.max) || 1;
                const node = String(msg.data.node ?? '');
                const cls = job.nodeClasses[node];
                const staged = job.stages?.[node];
                if (staged) {
                    if (staged.unit) this.stageProgress(job, node, staged, value, max);
                    break;
                }
                // Only sampler steps are meaningful to users; loaders/VAEs report byte/tile progress.
                if (cls === 'SamplerCustomAdvanced' && job.phase !== 'upscale') {
                    this.update(job, {
                        stage: `Generating · step ${value}/${max}`,
                        step: { value, max },
                        stepAt: Date.now(),
                        firstStepAt: job.firstStepAt ?? Date.now(),
                        samplingStartedAt: job.samplingStartedAt ?? Date.now(),
                        progress: 0.2 + 0.65 * (value / max),
                    });
                }
                break;
            }
            case 'execution_success':
                void this.poll(job);
                break;
            case 'execution_error': {
                const d = msg.data as { exception_message?: string; node_type?: string };
                this.finish(job, {
                    status: 'failed',
                    stage: 'Failed',
                    error: friendlyError(`${d.node_type ? `${d.node_type}: ` : ''}${(d.exception_message || 'execution error').trim()}`, job.oomHint),
                });
                break;
            }
            case 'execution_interrupted':
                this.finish(job, { status: 'cancelled', stage: 'Cancelled', error: 'Generation was cancelled' });
                break;
        }
    }

    /** "Adding detail · tile 3/15", "Upscaling (SeedVR2) · chunk 2", "Upscaling · 40%". */
    private stageProgress(job: LocalJob, node: string, stage: StageSpec, value: number, max: number) {
        let label = stage.label;
        let frac: number | undefined;
        if (stage.unit === 'tile' || stage.unit === 'chunk') {
            const counts = (job.stageCounts ??= {});
            if (value >= max) counts[node] = (counts[node] ?? 0) + 1;
            const done = counts[node] ?? 0;
            const current = stage.total ? Math.min(stage.total, value >= max ? done : done + 1) : Math.max(1, value >= max ? done : done + 1);
            label = `${stage.label} · ${stage.unit} ${current}${stage.total ? `/${stage.total}` : ''}`;
            if (stage.total) frac = done / stage.total;
        } else if (stage.unit === 'percent') {
            label = `${stage.label} · ${Math.round((100 * value) / max)}%`;
            frac = value / max;
        } else {
            label = `${stage.label} · step ${value}/${max}`;
            frac = value / max;
        }
        const patch: Partial<LocalJobSnapshot> = { stage: job.phase === 'upscale' ? this.withPart(job, label) : label };
        if (frac !== undefined && job.phase !== 'upscale') patch.progress = stage.from + (stage.to - stage.from) * frac;
        this.update(job, patch);
    }

    private withPart(job: LocalJob, label: string): string {
        return job.partLabel ? `${label} · ${job.partLabel}` : label;
    }

    private async poll(job: LocalJob) {
        // While upscale segments run, runVideoUpscale polls their prompts itself.
        if (TERMINAL.includes(job.status) || job.finalizing || job.phase === 'upscale') return;
        let entry: ComfyHistoryEntry | null;
        try {
            entry = await comfy.history(job.promptId);
        } catch (err) {
            // Transient: ComfyUI restarting. Give up only if it stays down for a while.
            if (Date.now() - job.createdAt > 60_000 && err instanceof ComfyUIError && err.status === 503 && !this.events.connected) {
                this.finish(job, { status: 'failed', stage: 'Failed', error: err.message });
            }
            return;
        }
        if (!entry) {
            const position = await this.queuePosition(job.promptId);
            if (position === null) {
                // Twice in a row (history is written just after the queue entry clears).
                if (++job.missingPolls >= 2) {
                    this.finish(job, { status: 'failed', stage: 'Failed', error: 'ComfyUI lost this job (was it restarted?). Try again.' });
                }
                return;
            }
            job.missingPolls = 0;
            if (job.status === 'queued' && position !== undefined && position !== job.queuePosition) {
                this.update(job, {
                    queuePosition: position,
                    stage: position > 0 ? `Queued · ${position} ahead` : 'Queued on local GPU',
                });
            }
            if (job.status === 'running' && Date.now() - job.lastActivityAt > STALL_MS) {
                this.finish(job, {
                    status: 'failed',
                    stage: 'Failed',
                    error: 'ComfyUI stopped responding mid-job (its worker may have crashed — check the ComfyUI log and restart it).',
                });
                void comfy.cancel(job.promptId).catch(() => {});
            }
            return;
        }
        const failure = historyError(entry);
        if (entry.status?.status_str === 'error' || failure) {
            this.finish(job, {
                status: failure === 'Generation was cancelled' ? 'cancelled' : 'failed',
                stage: 'Failed',
                error: friendlyError(failure ?? 'ComfyUI reported an error', job.oomHint),
            });
            return;
        }
        if (entry.status?.completed || entry.outputs && Object.keys(entry.outputs).length) {
            await this.finalize(job, entry);
        }
    }

    /** Jobs ahead in ComfyUI's queue; null = the prompt isn't queued at all; undefined = unknown. */
    private async queuePosition(promptId: string): Promise<number | null | undefined> {
        try {
            const q = await comfy.queue();
            const running = q.queue_running.length;
            // Queue items are [number, prompt_id, graph, extra, outputs]; pending isn't ordered.
            const pending = [...q.queue_pending].sort((a, b) => Number(a[0]) - Number(b[0]));
            const idx = pending.findIndex(item => item[1] === promptId);
            if (idx === -1) return q.queue_running.some(item => item[1] === promptId) ? 0 : null;
            return running + idx;
        } catch {
            return undefined;
        }
    }

    private async finalize(job: LocalJob, entry: ComfyHistoryEntry) {
        if (job.finalizing) return;
        job.finalizing = true;
        try {
            if (job.mediaType === 'image') {
                await this.finalizeImages(job, entry);
                return;
            }
            const file = pickOutputFile(entry, job.outputNodeId);
            if (!file) throw new Error('ComfyUI finished without producing a video');
            let data: Buffer;
            let ext: string;
            let contentType: string;
            if (job.videoUpscale) {
                data = await this.runVideoUpscale(job, file);
                ext = 'mp4';
                contentType = 'video/mp4';
            } else {
                const res = await comfy.fetchOutput(file);
                data = Buffer.from(await res.arrayBuffer());
                ext = (file.filename.split('.').pop() || 'mp4').toLowerCase();
                contentType = res.headers.get('content-type') || (ext === 'mp4' ? 'video/mp4' : 'application/octet-stream');
            }
            await this.storeVideo(job, data, ext, contentType);
        } catch (err) {
            this.finish(job, { status: 'failed', stage: 'Failed', error: err instanceof Error ? err.message : String(err) });
        } finally {
            job.finalizing = false;
        }
    }

    /** Store a finished video + its Generation row, then complete the job. */
    private async storeVideo(job: LocalJob, data: Buffer, ext: string, contentType: string) {
        {
            this.update(job, { status: 'saving', stage: 'Saving to your library', progress: 0.97 });
            const outW = job.summary.upscale?.width ?? job.summary.width;
            const outH = job.summary.upscale?.height ?? job.summary.height;
            const stored = await storeLocalOutput(data, {
                baseName: `local_${job.id.replace(/-/g, '').slice(0, 16)}`,
                ext,
                contentType,
                userId: job.userId,
            });

            let generationId: string | undefined;
            if (job.userId) {
                try {
                    // Lazy: the desktop worker (userId null) never touches the DB, so it mustn't load Prisma.
                    const { prisma } = await import('@/lib/db');
                    const gen = await prisma.generation.create({
                        data: {
                            userId: job.userId,
                            prompt: job.summary.prompt || `[${job.summary.mode}]`,
                            imageUrl: stored.url,
                            type: 'video',
                            model: job.modelId,
                            aspectRatio: job.summary.aspectRatio,
                            creditsUsed: 0,
                            duration: Date.now() - (job.startedAt ?? job.createdAt),
                            width: outW,
                            height: outH,
                            isPublic: job.isPublic,
                        },
                        select: { id: true },
                    });
                    generationId = gen.id;
                } catch (err) {
                    console.error('[local-jobs] Generation row failed (output kept):', err);
                }
            }

            this.finish(job, {
                status: 'completed',
                stage: 'Done',
                progress: 1,
                result: {
                    url: stored.url,
                    generationId,
                    storage: stored.storage,
                    width: outW,
                    height: outH,
                    frames: job.summary.frames,
                    seed: job.seed,
                },
            });
        }
    }

    /** Upscale-only video job: no render prompt, straight to the segment pipeline. */
    private async runUpscaleOnly(job: LocalJob) {
        job.finalizing = true;
        try {
            this.update(job, { status: 'running', stage: 'Upscaling · reading the video', startedAt: Date.now(), progress: 0.02 });
            const data = await this.runVideoUpscale(job, null);
            await this.storeVideo(job, data, 'mp4', 'video/mp4');
        } catch (err) {
            this.finish(job, { status: 'failed', stage: 'Failed', error: err instanceof Error ? err.message : String(err) });
        } finally {
            job.finalizing = false;
            this.releaseSocketIfIdle();
        }
    }

    /**
     * Stream a video through the upscaler in RAM-bounded segments (each its own
     * ComfyUI prompt), then join the segments and remux the source soundtrack.
     * Holding a whole 4K clip as float32 frames in ComfyUI (~100 MB/frame, several
     * copies in the SeedVR2 chain) would need tens of GB of RAM.
     */
    private async runVideoUpscale(job: LocalJob, renderFile: ComfyOutputFile | null): Promise<Buffer> {
        const plan = job.videoUpscale!;
        job.phase = 'upscale';
        // Upscale-only jobs have no render phase: their bar starts near zero.
        const renderEnd = plan.source ? 0.03 : renderShare(plan);
        const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'flypic-upscale-'));
        try {
            // 1. The source file, in ComfyUI's input folder (ingestInput gives silent clips a
            //    silent track — VHS_LoadVideo can crash ComfyUI's worker on track-less files).
            let sourceName: string;
            let srcBuf: Buffer;
            if (plan.source) {
                const slash = plan.source.name.lastIndexOf('/');
                const res = await comfy.fetchOutput({
                    filename: plan.source.name.slice(slash + 1), subfolder: slash > 0 ? plan.source.name.slice(0, slash) : '', type: 'input',
                });
                srcBuf = Buffer.from(await res.arrayBuffer());
                sourceName = plan.source.name;
            } else {
                const res = await comfy.fetchOutput(renderFile!);
                srcBuf = Buffer.from(await res.arrayBuffer());
                sourceName = (await ingestInput(srcBuf, `render_${job.id.slice(0, 8)}.mp4`, 'video/mp4')).name;
            }
            const srcExt = path.extname(sourceName) || '.mp4';
            const srcPath = path.join(tmp, `source${srcExt}`);
            await fs.writeFile(srcPath, srcBuf);

            const info = await probeVideo(srcPath);
            const srcW = info?.width || plan.srcW;
            const srcH = info?.height || plan.srcH;
            const fps = 24;
            const frames = info?.frames || plan.frames;
            if (!srcW || !srcH || !frames) throw new Error('Could not read the video to upscale');
            const size = upscaleTargetSize(srcW, srcH, plan.upscale.target, 'video');
            job.summary = {
                ...job.summary,
                width: srcW,
                height: srcH,
                frames,
                upscale: { width: size.width, height: size.height, method: plan.upscale.method },
            };

            // 2. Segments sized to the RAM that's actually free right now.
            const vramFree = (await comfy.systemStats().catch(() => null))?.devices?.[0]?.vram_free;
            const { core, context } = segmentShape(plan.upscale.method, size.width * size.height, await availableRamBytes(), vramFree);
            const segments = planVideoSegments(frames, core, context);
            const files: string[] = [];
            for (const [k, seg] of segments.entries()) {
                if (TERMINAL.includes(job.status)) throw new Error(job.error || 'Generation was cancelled');
                job.partLabel = segments.length > 1 ? `part ${k + 1}/${segments.length}` : undefined;
                this.update(job, {
                    status: 'running',
                    stage: this.withPart(job, 'Upscaling'),
                    progress: renderEnd + (0.96 - renderEnd) * (k / segments.length),
                });
                const built = buildVideoUpscaleSegmentGraph({
                    source: sourceName, fps, srcW, srcH, upscale: plan.upscale, segment: seg, seed: plan.seed,
                    filenamePrefix: `flypic/upseg_${job.id.slice(0, 8)}_${k}`, crf: 16,
                });
                job.stages = built.stages;
                job.stageCounts = {};
                job.nodeClasses = classMap(built.graph);
                job.lastActivityAt = Date.now();
                const queued = await comfy.queuePrompt(built.graph, this.events.clientId, { flypic_job_id: job.id });
                this.byPrompt.set(queued.prompt_id, job.id);
                job.promptId = queued.prompt_id;
                const entry = await this.waitForPrompt(job, queued.prompt_id);
                const out = pickOutputFile(entry, built.outputNodeId);
                if (!out) throw new Error('The upscaler finished without producing video');
                const res = await comfy.fetchOutput(out);
                const segPath = path.join(tmp, `seg_${String(k).padStart(4, '0')}.mp4`);
                await fs.writeFile(segPath, Buffer.from(await res.arrayBuffer()));
                files.push(segPath);
            }

            // 3. Join losslessly + put the original soundtrack back (stream copy, never re-encoded).
            //    The concat demuxer drops frames at mp4 boundaries (edit lists / container durations),
            //    so each segment becomes a raw Annex-B H.264 stream; those concatenate byte-for-byte
            //    (identical encoder settings) and are remuxed at a fixed 24 fps.
            job.partLabel = undefined;
            this.update(job, { stage: 'Upscaling · joining + adding the soundtrack', progress: 0.96 });
            const rawPath = path.join(tmp, 'video.h264');
            for (const f of files) {
                const raw = `${f}.h264`;
                await execFileAsync('ffmpeg', ['-v', 'error', '-y', '-i', f, '-c:v', 'copy', '-bsf:v', 'h264_mp4toannexb', '-f', 'h264', raw], { timeout: 120_000 });
                await fs.appendFile(rawPath, await fs.readFile(raw));
                await fs.unlink(raw).catch(() => {});
            }
            const outPath = path.join(tmp, 'upscaled.mp4');
            const args = ['-v', 'error', '-y', '-framerate', String(fps), '-f', 'h264', '-i', rawPath];
            if (info?.hasAudio) args.push('-i', srcPath, '-map', '0:v:0', '-map', '1:a:0', '-c:a', 'copy');
            else args.push('-map', '0:v:0');
            args.push('-c:v', 'copy', '-movflags', '+faststart', outPath);
            await execFileAsync('ffmpeg', args, { timeout: 300_000 });
            return await fs.readFile(outPath);
        } finally {
            job.partLabel = undefined;
            await fs.rm(tmp, { recursive: true, force: true }).catch(() => {});
        }
    }

    /** Wait for one upscale-segment prompt; throws on error, cancel, a lost prompt or a stall. */
    private async waitForPrompt(job: LocalJob, promptId: string): Promise<ComfyHistoryEntry> {
        let missing = 0;
        for (;;) {
            if (TERMINAL.includes(job.status)) throw new Error(job.error || 'Generation was cancelled');
            let entry: ComfyHistoryEntry | null = null;
            try { entry = await comfy.history(promptId); } catch { /* transient: ComfyUI busy/restarting */ }
            if (entry) {
                const failure = historyError(entry);
                if (entry.status?.status_str === 'error' || failure) throw new Error(friendlyError(failure ?? 'ComfyUI reported an error'));
                if (entry.status?.completed || (entry.outputs && Object.keys(entry.outputs).length)) return entry;
            } else {
                const position = await this.queuePosition(promptId);
                if (position === null) {
                    if (++missing >= 3) throw new Error('ComfyUI lost the upscale job (was it restarted?). Try again.');
                } else {
                    missing = 0;
                }
                if (Date.now() - job.lastActivityAt > STALL_MS) {
                    void comfy.cancel(promptId).catch(() => {});
                    throw new Error('ComfyUI stopped responding while upscaling.');
                }
            }
            await new Promise(r => setTimeout(r, 1_500));
        }
    }

    /** Image models: store every PNG of the batch, with one Generation row (type image) each. */
    private async finalizeImages(job: LocalJob, entry: ComfyHistoryEntry) {
        const files = pickImageOutputs(entry, job.outputNodeId);
        if (!files.length) throw new Error('ComfyUI finished without producing an image');
        this.update(job, { status: 'saving', stage: 'Saving to your library', progress: 0.97 });

        const baseName = `local_${job.id.replace(/-/g, '').slice(0, 16)}`;
        const duration = Date.now() - (job.startedAt ?? job.createdAt);
        const images: { url: string; generationId?: string }[] = [];
        let storage: 'blob' | 'disk' = 'disk';
        for (const [i, file] of files.entries()) {
            const res = await comfy.fetchOutput(file);
            const ext = (file.filename.split('.').pop() || 'png').toLowerCase();
            const stored = await storeLocalOutput(Buffer.from(await res.arrayBuffer()), {
                baseName: files.length > 1 ? `${baseName}_${i + 1}` : baseName,
                ext,
                contentType: res.headers.get('content-type') || `image/${ext === 'jpg' ? 'jpeg' : ext}`,
                userId: job.userId,
            });
            storage = stored.storage;
            let generationId: string | undefined;
            if (job.userId) {
                try {
                    // Lazy: the desktop worker (userId null) never touches the DB, so it mustn't load Prisma.
                    const { prisma } = await import('@/lib/db');
                    const gen = await prisma.generation.create({
                        data: {
                            userId: job.userId,
                            prompt: job.summary.prompt || `[${job.summary.mode}]`,
                            imageUrl: stored.url,
                            type: 'image',
                            model: job.modelId,
                            aspectRatio: job.summary.aspectRatio,
                            creditsUsed: 0,
                            duration,
                            width: job.summary.upscale?.width ?? job.summary.width,
                            height: job.summary.upscale?.height ?? job.summary.height,
                            isPublic: job.isPublic,
                        },
                        select: { id: true },
                    });
                    generationId = gen.id;
                } catch (err) {
                    console.error('[local-jobs] Generation row failed (image kept):', err);
                }
            }
            images.push({ url: stored.url, generationId });
        }

        this.finish(job, {
            status: 'completed',
            stage: 'Done',
            progress: 1,
            result: {
                url: images[0].url,
                generationId: images[0].generationId,
                storage,
                width: job.summary.upscale?.width ?? job.summary.width,
                height: job.summary.upscale?.height ?? job.summary.height,
                frames: 1,
                seed: job.seed,
                images,
            },
        });
    }

    private gc() {
        const now = Date.now();
        for (const [id, job] of this.jobs) {
            if (job.finishedAt && now - job.finishedAt > RETAIN_MS) {
                this.jobs.delete(id);
                // Upscale segments map several prompts to one job.
                for (const [prompt, jobId] of this.byPrompt) if (jobId === id) this.byPrompt.delete(prompt);
                if (job.requestKey) this.byRequestKey.delete(job.requestKey);
            }
        }
    }
}

function classMap(graph: ComfyGraph): Record<string, string> {
    return Object.fromEntries(Object.entries(graph).map(([id, n]) => [id, n.class_type]));
}

function snapshot(job: LocalJob): LocalJobSnapshot {
    return {
        id: job.id,
        modelId: job.modelId,
        status: job.status,
        stage: job.stage,
        progress: job.progress,
        step: job.step,
        queuePosition: job.queuePosition,
        createdAt: job.createdAt,
        startedAt: job.startedAt,
        finishedAt: job.finishedAt,
        samplingStartedAt: job.samplingStartedAt,
        firstStepAt: job.firstStepAt,
        stepAt: job.stepAt,
        renderMs: job.renderMs,
        summary: job.summary,
        seed: job.seed,
        result: job.result,
        error: job.error,
        notice: job.notice,
    };
}

/** Frames / size / soundtrack of a video file (ffprobe), or null. */
async function probeVideo(file: string): Promise<{ width: number; height: number; frames: number; hasAudio: boolean } | null> {
    try {
        const { stdout } = await execFileAsync('ffprobe', [
            '-v', 'error', '-count_packets', '-show_entries', 'stream=codec_type,width,height,nb_read_packets,r_frame_rate:format=duration',
            '-of', 'json', file,
        ], { timeout: 60_000 });
        const j = JSON.parse(stdout) as {
            streams?: { codec_type?: string; width?: number; height?: number; nb_read_packets?: string; r_frame_rate?: string }[];
            format?: { duration?: string };
        };
        const v = j.streams?.find(s => s.codec_type === 'video');
        if (!v?.width || !v.height) return null;
        const [n, d] = (v.r_frame_rate ?? '24/1').split('/').map(Number);
        const fps = d ? n / d : 24;
        const packets = Number(v.nb_read_packets);
        // Segments load at 24 fps; other rates are resampled, so count frames at 24.
        const frames = Math.abs(fps - 24) < 0.01 && packets > 0 ? packets : Math.round(Number(j.format?.duration ?? 0) * 24);
        return { width: v.width, height: v.height, frames, hasAudio: (j.streams ?? []).some(s => s.codec_type === 'audio') };
    } catch {
        return null;
    }
}

/** MemAvailable (Linux), else free memory. */
async function availableRamBytes(): Promise<number> {
    try {
        const m = (await fs.readFile('/proc/meminfo', 'utf8')).match(/MemAvailable:\s+(\d+) kB/);
        if (m) return Number(m[1]) * 1024;
    } catch { /* not Linux */ }
    return os.freemem();
}

/** Share of the progress bar the render gets when the video is upscaled afterwards (upscale dominates). */
function renderShare(plan: VideoUpscalePlan): number {
    return plan.upscale.method === 'rtx' ? 0.75 : 0.3;
}

/**
 * Frames SeedVR2TemporalChunk's "auto" mode will put in one chunk (same formula
 * as comfy_extras/nodes_seedvr.py: free − 8.5 GiB reserved − 4 × 0.55 GiB, at
 * 0.55 GiB per megapixel per latent frame; 1 latent frame = 1 pixel frame, then +4).
 */
function seedvr2ChunkFrames(outPixels: number, vramFreeBytes: number | undefined): number {
    if (!vramFreeBytes) return 5;
    const budgetGiB = vramFreeBytes / 1024 ** 3 - 8.5 - 4 * 0.55;
    const latentFrames = Math.max(1, Math.floor(budgetGiB / (0.55 * (outPixels / 1e6))));
    return 4 * (latentFrames - 1) + 1;
}

/**
 * Frames per upscale segment. ComfyUI keeps several float32 copies of every
 * output frame (SeedVR2: resized, padded, decoded, colour-corrected ≈ 4.5×;
 * RTX: ≈ 2.5×), so a segment gets about half the free RAM. SeedVR2 segments
 * keep a 4n+1 core and load 2 context frames on each side — unless its chunks
 * will be single frames (little free VRAM at 4K), when context buys nothing.
 */
function segmentShape(method: string, outPixels: number, freeBytes: number, vramFreeBytes?: number): { core: number; context: number } {
    const frameBytes = outPixels * 3 * 4;
    const budget = Math.min(12e9, Math.max(1.5e9, freeBytes * 0.5));
    if (method === 'rtx') {
        return { core: Math.min(96, Math.max(8, Math.floor(budget / (2.5 * frameBytes)))), context: 0 };
    }
    const context = seedvr2ChunkFrames(outPixels, vramFreeBytes) > 1 ? 2 : 0;
    const loadable = Math.floor(budget / (4.5 * frameBytes));
    const core = Math.min(45, Math.max(5, loadable - 2 * context));
    return { core: 4 * Math.floor((core - 1) / 4) + 1, context };
}

/** ComfyUI's raw failure → user-facing text. A CUDA OOM never surfaces as an allocator dump. */
export function friendlyError(message: string, oomHint?: string): string {
    if (/out of memory|OutOfMemory|CUDA error: out of memory|Allocation on device/i.test(message)) {
        return oomHint ?? 'The GPU ran out of memory. Try Draft quality, a shorter duration, or fewer references.';
    }
    return message.length > 600 ? `${message.slice(0, 600)}…` : message;
}

const globalForJobs = globalThis as unknown as { __flypicLocalJobs?: LocalJobManager };
export const localJobs: LocalJobManager = globalForJobs.__flypicLocalJobs ?? (globalForJobs.__flypicLocalJobs = new LocalJobManager());
// `next dev` HMR re-evaluates this module but keeps the singleton (and its
// in-flight jobs). Re-bind it to the fresh class so edited methods apply
// without a server restart; fields added later start out undefined.
if (Object.getPrototypeOf(localJobs) !== LocalJobManager.prototype) {
    Object.setPrototypeOf(localJobs, LocalJobManager.prototype);
}

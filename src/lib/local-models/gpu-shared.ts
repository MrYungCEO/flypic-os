/**
 * Client-safe types + pure helpers for the local GPU status pill and the
 * local execution timer. The server fills `LocalGpuStatus` (see gpu.ts); the
 * UI turns it into a colour state, a plain-language headline and an ETA.
 */

export interface LocalGpuStats {
    /** "NVIDIA GeForce RTX 5090" */
    name: string;
    /** "RTX 5090" */
    shortName: string;
    /** Where the per-GPU numbers came from. ComfyUI-only = VRAM totals, nothing else. */
    source: 'nvidia-smi' | 'comfyui';
    loadPct?: number;
    vramUsedMb: number;
    vramTotalMb: number;
    /** VRAM held by the ComfyUI process (nvidia-smi per-process accounting). */
    vramComfyMb?: number;
    /** VRAM held by every other process on this GPU. */
    vramOtherMb?: number;
    tempC?: number;
    /** Degrees left before the driver starts slowing the GPU down. */
    tempMarginC?: number;
    powerW?: number;
    powerLimitW?: number;
    fanPct?: number;
    clockCoreMhz?: number;
    clockCoreMaxMhz?: number;
    clockMemMhz?: number;
    clockMemMaxMhz?: number;
    pstate?: string;
    driver?: string;
    cuda?: string;
}

/** Only non-sensitive job fields: no prompt, no user, no ids for other people's jobs. */
export interface LocalGpuJob {
    /** Present only when the job belongs to the caller. */
    id?: string;
    mine: boolean;
    status: 'queued' | 'running' | 'saving';
    stage: string;
    step?: { value: number; max: number };
    createdAt: number;
    startedAt?: number;
    samplingStartedAt?: number;
    firstStepAt?: number;
    stepAt?: number;
    frames?: number;
    width?: number;
    height?: number;
}

export interface LocalGpuStatus {
    enabled: boolean;
    reachable: boolean;
    error?: string;
    /** Server clock at response time (ms) — timers use server timestamps. */
    serverTime: number;
    gpu?: LocalGpuStats;
    comfy?: { version?: string; pytorch?: string; queueRunning: number; queuePending: number };
    /** The Flypic job currently on the GPU (or next in line), if any. */
    job: LocalGpuJob | null;
}

export type GpuState = 'idle' | 'rendering' | 'hot' | 'error';

/** "NVIDIA GeForce RTX 5090" → "RTX 5090"; "NVIDIA RTX A6000" → "RTX A6000". */
export function shortGpuName(name: string): string {
    const cleaned = name
        .replace(/^cuda:\d+\s*/i, '')
        .replace(/\s*:\s*\w+$/, '') // ComfyUI appends ": cudaMallocAsync"
        .replace(/\b(NVIDIA|GeForce|Corporation)\b/gi, '')
        .replace(/\s+/g, ' ')
        .trim();
    return cleaned || name;
}

export const GPU_THRESHOLDS = {
    hotC: 83,
    /** Driver slowdown margin at or below this = hot, whatever the absolute temp. */
    hotMarginC: 5,
    /** Used / total at or above this = near-full VRAM. */
    vramNearFull: 0.92,
    /** GPU load while ComfyUI is idle above this = another app is using it. */
    busyLoadPct: 30,
} as const;

export function vramFraction(g: LocalGpuStats): number {
    return g.vramTotalMb > 0 ? g.vramUsedMb / g.vramTotalMb : 0;
}

export function isHot(g: LocalGpuStats | undefined): boolean {
    if (!g) return false;
    return (g.tempC !== undefined && g.tempC >= GPU_THRESHOLDS.hotC)
        || (g.tempMarginC !== undefined && g.tempMarginC <= GPU_THRESHOLDS.hotMarginC);
}

export function isVramNearFull(g: LocalGpuStats | undefined): boolean {
    return !!g && vramFraction(g) >= GPU_THRESHOLDS.vramNearFull;
}

function jobPhrase(job: LocalGpuJob): string {
    if (job.status === 'queued') return 'Queued';
    if (job.status === 'saving') return 'Saving';
    if (job.step && /step/i.test(job.stage)) return `Rendering (step ${job.step.value}/${job.step.max})`;
    switch (jobPhase(job)) {
        case 'loading': return 'Rendering · loading models';
        case 'decoding': return 'Rendering · decoding';
        case 'upscaling': return 'Upscaling';
        case 'saving': return 'Saving';
        default: return 'Rendering';
    }
}

/** Colour state + plain-language headline for the pill and popover. */
export function gpuHealth(s: LocalGpuStatus | null, opts: { stale?: boolean } = {}): { state: GpuState; headline: string } {
    if (!s || !s.reachable || opts.stale) {
        return { state: 'error', headline: s?.reachable === false ? 'ComfyUI unreachable' : 'GPU status unavailable' };
    }
    const g = s.gpu;
    const running = (s.comfy?.queueRunning ?? 0) > 0;
    if (running || s.job?.status === 'running' || s.job?.status === 'saving') {
        return { state: 'rendering', headline: s.job ? jobPhrase(s.job) : 'Rendering (another ComfyUI job)' };
    }
    if (s.job?.status === 'queued' || (s.comfy?.queuePending ?? 0) > 0) {
        return { state: 'rendering', headline: 'Queued' };
    }
    if (g && isHot(g)) return { state: 'hot', headline: `Running hot (${g.tempC ?? '?'}°C)` };
    if (g && isVramNearFull(g)) {
        const otherHeavy = g.vramOtherMb !== undefined && g.vramOtherMb > g.vramTotalMb * 0.25;
        return {
            state: 'hot',
            headline: otherHeavy || g.vramComfyMb === undefined
                ? 'Busy with another app: low free memory'
                : 'Ready · low free memory (ComfyUI is holding its models)',
        };
    }
    if (g?.loadPct !== undefined && g.loadPct >= GPU_THRESHOLDS.busyLoadPct) {
        return { state: 'idle', headline: `Busy with another app: GPU at ${g.loadPct}%` };
    }
    return { state: 'idle', headline: 'Ready' };
}

/** m:ss (h:mm:ss past an hour). */
export function formatClock(ms: number): string {
    const s = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = String(s % 60).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

/** "1m 24s", "42s", "1h 3m". */
export function formatDurationWords(ms: number): string {
    const s = Math.max(0, Math.round(ms / 1000));
    if (s < 60) return `${s}s`;
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    return h ? `${h}h ${m}m` : `${m}m ${s % 60}s`;
}

export interface JobTiming {
    status: string;
    createdAt: number;
    startedAt?: number;
    finishedAt?: number;
    samplingStartedAt?: number;
    firstStepAt?: number;
    stepAt?: number;
    step?: { value: number; max: number };
    renderMs?: number;
    frames?: number;
    width?: number;
    height?: number;
}

/** Elapsed since the job was queued (queued) or started on the GPU (otherwise), on the server clock. */
export function jobElapsedMs(job: JobTiming, serverNow: number): number {
    if (job.renderMs !== undefined) return job.renderMs;
    const from = job.status === 'queued' ? job.createdAt : (job.startedAt ?? job.createdAt);
    const to = job.finishedAt ?? serverNow;
    return Math.max(0, to - from);
}

/**
 * Remaining time, once the step rate is known (two sampler steps reported —
 * step 1 includes model warm-up/offload, so the rate is measured from its end):
 * seconds-per-step for the passes left, plus a decode/encode/save tail that
 * scales with the pixels decoded (13–28 s for 22 frames at 512–672 px on a busy 5090).
 */
export function jobEtaMs(job: JobTiming, serverNow: number): number | undefined {
    const { step, firstStepAt, stepAt } = job;
    if (job.status !== 'running' || !step || !firstStepAt || !stepAt || step.value < 2) return undefined;
    const perStep = (stepAt - firstStepAt) / (step.value - 1);
    const pixels = (job.frames ?? 0) * (job.width ?? 0) * (job.height ?? 0);
    const tail = 15_000 + pixels / 700;
    const remaining = perStep * (step.max - step.value) + tail - (serverNow - stepAt);
    return Math.max(0, remaining);
}

export type JobPhase = 'queued' | 'loading' | 'generating' | 'decoding' | 'upscaling' | 'saving';

export const JOB_PHASES: { id: JobPhase; label: string }[] = [
    { id: 'queued', label: 'Queued' },
    { id: 'loading', label: 'Loading' },
    { id: 'generating', label: 'Generating' },
    { id: 'decoding', label: 'Decoding' },
    { id: 'upscaling', label: 'Upscaling' },
    { id: 'saving', label: 'Saving' },
];

/** Coarse phase of a job from its status + stage text (stages come from describeNode). */
export function jobPhase(job: { status: string; stage: string }): JobPhase {
    if (job.status === 'queued') return 'queued';
    if (job.status === 'saving' || /^Saving/i.test(job.stage)) return 'saving';
    if (/^(Upscaling|Adding detail|Loading upscaler)/i.test(job.stage)) return 'upscaling';
    if (/^Generating/i.test(job.stage)) return 'generating';
    if (/^(Decoding|Encoding mp4)/i.test(job.stage)) return 'decoding';
    return 'loading';
}

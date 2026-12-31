/**
 * Live local-GPU status (server-only) for the studio's GPU pill.
 *
 * Sources, merged per request:
 *   - nvidia-smi → load, VRAM, temperature, power, fan, clocks, driver. Missing
 *     binary / non-NVIDIA host → falls back to ComfyUI's own VRAM numbers.
 *   - nvidia-smi compute-apps → VRAM held by the ComfyUI process vs everything
 *     else. Only numbers leave this module: no process names, command lines or pids.
 *   - ComfyUI /system_stats + /queue → version, device, queue depth.
 *   - The in-memory job manager → the Flypic job on the GPU (stage/step/timing).
 *
 * nvidia-smi runs as two long-lived streaming children (`-lms`), fixed args, no
 * shell, started on the first request and stopped after 30 s without one. Not
 * spawning per poll matters: fork() of a multi-GB Next process blocks the event
 * loop for 100–300 ms per spawn. The merged status is cached ~1 s with
 * in-flight de-duplication, so any number of polling tabs share one read.
 */

import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { readdir, readFile, readlink } from 'node:fs/promises';
import { comfy } from './comfyui/client';
import { comfyUrl, localModelsEnabled } from './config';
import { localJobs } from './jobs';
import { shortGpuName, type LocalGpuJob, type LocalGpuStats, type LocalGpuStatus } from './gpu-shared';

const CACHE_MS = 1_000;
const GPU_SAMPLE_MS = 1_000;
const APPS_SAMPLE_MS = 2_000;
/** A sample older than this means the stream died or hung — restart it. */
const SAMPLE_STALE_MS = 5_000;
const IDLE_STOP_MS = 30_000;
const SMI_RETRY_MS = 60_000;

const GPU_FIELDS = [
    'index', 'uuid', 'name', 'utilization.gpu', 'memory.used', 'memory.total', 'temperature.gpu',
    'temperature.gpu.tlimit', 'power.draw', 'power.limit', 'fan.speed', 'clocks.gr', 'clocks.max.gr',
    'clocks.mem', 'clocks.max.mem', 'pstate', 'driver_version',
] as const;

interface SmiGpu {
    index: number;
    uuid: string;
    name: string;
    loadPct?: number;
    vramUsedMb?: number;
    vramTotalMb?: number;
    tempC?: number;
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
}

interface HardwareSnapshot {
    at: number;
    reachable: boolean;
    error?: string;
    gpu?: LocalGpuStats;
    comfy?: LocalGpuStatus['comfy'];
}

/** Streaming nvidia-smi state — on globalThis so dev HMR can't orphan the children. */
interface Sampler {
    gpuChild: ChildProcess | null;
    appsChild: ChildProcess | null;
    gpus: Map<number, SmiGpu>;
    gpuAt: number;
    /** pid → MiB, per GPU uuid, from the latest complete compute-apps block. */
    apps: { uuid: string; pid: number; mb: number }[];
    appsAt: number;
    appsBatch: { uuid: string; pid: number; mb: number }[];
    appsFlush: ReturnType<typeof setTimeout> | null;
    missingUntil: number;
    idleTimer: ReturnType<typeof setTimeout> | null;
    cudaVersion?: string;
    cudaTried: boolean;
}

const globalForGpu = globalThis as unknown as { __flypicGpuSampler?: Sampler };
const sampler: Sampler = globalForGpu.__flypicGpuSampler ??= {
    gpuChild: null, appsChild: null, gpus: new Map(), gpuAt: 0, apps: [], appsAt: 0,
    appsBatch: [], appsFlush: null, missingUntil: 0, idleTimer: null, cudaTried: false,
};

const hooks = globalThis as unknown as { __flypicGpuSamplerExitHook?: boolean };
if (!hooks.__flypicGpuSamplerExitHook) {
    hooks.__flypicGpuSamplerExitHook = true;
    // The streams would also die on SIGPIPE once our end of the pipe closes; this is just tidier.
    process.once('exit', () => stopSampler());
}

let comfyPid: { pid: number; at: number } | null = null;
let cache: HardwareSnapshot | null = null;
let inflight: Promise<HardwareSnapshot> | null = null;

const num = (v: string | undefined): number | undefined => {
    if (v === undefined) return undefined;
    const n = Number(v.trim());
    return v.trim() === '' || /N\/A|\[/.test(v) || !Number.isFinite(n) ? undefined : n;
};
const str = (v: string | undefined): string | undefined => {
    const t = v?.trim();
    return !t || /N\/A|\[/.test(t) ? undefined : t;
};

function parseGpuLine(line: string): SmiGpu | null {
    const c = line.split(',');
    if (c.length < GPU_FIELDS.length) return null;
    return {
        index: num(c[0]) ?? 0,
        uuid: str(c[1]) ?? '',
        name: str(c[2]) ?? 'GPU',
        loadPct: num(c[3]),
        vramUsedMb: num(c[4]),
        vramTotalMb: num(c[5]),
        tempC: num(c[6]),
        tempMarginC: num(c[7]),
        powerW: num(c[8]),
        powerLimitW: num(c[9]),
        fanPct: num(c[10]),
        clockCoreMhz: num(c[11]),
        clockCoreMaxMhz: num(c[12]),
        clockMemMhz: num(c[13]),
        clockMemMaxMhz: num(c[14]),
        pstate: str(c[15]),
        driver: str(c[16]),
    };
}

/** Spawn `nvidia-smi <args>` and hand each stdout line to `onLine`. */
function stream(args: string[], onLine: (line: string) => void): ChildProcess | null {
    let child: ChildProcess;
    try {
        child = spawn('nvidia-smi', args, { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
    } catch {
        sampler.missingUntil = Date.now() + SMI_RETRY_MS;
        return null;
    }
    let buf = '';
    child.stdout?.setEncoding('utf8');
    child.stdout?.on('data', (chunk: string) => {
        buf += chunk;
        let nl: number;
        while ((nl = buf.indexOf('\n')) !== -1) {
            const line = buf.slice(0, nl).trim();
            buf = buf.slice(nl + 1);
            if (line) onLine(line);
        }
    });
    child.on('error', (err: NodeJS.ErrnoException) => {
        // ENOENT: no NVIDIA driver on this host → ComfyUI numbers only, retry in a minute.
        sampler.missingUntil = Date.now() + (err.code === 'ENOENT' ? SMI_RETRY_MS : 5_000);
    });
    return child;
}

function stopSampler() {
    for (const key of ['gpuChild', 'appsChild'] as const) {
        sampler[key]?.kill();
        sampler[key] = null;
    }
}

/** Make sure both streams are running (restarting stale ones); reset the idle stop timer. */
function ensureSampler() {
    if (sampler.idleTimer) clearTimeout(sampler.idleTimer);
    sampler.idleTimer = setTimeout(stopSampler, IDLE_STOP_MS);
    sampler.idleTimer.unref?.();
    if (Date.now() < sampler.missingUntil) return;

    const now = Date.now();
    const alive = (c: ChildProcess | null) => !!c && c.exitCode === null && !c.killed;
    if (alive(sampler.gpuChild) && sampler.gpuAt && now - sampler.gpuAt > SAMPLE_STALE_MS) {
        sampler.gpuChild!.kill();
        sampler.gpuChild = null;
    }
    if (!alive(sampler.gpuChild)) {
        sampler.gpuChild = stream(
            [`--query-gpu=${GPU_FIELDS.join(',')}`, '--format=csv,noheader,nounits', `-lms`, String(GPU_SAMPLE_MS)],
            (line) => {
                const row = parseGpuLine(line);
                if (!row) return;
                sampler.gpus.set(row.index, row);
                sampler.gpuAt = Date.now();
            },
        );
    }
    if (alive(sampler.appsChild) && sampler.appsAt && now - sampler.appsAt > SAMPLE_STALE_MS * 2) {
        sampler.appsChild!.kill();
        sampler.appsChild = null;
    }
    if (!alive(sampler.appsChild)) {
        sampler.appsChild = stream(
            ['--query-compute-apps=gpu_uuid,pid,used_memory', '--format=csv,noheader,nounits', '-lms', String(APPS_SAMPLE_MS)],
            (line) => {
                // One block of lines per interval, no delimiter: a block ends when the burst goes quiet.
                const [uuid, pid, mem] = line.split(',').map(x => x.trim());
                const p = Number(pid);
                const mb = num(mem);
                if (Number.isInteger(p) && mb !== undefined) sampler.appsBatch.push({ uuid: uuid ?? '', pid: p, mb });
                if (sampler.appsFlush) clearTimeout(sampler.appsFlush);
                sampler.appsFlush = setTimeout(() => {
                    sampler.apps = sampler.appsBatch;
                    sampler.appsBatch = [];
                    sampler.appsAt = Date.now();
                }, 150);
            },
        );
    }
    if (!sampler.cudaTried) {
        sampler.cudaTried = true;
        // One-off: the only place nvidia-smi reports the driver's CUDA version.
        execFile('nvidia-smi', ['--version'], { timeout: 3_000, windowsHide: true }, (err, out) => {
            if (!err) sampler.cudaVersion = String(out).match(/CUDA Version\s*:\s*([\d.]+)/)?.[1];
        });
    }
}

/** Latest GPU rows, or null while nvidia-smi is unavailable / still warming up. */
async function readSmiGpus(): Promise<SmiGpu[] | null> {
    ensureSampler();
    if (!sampler.gpuAt) {
        // First request after (re)start: give the stream a moment for its first sample.
        for (let i = 0; i < 10 && !sampler.gpuAt && Date.now() >= sampler.missingUntil; i++) {
            await new Promise(r => setTimeout(r, 100));
        }
    }
    if (!sampler.gpuAt || Date.now() - sampler.gpuAt > SAMPLE_STALE_MS) return null;
    return [...sampler.gpus.values()];
}

/** pid → VRAM MiB for compute processes on one GPU (latest block). */
function readComputeApps(gpuUuid: string): Map<number, number> | null {
    if (!sampler.appsAt || Date.now() - sampler.appsAt > SAMPLE_STALE_MS * 2) return null;
    const apps = new Map<number, number>();
    for (const a of sampler.apps) {
        if (gpuUuid && a.uuid !== gpuUuid) continue;
        apps.set(a.pid, (apps.get(a.pid) ?? 0) + a.mb);
    }
    return apps;
}

/**
 * The pid that owns ComfyUI's listening socket, found via /proc (Linux, same
 * user, loopback ComfyUI only). Only the GPU processes' fd tables are scanned.
 */
async function findComfyPid(candidates: number[]): Promise<number | null> {
    if (comfyPid && candidates.includes(comfyPid.pid) && Date.now() - comfyPid.at < 60_000) return comfyPid.pid;
    let url: URL;
    try { url = new URL(comfyUrl()); } catch { return null; }
    if (!['127.0.0.1', 'localhost', '[::1]', '::1', '0.0.0.0'].includes(url.hostname)) return null;
    const port = Number(url.port || (url.protocol === 'https:' ? 443 : 80));
    const portHex = port.toString(16).toUpperCase().padStart(4, '0');
    const inodes = new Set<string>();
    for (const table of ['/proc/net/tcp', '/proc/net/tcp6']) {
        const text = await readFile(table, 'utf8').catch(() => '');
        for (const line of text.split('\n').slice(1)) {
            const cols = line.trim().split(/\s+/);
            // cols[1] = local "ADDR:PORT", cols[3] = state (0A = LISTEN), cols[9] = inode
            if (cols[3] === '0A' && cols[1]?.endsWith(`:${portHex}`) && cols[9]) inodes.add(`socket:[${cols[9]}]`);
        }
    }
    if (!inodes.size) return null;
    for (const pid of candidates) {
        const fds = await readdir(`/proc/${pid}/fd`).catch(() => [] as string[]);
        for (const fd of fds) {
            const target = await readlink(`/proc/${pid}/fd/${fd}`).catch(() => '');
            if (inodes.has(target)) {
                comfyPid = { pid, at: Date.now() };
                return pid;
            }
        }
    }
    return null;
}

async function readHardware(): Promise<HardwareSnapshot> {
    const [stats, queue, smi] = await Promise.all([
        comfy.systemStats(2_000).catch((err: unknown) => err as Error),
        comfy.queue().catch(() => null),
        readSmiGpus(),
    ]);
    const cuda = sampler.cudaVersion;
    if (stats instanceof Error) {
        return { at: Date.now(), reachable: false, error: stats.message };
    }
    const system = (stats.system ?? {}) as Record<string, unknown>;
    const device = stats.devices?.[0];
    const deviceName = device ? shortGpuName(device.name) : undefined;

    // Match ComfyUI's device to an nvidia-smi row by name (CUDA and PCI ordering can differ).
    const row = smi?.find(g => deviceName && shortGpuName(g.name) === deviceName) ?? smi?.[0];
    let gpu: LocalGpuStats | undefined;
    if (row && row.vramTotalMb !== undefined && row.vramUsedMb !== undefined) {
        const apps = readComputeApps(row.uuid);
        let vramComfyMb: number | undefined;
        let vramOtherMb: number | undefined;
        if (apps) {
            const pid = await findComfyPid([...apps.keys()]);
            if (pid !== null) {
                vramComfyMb = apps.get(pid) ?? 0;
                vramOtherMb = Math.max(0, row.vramUsedMb - vramComfyMb);
            }
        }
        gpu = {
            name: row.name,
            shortName: shortGpuName(row.name),
            source: 'nvidia-smi',
            loadPct: row.loadPct,
            vramUsedMb: row.vramUsedMb,
            vramTotalMb: row.vramTotalMb,
            vramComfyMb,
            vramOtherMb,
            tempC: row.tempC,
            tempMarginC: row.tempMarginC,
            powerW: row.powerW,
            powerLimitW: row.powerLimitW,
            fanPct: row.fanPct,
            clockCoreMhz: row.clockCoreMhz,
            clockCoreMaxMhz: row.clockCoreMaxMhz,
            clockMemMhz: row.clockMemMhz,
            clockMemMaxMhz: row.clockMemMaxMhz,
            pstate: row.pstate,
            driver: row.driver,
            cuda,
        };
    } else if (device) {
        const mb = (b: number) => Math.round(b / 1024 / 1024);
        gpu = {
            name: device.name.replace(/^cuda:\d+\s*/i, '').replace(/\s*:\s*\w+$/, ''),
            shortName: deviceName ?? 'GPU',
            source: 'comfyui',
            vramUsedMb: mb(device.vram_total - device.vram_free),
            vramTotalMb: mb(device.vram_total),
        };
    }

    return {
        at: Date.now(),
        reachable: true,
        gpu,
        comfy: {
            version: typeof system.comfyui_version === 'string' ? system.comfyui_version : undefined,
            pytorch: typeof system.pytorch_version === 'string' ? system.pytorch_version : undefined,
            queueRunning: queue?.queue_running.length ?? 0,
            queuePending: queue?.queue_pending.length ?? 0,
        },
    };
}

async function hardware(): Promise<HardwareSnapshot> {
    if (cache && Date.now() - cache.at < CACHE_MS) return cache;
    inflight ??= readHardware().then((snap) => {
        cache = snap;
        return snap;
    }).finally(() => {
        inflight = null;
    });
    return inflight;
}

/** The Flypic job on the GPU (or the oldest one waiting), scoped for `userId`. */
function currentJob(userId: string | null): LocalGpuJob | null {
    const jobs = typeof localJobs.active === 'function' ? localJobs.active() : [];
    const job = jobs.find(j => j.status !== 'queued') ?? jobs[0];
    if (!job) return null;
    const mine = !!job.userId && job.userId === userId;
    return {
        id: mine ? job.id : undefined,
        mine,
        status: job.status as LocalGpuJob['status'],
        stage: job.stage,
        step: job.step,
        createdAt: job.createdAt,
        startedAt: job.startedAt,
        samplingStartedAt: job.samplingStartedAt,
        firstStepAt: job.firstStepAt,
        stepAt: job.stepAt,
        frames: job.summary.frames,
        width: job.summary.width,
        height: job.summary.height,
    };
}

export async function getLocalGpuStatus(userId: string | null): Promise<LocalGpuStatus> {
    if (!localModelsEnabled()) return { enabled: false, reachable: false, serverTime: Date.now(), job: null };
    const hw = await hardware();
    return {
        enabled: true,
        reachable: hw.reachable,
        error: hw.reachable ? undefined : 'ComfyUI is not reachable',
        serverTime: Date.now(),
        gpu: hw.gpu,
        comfy: hw.comfy,
        job: hw.reachable ? currentJob(userId) : null,
    };
}

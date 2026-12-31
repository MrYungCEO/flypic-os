/**
 * FlyPic Desktop workers (the `local` provider): register, heartbeat,
 * deregister, and "which local models can this user run right now".
 * Framework-free and DB-injectable so it is unit-tested without Prisma.
 * Protocol: docs/LOCAL_PROVIDER.md.
 */

import { prisma as defaultPrisma } from '@/lib/db';
import {
    LOCAL_MODEL_CATALOG,
    LOCAL_MODEL_ID_RE,
    HEARTBEAT_INTERVAL_MS,
    WORKER_ONLINE_WINDOW_MS,
    catalogLocalModel,
    isLocalProvider,
    localModelFields,
    type LocalModelDef,
    type LocalModelFields,
    type LocalModelType,
} from './catalog';
import { localEntitlement, localProRequired } from './entitlement';

export interface LocalDeps {
    prisma: any;
    now: () => number;
}

export function localDeps(partial?: Partial<LocalDeps>): LocalDeps {
    return { prisma: defaultPrisma, now: () => Date.now(), ...(partial ?? {}) };
}

export type ApiResult<T = Record<string, unknown>> = { status: number; body: T | { error: string; code?: string } };

/** What a worker advertises per model. */
export interface AdvertisedModel {
    modelId: string;
    name: string;
    type: LocalModelType;
    description?: string;
    inputSchema?: Record<string, unknown>;
}

export interface WorkerRow {
    id: string;
    userId: string;
    machineId: string;
    name: string | null;
    platform: string | null;
    appVersion: string | null;
    models: unknown;
    status: string;
    comfyuiUp: boolean;
    gpu: unknown;
    lastSeenAt: Date | string;
}

export const WORKER_STATUSES = ['online', 'unavailable', 'offline'] as const;
export type WorkerStatus = (typeof WORKER_STATUSES)[number];

const MAX_MODELS = 50;
const str = (v: unknown, max: number): string | null =>
    typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null;

export function isWorkerOnline(w: Pick<WorkerRow, 'status' | 'lastSeenAt'>, nowMs: number): boolean {
    return w.status === 'online' && nowMs - new Date(w.lastSeenAt).getTime() <= WORKER_ONLINE_WINDOW_MS;
}

export function advertisedModels(w: Pick<WorkerRow, 'models'>): AdvertisedModel[] {
    return Array.isArray(w.models) ? (w.models as AdvertisedModel[]) : [];
}

export function workerAdvertises(w: Pick<WorkerRow, 'models'>, modelId: string): boolean {
    return advertisedModels(w).some((m) => m.modelId === modelId);
}

/** Small JSON only — no huge schemas echoed into every /api/models response. */
function boundedSchema(v: unknown): Record<string, unknown> | undefined {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
    try {
        return JSON.stringify(v).length <= 8_000 ? (v as Record<string, unknown>) : undefined;
    } catch {
        return undefined;
    }
}

/**
 * Validate the advertised list. A model id that is already a cloud model
 * (an AiModel row on another provider) is rejected so a worker can never
 * hijack routing of a cloud model.
 */
async function sanitizeModels(raw: unknown, deps: LocalDeps): Promise<{ accepted: AdvertisedModel[]; rejected: Array<{ modelId: string; reason: string }> }> {
    const accepted: AdvertisedModel[] = [];
    const rejected: Array<{ modelId: string; reason: string }> = [];
    const list = Array.isArray(raw) ? raw.slice(0, MAX_MODELS) : [];
    const seen = new Set<string>();
    for (const item of list) {
        const m = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
        const modelId = str(m.modelId, 80) ?? '';
        if (!modelId || !LOCAL_MODEL_ID_RE.test(modelId)) {
            rejected.push({ modelId, reason: 'invalid modelId' });
            continue;
        }
        if (seen.has(modelId)) continue;
        const known = catalogLocalModel(modelId);
        const type = (m.type === 'image' || m.type === 'video' ? m.type : known?.type) as LocalModelType | undefined;
        if (!type) {
            rejected.push({ modelId, reason: 'type must be image or video' });
            continue;
        }
        seen.add(modelId);
        accepted.push({
            modelId,
            name: str(m.name, 120) ?? known?.name ?? modelId,
            type,
            ...(str(m.description, 500) ? { description: str(m.description, 500)! } : {}),
            ...(boundedSchema(m.inputSchema) ? { inputSchema: boundedSchema(m.inputSchema) } : {}),
        });
    }
    const unknownIds = accepted.filter((m) => !catalogLocalModel(m.modelId)).map((m) => m.modelId);
    if (unknownIds.length && deps.prisma.aiModel) {
        const clashes: Array<{ modelId: string; provider: string | null }> = await deps.prisma.aiModel.findMany({
            where: { modelId: { in: unknownIds } },
            select: { modelId: true, provider: true },
        });
        const cloud = new Set(clashes.filter((c) => !isLocalProvider(c.provider)).map((c) => c.modelId));
        for (const id of cloud) rejected.push({ modelId: id, reason: 'model id belongs to a cloud model' });
        return { accepted: accepted.filter((m) => !cloud.has(m.modelId)), rejected };
    }
    return { accepted, rejected };
}

function statusFrom(body: Record<string, unknown>, comfyuiUp: boolean): WorkerStatus {
    const s = body.status;
    if (s === 'offline' || s === 'unavailable') return s;
    // A worker without ComfyUI can't run anything — never route to it.
    return comfyuiUp ? 'online' : 'unavailable';
}

function workerView(w: WorkerRow, nowMs: number) {
    return {
        workerId: w.id,
        name: w.name,
        platform: w.platform,
        appVersion: w.appVersion,
        status: w.status,
        online: isWorkerOnline(w, nowMs),
        comfyuiUp: w.comfyuiUp,
        gpu: w.gpu ?? null,
        lastSeenAt: new Date(w.lastSeenAt).toISOString(),
        models: advertisedModels(w).map((m) => ({ modelId: m.modelId, name: m.name, type: m.type })),
    };
}

/** POST /api/providers/local/register */
export async function registerWorker(userId: string | null | undefined, rawBody: unknown, depsIn?: Partial<LocalDeps>): Promise<ApiResult> {
    if (!userId) return { status: 401, body: { error: 'Unauthorized' } };
    const deps = localDeps(depsIn);
    const ent = await localEntitlement(userId, deps.prisma);
    if (!ent.entitled) return localProRequired(ent.plan);
    const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as Record<string, unknown>;
    const machineId = str(body.machineId, 128);
    if (!machineId) return { status: 400, body: { error: 'machineId is required (a stable id for this desktop install).', code: 'invalid_request' } };
    const { accepted, rejected } = await sanitizeModels(body.models, deps);
    const comfyuiUp = body.comfyuiUp === true;
    const now = new Date(deps.now());
    const data = {
        name: str(body.name, 120),
        platform: str(body.platform, 40),
        appVersion: str(body.appVersion, 40),
        models: accepted as any,
        status: statusFrom(body, comfyuiUp),
        comfyuiUp,
        gpu: boundedSchema(body.gpu) ?? null,
        lastSeenAt: now,
    };
    const existing = await deps.prisma.localWorker.findFirst({ where: { userId, machineId }, select: { id: true } });
    let id: string;
    if (existing) {
        await deps.prisma.localWorker.update({ where: { id: existing.id }, data });
        id = existing.id;
    } else {
        const created = await deps.prisma.localWorker.create({ data: { userId, machineId, ...data }, select: { id: true } });
        id = created.id;
    }
    return {
        status: 200,
        body: {
            workerId: id,
            status: data.status,
            acceptedModels: accepted.map((m) => m.modelId),
            rejectedModels: rejected,
            heartbeatIntervalMs: HEARTBEAT_INTERVAL_MS,
            onlineWindowMs: WORKER_ONLINE_WINDOW_MS,
        },
    };
}

/** Load a worker owned by this user (404 for anyone else's — never confirm it exists). */
export async function ownedWorker(userId: string, workerId: unknown, deps: LocalDeps): Promise<WorkerRow | null> {
    if (typeof workerId !== 'string' || !workerId) return null;
    const w = await deps.prisma.localWorker.findUnique({ where: { id: workerId } });
    return w && w.userId === userId ? (w as WorkerRow) : null;
}

const unknownWorker = { status: 404, body: { error: 'Unknown worker — register again.', code: 'worker_unknown' } };

/** POST /api/providers/local/heartbeat ({ status: 'offline' } deregisters). */
export async function heartbeatWorker(userId: string | null | undefined, rawBody: unknown, depsIn?: Partial<LocalDeps>): Promise<ApiResult> {
    if (!userId) return { status: 401, body: { error: 'Unauthorized' } };
    const deps = localDeps(depsIn);
    const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as Record<string, unknown>;
    const w = await ownedWorker(userId, body.workerId, deps);
    if (!w) return unknownWorker;
    const ent = await localEntitlement(userId, deps.prisma);
    if (!ent.entitled) {
        // Downgraded: take the machine offline so nothing is routed to it.
        await deps.prisma.localWorker.updateMany({ where: { id: w.id, userId }, data: { status: 'offline', lastSeenAt: new Date(deps.now()) } });
        return localProRequired(ent.plan);
    }
    const comfyuiUp = typeof body.comfyuiUp === 'boolean' ? body.comfyuiUp : w.comfyuiUp;
    const data: Record<string, unknown> = {
        status: statusFrom(body, comfyuiUp),
        comfyuiUp,
        lastSeenAt: new Date(deps.now()),
    };
    if (body.gpu !== undefined) data.gpu = boundedSchema(body.gpu) ?? null;
    let rejected: Array<{ modelId: string; reason: string }> = [];
    if (Array.isArray(body.models)) {
        const r = await sanitizeModels(body.models, deps);
        data.models = r.accepted;
        rejected = r.rejected;
    }
    await deps.prisma.localWorker.update({ where: { id: w.id }, data });
    return {
        status: 200,
        body: { ok: true, workerId: w.id, status: data.status, heartbeatIntervalMs: HEARTBEAT_INTERVAL_MS, ...(rejected.length ? { rejectedModels: rejected } : {}) },
    };
}

/** Touch lastSeenAt (a long-poll counts as a heartbeat). */
export async function touchWorker(w: WorkerRow, deps: LocalDeps): Promise<void> {
    await deps.prisma.localWorker.updateMany({ where: { id: w.id, userId: w.userId }, data: { lastSeenAt: new Date(deps.now()) } });
}

export async function workersForUser(userId: string, deps: LocalDeps): Promise<WorkerRow[]> {
    return deps.prisma.localWorker.findMany({
        where: { userId, status: { not: 'offline' } },
        orderBy: { lastSeenAt: 'desc' },
        take: 20,
    });
}

/** GET /api/providers/local/status — the user's machines (for studio + desktop). */
export async function localStatusForUser(userId: string | null | undefined, depsIn?: Partial<LocalDeps>): Promise<ApiResult> {
    if (!userId) return { status: 401, body: { error: 'Unauthorized' } };
    const deps = localDeps(depsIn);
    const now = deps.now();
    const ent = await localEntitlement(userId, deps.prisma);
    if (!ent.entitled) {
        // 200 so the studio and the desktop app can show "Upgrade to Pro" instead of an error.
        const locked = localProRequired(ent.plan).body;
        return {
            status: 200,
            body: { online: false, workersOnline: 0, models: [], workers: [], entitled: false, ...locked },
        };
    }
    const workers = (await workersForUser(userId, deps)).map((w) => workerView(w, now));
    const online = workers.filter((w) => w.online);
    return {
        status: 200,
        body: {
            entitled: true,
            plan: ent.plan,
            online: online.length > 0,
            workersOnline: online.length,
            models: [...new Set(online.flatMap((w) => w.models.map((m) => m.modelId)))],
            workers,
        },
    };
}

export interface LocalListedModel extends LocalModelFields {
    id: string;
    modelId: string;
    name: string;
    description: string | null;
    type: LocalModelType;
    isDefault: false;
    inputSchema: Record<string, unknown> | null;
    /** Where inputSchema came from: an online worker's advertisement, or the built-in catalog. */
    schemaSource: 'worker' | 'catalog' | null;
}

/**
 * Local models for one user: the built-in catalog (always listed, ready only
 * with an online worker advertising them) plus whatever their online workers
 * advertise. Signed out → catalog only, not ready.
 */
export async function localModelsForUser(
    userId: string | null | undefined,
    type?: string | null,
    depsIn?: Partial<LocalDeps>
): Promise<LocalListedModel[]> {
    const deps = localDeps(depsIn);
    const now = deps.now();
    const workers = userId ? (await workersForUser(userId, deps)).filter((w) => isWorkerOnline(w, now)) : [];
    const defs = new Map<string, LocalModelDef | AdvertisedModel>();
    for (const m of LOCAL_MODEL_CATALOG) defs.set(m.modelId, m);
    for (const w of workers) for (const m of advertisedModels(w)) if (!defs.has(m.modelId)) defs.set(m.modelId, m);
    const out: LocalListedModel[] = [];
    for (const def of defs.values()) {
        if (type && def.type !== type) continue;
        const advertising = workers.filter((w) => workerAdvertises(w, def.modelId));
        // The online worker's own advertised schema describes the workflow it will
        // really run, so it wins over the built-in catalog copy.
        const live = advertising
            .map((w) => advertisedModels(w).find((m) => m.modelId === def.modelId))
            .find((m) => m?.inputSchema);
        out.push({
            id: `local:${def.modelId}`,
            modelId: def.modelId,
            name: def.name,
            description: live?.description ?? def.description ?? null,
            type: def.type,
            isDefault: false,
            inputSchema: live?.inputSchema ?? def.inputSchema ?? null,
            schemaSource: live?.inputSchema ? 'worker' : def.inputSchema ? 'catalog' : null,
            ...localModelFields(def.name, advertising.length),
        });
    }
    return out;
}

/**
 * Is `modelId` a local model for this user? Built-in catalog ids always are;
 * other ids only when one of the user's (non-deregistered) workers advertises it.
 */
export async function findLocalModel(
    userId: string,
    modelId: string | null | undefined,
    depsIn?: Partial<LocalDeps>
): Promise<{ def: LocalModelDef | AdvertisedModel; onlineWorkers: WorkerRow[] } | null> {
    if (!modelId || !LOCAL_MODEL_ID_RE.test(modelId)) return null;
    const deps = localDeps(depsIn);
    const now = deps.now();
    const known = catalogLocalModel(modelId);
    let workers: WorkerRow[] = [];
    try {
        workers = await workersForUser(userId, deps);
    } catch (err) {
        // Cloud generation must never break because of the local-provider table.
        console.warn('[local-provider] worker lookup failed:', (err as Error)?.message);
        if (!known) return null;
    }
    const advertising = workers.filter((w) => workerAdvertises(w, modelId));
    const def = known ?? advertisedModels(advertising[0] ?? { models: [] }).find((m) => m.modelId === modelId) ?? null;
    if (!def) return null;
    return { def, onlineWorkers: advertising.filter((w) => isWorkerOnline(w, now)) };
}

/** Merge local models into a picker list (DB rows with the same modelId are replaced). */
export async function withLocalModels<T extends { modelId: string }>(
    rows: readonly T[],
    type: string | null | undefined,
    opts: { userId?: string | null; deps?: Partial<LocalDeps> } = {}
): Promise<Array<T | LocalListedModel>> {
    let local: LocalListedModel[] = [];
    try {
        local = await localModelsForUser(opts.userId, type, opts.deps);
    } catch (err) {
        // The model list must never fail because of the local-provider table.
        console.warn('[local-provider] listing local models failed:', (err as Error)?.message);
        return [...rows];
    }
    const ids = new Set(local.map((m) => m.modelId));
    return [...rows.filter((r) => !ids.has(r.modelId)), ...local];
}

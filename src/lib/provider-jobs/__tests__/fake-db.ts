/**
 * In-memory stand-in for the Prisma client used by provider jobs. Imported
 * FIRST by each test so `@/lib/db` picks it up from globalThis. Every call
 * yields to the event loop, so concurrent drains genuinely interleave; each
 * single updateMany is atomic (like one SQL UPDATE … WHERE).
 */

export const clock = { now: Date.UTC(2026, 9, 3, 12, 44, 10) };

type Row = Record<string, any>;
const tables: Record<string, Row[]> = { job: [], generation: [], user: [], adminAuditLog: [], localWorker: [], aiModel: [] };
let seq = 0;

const yieldNow = () => new Promise<void>((r) => setImmediate(r));
const clone = <T>(v: T): T => (v === undefined ? v : structuredClone(v));

function eq(a: any, b: any): boolean {
    if (a instanceof Date || b instanceof Date) {
        if (a == null || b == null) return a == b;
        return new Date(a).getTime() === new Date(b).getTime();
    }
    return a === b || (a == null && b == null);
}
const cmp = (a: any) => (a instanceof Date ? a.getTime() : typeof a === 'string' && !isNaN(Date.parse(a)) && /T/.test(a) ? Date.parse(a) : a);

function matchField(value: any, cond: any): boolean {
    if (cond === null || typeof cond !== 'object' || cond instanceof Date) return eq(value, cond);
    if ('path' in cond) {
        let v = value;
        for (const k of cond.path) v = v?.[k];
        return eq(v, cond.equals);
    }
    for (const [op, arg] of Object.entries(cond)) {
        if (op === 'in' && !(arg as any[]).some((x) => eq(value, x))) return false;
        if (op === 'equals' && !eq(value, arg)) return false;
        if (op === 'lt' && !(value != null && cmp(value) < cmp(arg))) return false;
        if (op === 'lte' && !(value != null && cmp(value) <= cmp(arg))) return false;
        if (op === 'gt' && !(value != null && cmp(value) > cmp(arg))) return false;
        if (op === 'gte' && !(value != null && cmp(value) >= cmp(arg))) return false;
        if (op === 'not' && eq(value, arg)) return false;
    }
    return true;
}

export function matches(row: Row, where: Row = {}): boolean {
    for (const [k, cond] of Object.entries(where)) {
        if (k === 'OR') { if (!(cond as Row[]).some((w) => matches(row, w))) return false; continue; }
        if (k === 'AND') { if (!(cond as Row[]).every((w) => matches(row, w))) return false; continue; }
        if (!matchField(row[k], cond)) return false;
    }
    return true;
}

function sortRows(rows: Row[], orderBy: any) {
    const list = Array.isArray(orderBy) ? orderBy : orderBy ? [orderBy] : [];
    return rows.sort((a, b) => {
        for (const o of list) {
            const [k, dir] = Object.entries(o)[0] as [string, string];
            const d = cmp(a[k]) < cmp(b[k]) ? -1 : cmp(a[k]) > cmp(b[k]) ? 1 : 0;
            if (d) return dir === 'desc' ? -d : d;
        }
        return 0;
    });
}

function pick(row: Row | undefined, select?: Row) {
    if (!row) return null;
    if (!select) return clone(row);
    const out: Row = {};
    for (const [k, v] of Object.entries(select)) if (v) out[k] = clone(row[k]);
    return out;
}

const DEFAULTS: Record<string, () => Row> = {
    job: () => ({ status: 'queued', priority: 0, attempts: 0, creditsCharged: 0, startedAt: null, finishedAt: null, error: null, errorCode: null, resultUrl: null }),
    generation: () => ({ isPublic: true, type: 'image', likeCount: 0 }),
    user: () => ({}),
    adminAuditLog: () => ({}),
    localWorker: () => ({ status: 'online', comfyuiUp: false, models: [], gpu: null, name: null, platform: null, appVersion: null }),
    aiModel: () => ({ isActive: true, isDefault: false, description: null, creditCost: 0, inputSchema: null }),
};

function delegate(name: string) {
    const t = () => tables[name];
    return {
        async create({ data, select }: any) {
            await yieldNow();
            const now = new Date(clock.now);
            const row = { id: `${name}_${++seq}`, ...DEFAULTS[name](), createdAt: now, updatedAt: now, ...clone(data) };
            t().push(row);
            return pick(row, select);
        },
        async findUnique({ where, select }: any) {
            await yieldNow();
            return pick(t().find((r) => matches(r, where)), select);
        },
        async findFirst({ where, orderBy, select }: any) {
            await yieldNow();
            return pick(sortRows(t().filter((r) => matches(r, where)), orderBy)[0], select);
        },
        async findMany({ where, orderBy, take, select }: any = {}) {
            await yieldNow();
            const rows = sortRows(t().filter((r) => matches(r, where)), orderBy);
            return rows.slice(0, take ?? rows.length).map((r) => pick(r, select));
        },
        async count({ where }: any = {}) {
            await yieldNow();
            return t().filter((r) => matches(r, where)).length;
        },
        async updateMany({ where, data }: any) {
            await yieldNow();
            // Atomic: match + write with no await in between.
            const hit = t().filter((r) => matches(r, where));
            for (const r of hit) Object.assign(r, clone(data), { updatedAt: new Date(clock.now) });
            return { count: hit.length };
        },
        async update({ where, data }: any) {
            await yieldNow();
            const r = t().find((x) => matches(x, where));
            if (!r) throw new Error(`${name}.update: not found`);
            Object.assign(r, clone(data), { updatedAt: new Date(clock.now) });
            return clone(r);
        },
    };
}

export const fakePrisma: any = {
    job: delegate('job'),
    generation: delegate('generation'),
    user: delegate('user'),
    adminAuditLog: delegate('adminAuditLog'),
    localWorker: delegate('localWorker'),
    aiModel: delegate('aiModel'),
    async $transaction(arg: any) {
        if (Array.isArray(arg)) return Promise.all(arg);
        return arg(fakePrisma);
    },
};

export function resetDb() {
    for (const k of Object.keys(tables)) tables[k].length = 0;
    clock.now = Date.UTC(2026, 9, 3, 12, 44, 10);
}
export const rows = (name: string) => tables[name];

/** Seed a User row (plan resolution reads subscriptionStatus + role). */
export function seedUser(id: string, subscriptionStatus: string | null = 'pro', role = 'user') {
    tables.user.push({ id, subscriptionStatus, role });
}

(globalThis as any).prisma = fakePrisma;
process.env.DATABASE_URL ||= 'stub';

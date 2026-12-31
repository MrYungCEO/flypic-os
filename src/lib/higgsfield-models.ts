/**
 * Server-side bridge between the Higgsfield catalog and the AiModel table.
 *
 * The pickers and the billing/estimate code read AiModel rows. The catalog
 * models are enabled by default, so they are listed even before
 * `prisma/seed-higgsfield.ts` has run, and a row is created on first use.
 * An admin can still switch a model off by setting its row `isActive: false`.
 *
 * With a `userId` whose account has a Higgsfield key, the list also includes
 * models discovered through that key (`listHiggsfieldModels`).
 */
import { prisma } from '@/lib/db';
import { HIGGSFIELD_STATIC_MODELS, HIGGSFIELD_PATH_ID_PREFIX, getHiggsfieldModel, higgsfieldAiModelData, type HiggsfieldModel } from './higgsfield-catalog';

/**
 * The AiModel row for a catalog model, created from the catalog if missing.
 * Pass `userId` so a discovered model not yet listed on this instance is
 * looked up with the user's key first (correct type / image input on the row).
 */
export async function ensureHiggsfieldModelRow(modelId: string, opts: { userId?: string | null } = {}) {
    if (opts.userId && modelId.startsWith(HIGGSFIELD_PATH_ID_PREFIX)) {
        try {
            const { resolveHiggsfieldKey, ensureHiggsfieldModelKnown } = await import('./higgsfield');
            await ensureHiggsfieldModelKnown(modelId, (await resolveHiggsfieldKey(opts.userId)).key);
        } catch {
            // Fall back to the path-derived entry.
        }
    }
    const model = getHiggsfieldModel(modelId);
    if (!model) return null;
    const { modelId: _id, ...data } = higgsfieldAiModelData(model);
    return prisma.aiModel.upsert({
        where: { modelId },
        update: {},
        create: { modelId, ...data },
    });
}

interface PickerRow {
    modelId: string;
}

/** Static catalog + models the user's own Higgsfield key can list. */
async function catalogFor(userId: string | null | undefined): Promise<HiggsfieldModel[]> {
    if (!userId) return [...HIGGSFIELD_STATIC_MODELS];
    try {
        // Lazy import: keeps the key resolver (and its DB/crypto deps) off the
        // no-user path.
        const { resolveHiggsfieldKey, listHiggsfieldModels } = await import('./higgsfield');
        const { key } = await resolveHiggsfieldKey(userId);
        return key ? await listHiggsfieldModels(key) : [...HIGGSFIELD_STATIC_MODELS];
    } catch {
        return [...HIGGSFIELD_STATIC_MODELS];
    }
}

/**
 * Picker list = DB rows + catalog models that have no row yet, minus stale
 * Higgsfield rows whose endpoint is no longer in the catalog (e.g. DoP).
 */
export async function withHiggsfieldCatalog<T extends PickerRow>(
    rows: T[],
    type: string | null,
    opts: { userId?: string | null } = {}
): Promise<Array<T | (ReturnType<typeof higgsfieldAiModelData> & { id: string })>> {
    const live = rows.filter((r) => !r.modelId.startsWith('higgsfield/') || !!getHiggsfieldModel(r.modelId));
    const catalog = await catalogFor(opts.userId);

    // Rows that exist but are inactive were switched off on purpose.
    const existing = await prisma.aiModel.findMany({
        where: { modelId: { in: catalog.map((m) => m.id) } },
        select: { modelId: true },
    });
    const known = new Set([...existing.map((r) => r.modelId), ...live.map((r) => r.modelId)]);

    const virtual = catalog
        .filter((m) => !known.has(m.id) && (!type || m.type === type))
        .map((m) => ({ id: `catalog:${m.id}`, ...higgsfieldAiModelData(m) }));

    return [...live, ...virtual];
}

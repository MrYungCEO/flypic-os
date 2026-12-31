import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth/request-auth"; // Clerk session or FlyPic OAuth bearer (scoped)
import { withHiggsfieldCatalog } from "@/lib/higgsfield-models";
import { MODEL_MAX_IMAGE_SIZE, getModelSupportedQualities } from "@/lib/ai-generation";
import { referenceCapabilityFields } from "@/lib/model-capabilities";
import { withLocalModels } from "@/lib/local-provider/workers";
import { withVideoLengthSchema } from "@/lib/video-length";
import { listAvailableLocalModels } from "@/lib/local-models/registry";
import { isDesktopBuild } from "@/lib/desktop/mode";

export async function GET(req: Request) {
    try {
        const { searchParams } = new URL(req.url);
        const type = searchParams.get('type');

        const where: Prisma.AiModelWhereInput = {
            isActive: true,
        };

        if (type) {
            where.type = type;
        }

        const dbModelsQuery = () => prisma.aiModel.findMany({
            where,
            orderBy: [
                { isDefault: 'desc' },
                { name: 'asc' }
            ],
            select: {
                id: true,
                modelId: true,
                name: true,
                description: true,
                type: true,
                provider: true,
                isDefault: true,
                creditCost: true,
                inputSchema: true,
            }
        });
        // Desktop app: the cloud database may be absent or unreachable (offline) — local models still list.
        const desktop = isDesktopBuild();
        const hasDb = Boolean(process.env.DATABASE_URL);
        const models = !desktop || hasDb
            ? await (async () => {
                const dbModels = desktop ? await dbModelsQuery().catch(() => []) : await dbModelsQuery();
                // Higgsfield catalog models are listed even before they are seeded.
                const { userId } = await auth().catch(() => ({ userId: null }));
                const cloudModels = desktop
                    ? await withHiggsfieldCatalog(dbModels, type, { userId }).catch(() => dbModels)
                    : await withHiggsfieldCatalog(dbModels, type, { userId });
                // `local` models (FlyPic Desktop): provider 'local', badge, and ready only
                // while one of this user's desktop workers is online advertising them.
                return desktop
                    ? await withLocalModels(cloudModels, type, { userId }).catch(() => cloudModels)
                    : await withLocalModels(cloudModels, type, { userId });
            })()
            : [];

        // Enrich models with quality/resolution and reference-image capabilities
        // (acceptsReference / imageToImage / maxReferences / referenceRequired):
        // a text-only model like higgsfield/soul reports acceptsReference:false.
        // Video rows carry the REAL length contract (video-length.ts) — the same
        // one /api/video enforces — instead of a possibly stale stored enum.
        const enrichedModels = models.map(withVideoLengthSchema).map(m => ({
            ...m,
            maxImageSize: MODEL_MAX_IMAGE_SIZE[m.modelId] || '1K',
            supportedQualities: getModelSupportedQualities(m.modelId),
            ...referenceCapabilityFields(m.modelId, (m as { provider?: string | null }).provider),
        }));

        // Local ComfyUI models appear only when this server can run them.
        const localModels = await listAvailableLocalModels(type).catch(() => []);

        return NextResponse.json({ models: [...enrichedModels, ...localModels] });
    } catch (error: unknown) {
        console.error("Models fetch error:", error);
        return NextResponse.json({
            error: (error instanceof Error && error.message) || "Failed to fetch models"
        }, { status: 500 });
    }
}

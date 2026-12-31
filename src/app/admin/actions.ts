'use server'

import { prisma } from "@/lib/db"
import { revalidatePath } from "next/cache"
import { currentUser } from "@clerk/nextjs/server"
import { logAdminAction } from "@/lib/audit"
import { isBootstrapAdminEmail } from "@/lib/auth/admin-email"

async function checkAdmin() {
    const user = await currentUser();
    if (!user) throw new Error("Unauthorized");

    const email = user.emailAddresses[0]?.emailAddress;
    if (!email) throw new Error("No email found");

    // Auto-grant admin only to configured bootstrap admin emails, otherwise require existing admin user
    const isBootstrapAdmin = isBootstrapAdminEmail(email);
    let dbUser = await prisma.user.findUnique({
        where: { email }
    });

    if (!dbUser) {
        // Only auto-create admin for configured bootstrap admin emails, otherwise reject
        if (isBootstrapAdmin) {
            dbUser = await prisma.user.create({
                data: {
                    id: user.id,
                    email: email,
                    role: 'admin',
                    credits: 999999
                }
            });
        } else {
            throw new Error("Unauthorized: User not found");
        }
    } else if (dbUser.role !== 'admin') {
        // Emergency admin grant for configured bootstrap admin emails
        if (isBootstrapAdmin) {
            dbUser = await prisma.user.update({
                where: { email },
                data: {
                    role: 'admin',
                    credits: 999999999
                }
            });
        } else {
            throw new Error("Unauthorized: Admin access only");
        }
    } else if (dbUser.id !== user.id) {
        // Update the user ID to match Clerk ID
        dbUser = await prisma.user.update({
            where: { email },
            data: { id: user.id }
        });
    }

    // Ensure bootstrap admin always has credits
    if (isBootstrapAdmin && dbUser.credits < 999999) {
        dbUser = await prisma.user.update({
            where: { email },
            data: { credits: 999999999 }
        });
    }

    return dbUser;
}

export async function isUserAdmin() {
    try {
        const user = await checkAdmin();
        return user.role === 'admin';
    } catch (e) {
        return false;
    }
}

export async function saveConfig(key: string, value: string) {
    const admin = await checkAdmin()
    const old = await prisma.config.findUnique({ where: { key } })

    await prisma.config.upsert({
        where: { key },
        update: { value },
        create: { key, value },
    })

    await logAdminAction({ adminId: admin.id, adminEmail: admin.email, action: 'config.update', entityType: 'config', entityId: key, oldValue: old?.value, newValue: value })
    revalidatePath('/admin')
}

export async function getConfigs() {
    await checkAdmin()
    return await prisma.config.findMany()
}

export async function getUsers() {
    await checkAdmin()
    return await prisma.user.findMany({
        orderBy: { createdAt: 'desc' },
        select: {
            id: true,
            email: true,
            displayName: true,
            avatarUrl: true,
            credits: true,
            subscriptionStatus: true,
            role: true,
            createdAt: true,
            updatedAt: true,
            lastActiveDate: true,
            currentStreak: true,
            totalDaysActive: true,
            paymentProvider: true,
            defaultPrivate: true,
            _count: {
                select: {
                    generations: true,
                    likes: true,
                    projects: true,
                }
            }
        }
    })
}

export async function updateUserCredits(userId: string, credits: number) {
    const admin = await checkAdmin()
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { credits: true, email: true } })

    await prisma.user.update({
        where: { id: userId },
        data: { credits }
    })

    await logAdminAction({ adminId: admin.id, adminEmail: admin.email, action: 'user.credits.update', entityType: 'user', entityId: userId, oldValue: { credits: user?.credits }, newValue: { credits }, metadata: { userEmail: user?.email } })
    revalidatePath('/admin')
}

export async function updateUserRole(userId: string, role: string) {
    const admin = await checkAdmin()
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true, email: true } })

    await prisma.user.update({
        where: { id: userId },
        data: { role }
    })

    await logAdminAction({ adminId: admin.id, adminEmail: admin.email, action: 'user.role.update', entityType: 'user', entityId: userId, oldValue: { role: user?.role }, newValue: { role }, metadata: { userEmail: user?.email } })
    revalidatePath('/admin')
}

export async function updateUserPlan(userId: string, subscriptionStatus: string) {
    const admin = await checkAdmin()
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { subscriptionStatus: true, email: true } })

    await prisma.user.update({
        where: { id: userId },
        data: { subscriptionStatus }
    })

    await logAdminAction({ adminId: admin.id, adminEmail: admin.email, action: 'user.plan.update', entityType: 'user', entityId: userId, oldValue: { plan: user?.subscriptionStatus }, newValue: { plan: subscriptionStatus }, metadata: { userEmail: user?.email } })
    revalidatePath('/admin')
}

// ==================== AI Model Management ====================

export async function getAIModels() {
    await checkAdmin()
    return await prisma.aiModel.findMany({
        orderBy: [
            { type: 'asc' },
            { isDefault: 'desc' },
            { name: 'asc' }
        ]
    })
}

export async function addAIModel(data: {
    modelId: string
    name: string
    description?: string
    type: 'image' | 'text' | 'video'
    provider?: 'openrouter' | 'replicate' | 'atlas-cloud'
    contextLength?: number
    pricing?: any
    inputSchema?: any
    replicateVersion?: string
    iconUrl?: string
    creditCost?: number
}) {
    await checkAdmin()

    // Check if model already exists
    const existing = await prisma.aiModel.findUnique({
        where: { modelId: data.modelId }
    })

    if (existing) {
        throw new Error('Model already exists')
    }

    // Check if this is the first model of its type - make it default
    const existingModelsOfType = await prisma.aiModel.count({
        where: { type: data.type }
    })

    const model = await prisma.aiModel.create({
        data: {
            modelId: data.modelId,
            name: data.name,
            description: data.description,
            type: data.type,
            provider: data.provider || 'openrouter',
            contextLength: data.contextLength,
            pricing: data.pricing,
            inputSchema: data.inputSchema,
            replicateVersion: data.replicateVersion,
            creditCost: data.creditCost,
            isDefault: existingModelsOfType === 0, // First model becomes default
            isActive: true,
            iconUrl: data.iconUrl,
        }
    })

    revalidatePath('/admin')
    return model
}

export async function updateAIModel(id: string, data: {
    name?: string
    description?: string
    isActive?: boolean
    iconUrl?: string
}) {
    await checkAdmin()

    const model = await prisma.aiModel.update({
        where: { id },
        data
    })

    revalidatePath('/admin')
    return model
}

export async function deleteAIModel(id: string) {
    const admin = await checkAdmin()

    // Check if this is the default model
    const model = await prisma.aiModel.findUnique({ where: { id } })
    if (model?.isDefault) {
        throw new Error('Cannot delete default model. Set another model as default first.')
    }

    await prisma.aiModel.delete({ where: { id } })
    await logAdminAction({ adminId: admin.id, adminEmail: admin.email, action: 'model.delete', entityType: 'model', entityId: id, oldValue: { modelId: model?.modelId, name: model?.name } })
    revalidatePath('/admin')
}

export async function setDefaultModel(id: string) {
    const admin = await checkAdmin()

    const model = await prisma.aiModel.findUnique({ where: { id } })
    if (!model) throw new Error('Model not found')

    // Remove default from all models of same type
    await prisma.aiModel.updateMany({
        where: { type: model.type },
        data: { isDefault: false }
    })

    // Set this model as default
    await prisma.aiModel.update({
        where: { id },
        data: { isDefault: true }
    })

    revalidatePath('/admin')
}

export async function fetchAvailableModels() {
    await checkAdmin()

    // Get API key from config or env
    let apiKey = process.env.OPENROUTER_API_KEY
    if (!apiKey) {
        const config = await prisma.config.findUnique({
            where: { key: 'OPENROUTER_API_KEY' }
        })
        apiKey = config?.value
    }

    if (!apiKey) {
        throw new Error('OpenRouter API key not configured')
    }

    const response = await fetch('https://openrouter.ai/api/v1/models', {
        headers: {
            'Authorization': `Bearer ${apiKey}`,
        },
    })

    if (!response.ok) {
        throw new Error(`Failed to fetch models: ${response.status}`)
    }

    const data = await response.json()

    // Transform and return models with relevant info
    return data.data.map((model: any) => ({
        id: model.id,
        name: model.name,
        description: model.description,
        contextLength: model.context_length,
        outputModalities: model.architecture?.output_modalities || [],
        pricing: model.pricing,
    }))
}

export async function fetchReplicateModels() {
    await checkAdmin()

    // Get API token from config or env
    let apiToken = process.env.REPLICATE_API_TOKEN
    if (!apiToken) {
        const config = await prisma.config.findUnique({
            where: { key: 'REPLICATE_API_TOKEN' }
        })
        apiToken = config?.value
    }

    if (!apiToken) {
        throw new Error('Replicate API token not configured. Please add it in the Configuration tab.')
    }

    // Fetch video generation collection from Replicate
    const collectionResponse = await fetch('https://api.replicate.com/v1/collections/video-generation', {
        headers: {
            'Authorization': `Bearer ${apiToken}`,
        },
    })

    let videoModels: any[] = []

    if (collectionResponse.ok) {
        const collectionData = await collectionResponse.json()
        videoModels = collectionData.models || []
    }

    // Also fetch some popular video models directly
    const popularVideoModels = [
        // Premium tier - Latest generation models
        'google/veo-3',                          // Google Veo 3.1 - 4K with audio
        'openai/sora',                           // OpenAI Sora 2 Pro - cinematic
        'bytedance/seedance-2.0',                // Seedance 2.0 - cinematic video
        'bytedance/seedance-2.0-fast',           // Seedance 2.0 Fast - speed optimized
        'bytedance/seedance-1.5-pro',            // Seedance 1.5 Pro - flexible duration
        'alibaba/wan-2.1',                       // Alibaba Wan 2.1 - image-to-video
        // Kling models (Official KwaiVGI)
        'kwaivgi/kling-v3-video',
        'kwaivgi/kling-v2.6',
        'kwaivgi/kling-v2.6-motion-control',
        // Other popular models
        'minimax/video-01',
        'luma/ray',
        'stability-ai/stable-video-diffusion',
        'cjwbw/damo-text-to-video',
        'anotherjesse/zeroscope-v2-xl',
    ]

    for (const modelId of popularVideoModels) {
        const [owner, name] = modelId.split('/')
        try {
            const modelResponse = await fetch(`https://api.replicate.com/v1/models/${owner}/${name}`, {
                headers: {
                    'Authorization': `Bearer ${apiToken}`,
                },
            })
            if (modelResponse.ok) {
                const modelData = await modelResponse.json()
                // Check if already in videoModels
                if (!videoModels.find((m: any) => `${m.owner}/${m.name}` === modelId)) {
                    videoModels.push(modelData)
                }
            }
        } catch (e) {
            // Skip if model fetch fails
            console.log(`Could not fetch model ${modelId}:`, e)
        }
    }

    // Transform and return models with relevant info
    return videoModels.map((model: any) => ({
        id: `${model.owner}/${model.name}`,
        name: model.name,
        owner: model.owner,
        description: model.description,
        coverImage: model.cover_image_url,
        runCount: model.run_count,
        latestVersion: model.latest_version?.id,
        inputSchema: model.latest_version?.openapi_schema?.components?.schemas?.Input,
    }))
}

'use server'

import { prisma } from "@/lib/db"
import { revalidatePath } from "next/cache"
import { currentUser } from "@clerk/nextjs/server"
import { invalidateCostCache } from "@/lib/creditCostService"
import { isBootstrapAdminEmail } from "@/lib/auth/admin-email"

async function checkAdmin() {
  const user = await currentUser()
  if (!user) throw new Error("Unauthorized")

  const email = user.emailAddresses[0]?.emailAddress
  if (!email) throw new Error("No email found")

  // Auto-grant admin only to configured bootstrap admin emails, otherwise require existing admin user
  const isBootstrapAdmin = isBootstrapAdminEmail(email)
  let dbUser = await prisma.user.findUnique({
    where: { email }
  })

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
      })
    } else {
      throw new Error("Unauthorized: User not found")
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
      })
    } else {
      throw new Error("Unauthorized: Admin access only")
    }
  } else if (dbUser.id !== user.id) {
    // Update the user ID to match Clerk ID
    dbUser = await prisma.user.update({
      where: { email },
      data: { id: user.id }
    })
  }

  // Ensure bootstrap admin always has credits
  if (isBootstrapAdmin && dbUser.credits < 999999) {
    dbUser = await prisma.user.update({
      where: { email },
      data: { credits: 999999999 }
    })
  }

  return dbUser
}

// ==================== Node Type Cost Management ====================

export async function getNodeTypeCosts() {
  await checkAdmin()

  // Check if nodeTypeCost model exists (after migration)
  const p = prisma as any
  if (!p.nodeTypeCost) {
    console.warn('NodeTypeCost table not found. Please restart the dev server after running migrations.')
    return []
  }

  return await p.nodeTypeCost.findMany({
    orderBy: { nodeType: 'asc' }
  })
}

export async function updateNodeTypeCost(
  id: string,
  data: {
    creditCost?: number
    apiCostPerUnit?: number | null
    apiCostPer1MTokens?: number | null
    avgTokensPerRequest?: number | null
  }
) {
  await checkAdmin()

  const p = prisma as any
  if (!p.nodeTypeCost) {
    throw new Error('NodeTypeCost table not found. Please restart the dev server.')
  }

  await p.nodeTypeCost.update({
    where: { id },
    data
  })

  invalidateCostCache()
  revalidatePath('/admin')

  return { success: true }
}

export async function toggleNodeTypeActive(id: string, isActive: boolean) {
  await checkAdmin()

  const p = prisma as any
  if (!p.nodeTypeCost) {
    throw new Error('NodeTypeCost table not found. Please restart the dev server.')
  }

  await p.nodeTypeCost.update({
    where: { id },
    data: { isActive }
  })

  invalidateCostCache()
  revalidatePath('/admin')

  return { success: true }
}

// ==================== AI Model Cost Management ====================

export async function updateModelCreditCost(
  id: string,
  data: {
    creditCost?: number | null
    apiCostPerImage?: number | null
    apiCostPer1MTokens?: number | null
    avgTokensPerRequest?: number | null
    pricing?: any
  }
) {
  await checkAdmin()

  await prisma.aiModel.update({
    where: { id },
    data
  })

  invalidateCostCache()
  revalidatePath('/admin')

  return { success: true }
}

export async function getModelsWithCosts() {
  await checkAdmin()

  return await prisma.aiModel.findMany({
    where: { isActive: true },
    select: {
      id: true,
      modelId: true,
      name: true,
      type: true,
      creditCost: true,
      isDefault: true,
      apiCostPerImage: true,
      apiCostPer1MTokens: true,
      avgTokensPerRequest: true,
      pricing: true
    },
    orderBy: [
      { type: 'asc' },
      { isDefault: 'desc' },
      { name: 'asc' }
    ]
  })
}

// ==================== Credit Value Management ====================

export async function getCreditValue() {
  await checkAdmin()

  const config = await prisma.config.findUnique({
    where: { key: 'CREDIT_VALUE_USD' }
  })

  return parseFloat(config?.value || '0.10')
}

export async function updateCreditValue(valueUSD: number) {
  await checkAdmin()

  await prisma.config.upsert({
    where: { key: 'CREDIT_VALUE_USD' },
    update: { value: valueUSD.toString() },
    create: { key: 'CREDIT_VALUE_USD', value: valueUSD.toString() }
  })

  revalidatePath('/admin')

  return { success: true }
}

// ==================== Text Generation Pricing ====================

export async function getTextGenerationPricing() {
  await checkAdmin()
  
  const [creditValue, profitMultiplier] = await Promise.all([
    prisma.config.findUnique({ where: { key: 'CREDIT_VALUE_USD' } }),
    prisma.config.findUnique({ where: { key: 'TEXT_GEN_PROFIT_MULTIPLIER' } }),
  ])
  
  const creditValueUsd = parseFloat(creditValue?.value || '0.10')
  const multiplier = parseFloat(profitMultiplier?.value || '15')
  
  // Gemini 2.0 Flash pricing
  const geminiInputPer1M = 0.10
  const geminiOutputPer1M = 0.40
  
  // Example calculation for 1000 tokens (500 in, 500 out)
  const exampleApiCost = (500/1_000_000 * geminiInputPer1M) + (500/1_000_000 * geminiOutputPer1M)
  const exampleCreditCost = Math.max(0.1, (exampleApiCost * multiplier) / creditValueUsd)
  
  return {
    creditValueUsd,
    profitMultiplier: multiplier,
    geminiPricing: {
      inputPer1MTokens: geminiInputPer1M,
      outputPer1MTokens: geminiOutputPer1M,
    },
    example: {
      tokens: 1000,
      apiCostUsd: exampleApiCost,
      creditCost: Math.round(exampleCreditCost * 100) / 100,
      revenuePerMessage: Math.round(exampleCreditCost * creditValueUsd * 100) / 100,
    },
  }
}

export async function updateTextGenerationPricing(data: {
  creditValueUsd?: number
  profitMultiplier?: number
}) {
  await checkAdmin()
  
  const updates: Promise<any>[] = []
  
  if (data.creditValueUsd !== undefined) {
    updates.push(
      prisma.config.upsert({
        where: { key: 'CREDIT_VALUE_USD' },
        update: { value: data.creditValueUsd.toString() },
        create: { key: 'CREDIT_VALUE_USD', value: data.creditValueUsd.toString() },
      })
    )
  }
  
  if (data.profitMultiplier !== undefined) {
    updates.push(
      prisma.config.upsert({
        where: { key: 'TEXT_GEN_PROFIT_MULTIPLIER' },
        update: { value: data.profitMultiplier.toString() },
        create: { key: 'TEXT_GEN_PROFIT_MULTIPLIER', value: data.profitMultiplier.toString() },
      })
    )
  }
  
  await Promise.all(updates)
  revalidatePath('/admin')
  
  return { success: true }
}

// ==================== ElevenLabs Configuration ====================

/**
 * ElevenLabs API cost reference (per 1K characters):
 * - Eleven Flash v2.5: ~$0.08
 * - Eleven Turbo v2.5: ~$0.15
 * - Eleven Multilingual v2: ~$0.30
 */
const ELEVENLABS_BASE_COSTS: Record<string, number> = {
  'eleven_flash_v2_5': 0.08,
  'eleven_turbo_v2_5': 0.15,
  'eleven_multilingual_v2': 0.30,
  'eleven_monolingual_v1': 0.30,
}

export async function getElevenLabsConfig() {
  await checkAdmin()
  
  const [apiKey, profitMarkup, creditValue, models] = await Promise.all([
    prisma.config.findUnique({ where: { key: 'ELEVENLABS_API_KEY' } }),
    prisma.config.findUnique({ where: { key: 'ELEVENLABS_PROFIT_MARKUP' } }),
    prisma.config.findUnique({ where: { key: 'CREDIT_VALUE_USD' } }),
    getElevenLabsModels(),
  ])
  
  const markup = parseFloat(profitMarkup?.value || '100') // Default 100% markup
  const creditValueUsd = parseFloat(creditValue?.value || '0.10')
  
  // Calculate credit costs per 1K chars for each model
  const modelPricing = Object.entries(ELEVENLABS_BASE_COSTS).map(([modelId, apiCost]) => {
    const costWithMarkup = apiCost * (1 + markup / 100)
    const creditsPerKChars = Math.ceil((costWithMarkup / creditValueUsd) * 10) / 10 // Round to 1 decimal
    return {
      modelId,
      displayName: modelId.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()),
      apiCostPer1KChars: apiCost,
      costWithMarkup,
      creditsPerKChars,
    }
  })
  
  return {
    hasApiKey: !!apiKey?.value,
    apiKeyMasked: apiKey?.value ? `${apiKey.value.slice(0, 8)}...${apiKey.value.slice(-4)}` : null,
    profitMarkup: markup,
    creditValueUsd,
    models: modelPricing,
    savedModels: models,
  }
}

export async function updateElevenLabsConfig(data: {
  apiKey?: string
  profitMarkup?: number
}) {
  await checkAdmin()
  
  const updates: Promise<any>[] = []
  
  if (data.apiKey !== undefined && data.apiKey !== '') {
    updates.push(
      prisma.config.upsert({
        where: { key: 'ELEVENLABS_API_KEY' },
        update: { value: data.apiKey },
        create: { key: 'ELEVENLABS_API_KEY', value: data.apiKey },
      })
    )
  }
  
  if (data.profitMarkup !== undefined) {
    updates.push(
      prisma.config.upsert({
        where: { key: 'ELEVENLABS_PROFIT_MARKUP' },
        update: { value: data.profitMarkup.toString() },
        create: { key: 'ELEVENLABS_PROFIT_MARKUP', value: data.profitMarkup.toString() },
      })
    )
    
    // Update model credit costs in NodeTypeCost table
    const creditValue = await prisma.config.findUnique({ where: { key: 'CREDIT_VALUE_USD' } })
    const creditValueUsd = parseFloat(creditValue?.value || '0.10')
    
    // Create/update ElevenLabs node costs with new markup
    const p = prisma as any
    if (p.nodeTypeCost) {
      for (const [modelId, apiCost] of Object.entries(ELEVENLABS_BASE_COSTS)) {
        const costWithMarkup = apiCost * (1 + data.profitMarkup / 100)
        const creditsPerKChars = Math.ceil((costWithMarkup / creditValueUsd) * 10) / 10
        
        updates.push(
          p.nodeTypeCost.upsert({
            where: { nodeType: `elevenlabs-${modelId}` },
            update: {
              creditCost: creditsPerKChars,
              apiCostPerUnit: apiCost,
              description: `ElevenLabs ${modelId.replace(/_/g, ' ')} - cost per 1K characters`,
            },
            create: {
              nodeType: `elevenlabs-${modelId}`,
              displayName: `ElevenLabs ${modelId.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())}`,
              creditCost: creditsPerKChars,
              apiCostPerUnit: apiCost,
              description: `ElevenLabs ${modelId.replace(/_/g, ' ')} TTS - cost per 1K characters`,
              isActive: true,
            },
          })
        )
      }
    }
  }
  
  await Promise.all(updates)
  invalidateCostCache()
  revalidatePath('/admin')
  
  return { success: true }
}

export async function getElevenLabsModels() {
  const p = prisma as any
  if (!p.nodeTypeCost) return []
  
  return await p.nodeTypeCost.findMany({
    where: {
      nodeType: { startsWith: 'elevenlabs-' },
    },
    orderBy: { creditCost: 'asc' },
  })
}

export async function testElevenLabsConnection() {
  await checkAdmin()
  
  const apiKey = await prisma.config.findUnique({ where: { key: 'ELEVENLABS_API_KEY' } })
  if (!apiKey?.value) {
    return { success: false, error: 'No API key configured' }
  }
  
  try {
    const response = await fetch('https://api.elevenlabs.io/v1/user', {
      headers: { 'xi-api-key': apiKey.value },
    })
    
    if (!response.ok) {
      return { success: false, error: `API returned ${response.status}` }
    }
    
    const data = await response.json()
    return {
      success: true,
      data: {
        subscription: data.subscription?.tier || 'unknown',
        characterLimit: data.subscription?.character_limit,
        characterCount: data.subscription?.character_count,
        voiceLimit: data.subscription?.voice_limit,
      },
    }
  } catch (error: any) {
    return { success: false, error: error.message }
  }
}

export async function fetchElevenLabsVoices() {
  await checkAdmin()
  
  const apiKey = await prisma.config.findUnique({ where: { key: 'ELEVENLABS_API_KEY' } })
  if (!apiKey?.value) {
    return { success: false, error: 'No API key configured', voices: [] }
  }
  
  try {
    const response = await fetch('https://api.elevenlabs.io/v1/voices', {
      headers: { 'xi-api-key': apiKey.value },
    })
    
    if (!response.ok) {
      return { success: false, error: `API returned ${response.status}`, voices: [] }
    }
    
    const data = await response.json()
    const voices = data.voices?.map((v: any) => ({
      id: v.voice_id,
      name: v.name,
      category: v.category,
      previewUrl: v.preview_url,
      labels: v.labels,
    })) || []
    
    return { success: true, voices }
  } catch (error: any) {
    return { success: false, error: error.message, voices: [] }
  }
}

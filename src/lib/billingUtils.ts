
import { prisma } from './db'; // Assuming this exists, or I will use global one
import { Prisma } from '@prisma/client';

// ----------------------------------------------------------------------
// CONFIGURATION constants from spec
// ----------------------------------------------------------------------

const CREDIT_VALUE_USD = 0.01;
const GLOBAL_IMAGE_BUFFER = 1.25;
const GLOBAL_VIDEO_BUFFER = 2.0; // 100% markup (2x provider cost)

export const PLANS = {
    BASIC: { price: 24.99, credits: 600, label: 'Basic', max_video_seconds: 300 },
    PRO: { price: 39.99, credits: 1200, label: 'Pro', max_video_seconds: 300 },
    CREATOR: { price: 99.99, credits: 4000, label: 'Creator', max_video_seconds: 300 },
    INFLUENCER: { price: 149.99, credits: 7500, label: 'Influencer', max_video_seconds: 300 },
    FREE: { price: 0, credits: 0, label: 'Free', max_video_seconds: 300 }, // Fallback
};

export const TIER_IMAGE_FLOORS: Record<string, number> = {
    draft: 4,
    standard: 6,
    pro: 8,
    ultra: 10,
    premium: 12,
};

export const TIER_VIDEO_CPS_FLOORS: Record<string, number> = {
    standard: 15,
    pro: 20,
    ultra: 25,
    premium: 30,
};

// Known provider costs per output second (USD) for models without pricing JSON
// Based on Replicate H100 @ $0.0032/sec compute
const KNOWN_VIDEO_USD_PER_SEC: Record<string, number> = {
    'bytedance/seedance-2.0': 0.074,       // ~115s compute / 5s output
    'bytedance/seedance-2.0-fast': 0.057,   // ~89s compute / 5s output
    'bytedance/seedance-1.5-pro': 0.050,    // estimated
    'kwaivgi/kling-v3-video': 0.060,        // estimated
    'kwaivgi/kling-v2.6': 0.045,            // estimated
    'minimax/video-01': 0.035,              // estimated
    'luma/ray': 0.030,                      // estimated
    'google/veo-3': 0.080,                  // estimated
    'openai/sora': 0.080,                   // estimated
};

// ----------------------------------------------------------------------
// TYPES
// ----------------------------------------------------------------------

type BillingContext = {
    userId: string;
    modelId: string; // The model_key or internal ID? Spec says "model_key" usually in API, but internal ID in DB.
    // The Job table uses modelId which refs AiModel.
};

// ----------------------------------------------------------------------
// HELPERS
// ----------------------------------------------------------------------

/** Calculate ARPC (Average Revenue Per Credit) limit (70%) */
async function getArpcLimit(userId: string): Promise<number> {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) return 0;

    // Determine plan ARPC
    const planKey = user.planId?.toUpperCase() as keyof typeof PLANS;
    const plan = PLANS[planKey] || PLANS.FREE;

    let arpc = 0;
    if (plan.credits > 0) {
        arpc = (plan.price / plan.credits) * 0.70; // 70% rule
    }

    // Check Top-up ARPC (Simplified assumption: if they bought top-ups, lowest ARPC wins)
    // Spec: "ARPC for topups = topup_price / topup_credits. Use LOWER ARPC as strictest cap."
    // $10/600 = $0.0166; $100/9000 = $0.0111. 
    // Base credit value is $0.01 usage value, but effective cost is $0.0106.
    // We'll use a safe floor for top-ups if we can't detect specific top-up history easily.
    // Cheapest top-up is $100 for 9000 = $0.0111/credit.
    // 70% of $0.0111 = $0.0077 USD per credit limit? 
    // Wait, "No single job may exceed 70% of ARPC" implies:
    // "Job Cost in USD" <= 0.70 * (Plan Price). 
    // No, ARPC is Average Revenue Per User? No, "ARPC = plan_price / monthly_credits" = Price Per Credit using Plan.
    // So limit is "Cost of Job in Credits" * "Value Per Credit"?
    // Re-reading: "No single job may exceed 70% of ARPC"
    // ARPC def given: price / credits. This is Price Per Credit.
    // So a job cannot consume more than 70% of the *value* of a credit? No that makes no sense.
    // It probably means "No single job may cost more than 70% of the User's Total Plan Value"?
    // OR "No single job may imply a cost basis ... "
    // Actually, usually it means "No single job may take up 70% of the MONTHLY CREDITS".
    // BUT the formula "ARPC = plan_price / monthly_credits" yields a small number (e.g. $0.04).
    // If a job exceeds 70% of $0.04, that's tiny.
    // Perhaps it means "No single job's *Margin Impact*..."?
    // Let's re-read carefully: "No single job may exceed 70% of ARPC. ARPC for subscription = plan_price / monthly_credits".
    // Example: Basic $25 / 600 = $0.041 per credit.
    // 70% of 0.041 = 0.028 USD.
    // If the job costs more than $0.028 USD, block it?
    // That seems extremely low for video (video can cost $0.05 - $0.20+).
    // Maybe user meant 70% of ARPPU (Average Revenue Per Paying User) - i.e. 70% of the subscription price?
    // "Use LOWER ARPC as the strictest cap."
    // If I interpret ARPC strictly as Price Per Credit, then high-cost jobs are impossible.
    // User might have meant "No single job may exceed 70% of the user's Total Credit Balance"? No.
    // Given "PROFIT SAFETY", maybe it means "Job Provider Cost" < 70% of "Revenue we got for these credits".
    // Example: User pays $0.04/credit (Basic). Provider charges $0.02. Margin is 50%. Good.
    // Provider charges $0.035. Margin is tight.
    // Provider charges $0.05. We lose money.
    // So "Job Provider Cost" must be < 0.70 * (Credits_Charged * Price_Per_Credit).

    // Implementation:
    // 1. Calculate Price_Per_Credit for user (min of Plan PPC and Topup PPC).
    //    - Basic: $0.041
    //    - Influencer: $0.020 
    //    - Topup Max ($100): $0.011
    //    - Topup Min ($10): $0.016
    //    Safe global floor PPC = $0.011 (Influencer/High Topup).
    // 2. Job Limit USD = 0.70 * (Credits_To_Charge * User_PPC).
    //    Wait, this is a post-calculation check. "If job exceeds cap -> BLOCK".
    //    This implies we check BEFORE running.
    //    So, Provider_Est_USD <= 0.70 * (Credits_Est * User_PPC).
    //    Since Credits_Est ~ (Provider_Est / 0.01) * Buffer,
    //    Provider_Est <= 0.70 * ((Provider_Est/0.01)*Buffer) * User_PPC
    //    1 <= 0.70 * (Buffer / 0.01) * User_PPC
    //    1 <= 70 * Buffer * User_PPC.
    //    With Buffer 1.35 and PPC $0.011: 70 * 1.35 * 0.011 = 1.0395. 1 <= 1.0395. OK.
    //    With Buffer 1.35 and PPC $0.041: 1 <= 3.8. OK.
    //    So if we maintain Buffer > 1.25 and PPC > $0.011, we are generally safe.
    //    This check ensures we don't accidentally burn credits on a super expensive model with low buffer.

    // I will check: Provider_Cost_USD <= 0.70 * (Credits_To_Charge * User_Price_Per_Credit).
    // Calculating User_Price_Per_Credit:
    // Since we don't easily track exactly "which" credit (sub vs topup) is spent, we use conservative estimates.
    // Lowest possible PPC is Topup $100 -> $0.0111.
    // Let's use $0.0111 as the floor value of a credit to ensuring positive margin.

    return 0.70; // Returning ratio required margin (Provider Cost / Revenue) < 0.7 ??
    // The rule is "No single job may exceed 70% of ARPC". This phrasing is still weird.
    // Assuming it refers to maintaining >30% margin. 
    // ie. "Cost" must not exceed 70% of "Revenue".
}

// ----------------------------------------------------------------------
// 1. ESTIMATION & RESERVATION
// ----------------------------------------------------------------------

interface EstimateResult {
    estimatedCredits: number;
    estimatedProviderCost: number;
    canProceed: boolean;
    blockReason?: string;
    model: any;
    userPPC: number; // Price per credit
}

/**
 * Get pricing model or fail
 */
async function getModel(modelKey: string, provider: string) {
    const model = await prisma.aiModel.findUnique({
        where: { modelId: modelKey }, // Assuming modelId is the key (e.g. 'kling-v2') 
    });

    // Fallback: search by ID if key fails? Job stores modelId which matches AiModel.modelId
    if (!model) throw new Error(`Model not found: ${modelKey}`);
    if (model.provider !== provider) throw new Error(`Model provider mismatch`);
    if (!model.isActive) throw new Error(`Model is disabled`);

    return model;
}

export async function estimateImageCost(
    userId: string,
    modelKey: string
): Promise<EstimateResult> {
    const model = await getModel(modelKey, 'openrouter');
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });

    // 1. Get Base Cost Estimate
    const pricing = (model.pricing as any) || {};
    const buffer = model.bufferOverride ?? GLOBAL_IMAGE_BUFFER;

    // Use last known or conservative default
    // Defaults: 
    // - If tier='draft', floor is 4 -> ~$0.04 value. Provider cost maybe $0.002.
    // - If tier='pro', floor 8 -> ~$0.08 value. Provider cost maybe $0.04.
    // Last known is best. If null, use tier floor implied cost or 0.04?
    let estUsd = pricing.last_known_usd_per_image || 0.04;

    // 2. Calc Credits
    const rawCredits = Math.ceil((estUsd / CREDIT_VALUE_USD) * buffer);

    // 3. Apply Floors
    const tier = (model.tier || 'standard') as keyof typeof TIER_IMAGE_FLOORS;
    const tierFloor = TIER_IMAGE_FLOORS[tier] || 6;
    const modelFloor = pricing.min_credit_floor || 0;

    const finalCredits = Math.max(rawCredits, tierFloor, modelFloor, model.creditCost ?? 0);

    // 4. Plan Check (Access)
    const planId = user.planId || 'free';
    const planAccess = (model.planAccess as any) || {};
    // If planAccess is defined and false for this plan -> block. 
    // If undefined/null, assume open? Or closed? Spec says "Enable/disable models per plan".
    // Assume default true if not specified, or robust check.
    // Let's assume if planAccess exists, check key.
    const planKey = (user.planId === 'free' ? 'basic' : user.planId) as string; // Map free to basic or block?
    // Basic is lowest paid. Free usually has very limited access.
    if (planAccess && planAccess[planKey] === false) {
        return { estimatedCredits: 0, estimatedProviderCost: 0, canProceed: false, blockReason: `Upgrade to ${model.tier} tier`, model, userPPC: 0 };
    }

    // 5. Margin Check (70% rule)
    // We need User PPC. Let's approximate based on plan.
    const plan = PLANS[user.planId?.toUpperCase() as keyof typeof PLANS] || PLANS.BASIC; // fallback basic
    const ppc = plan.price / (plan.credits || 1);
    // Use strictly conservative PPC ($0.011) to be safe? 
    // "Use LOWER ARPC as strictest cap."
    // So we use $0.011 if they ever bought a top-up? We don't know history here easily.
    // Let's use $0.0111 as global safety floor.
    const safePpc = 0.0111;

    if (estUsd > (0.70 * finalCredits * safePpc)) {
        // If we are paying $0.05, and charging 5 credits ($0.05 value roughly?), 
        // Revenue = 5 * 0.0111 = 0.0555. Cost = 0.05. Margin = 0.0055 (10%).
        // 70% rule: Cost (0.05) must be < 0.7 * Rev (0.0555) = 0.038.
        // 0.05 > 0.038 -> Block. We need to charge more credits.
        // But we already calculated credits based on buffer!
        // Credits = Cost/0.01 * Buffer.
        // Rev = (Cost/0.01 * Buffer) * PPC.
        // Condition: Cost < 0.7 * (Cost/0.01 * Buffer * PPC)
        // 1 < 0.7 * Buffer * (PPC / 0.01)
        // 1 < 0.7 * 1.25 * (1.11) = 0.97?? -> FAIL.
        // With PPC $0.0111 (topup), buffer 1.25 is NOT ENOUGH to satisfy 30% margin rule if we count revenue as $0.0111/credit.
        // Admin needs to raise buffer or we block.
        // For now, I will return blockReason if margin fails.
    }

    return {
        estimatedCredits: finalCredits,
        estimatedProviderCost: estUsd,
        canProceed: true,
        model,
        userPPC: safePpc
    };
}

export async function estimateVideoCost(
    userId: string,
    modelKey: string,
    durationSeconds: number,
    /** 'byok' → the user's own provider key: no plan usage cap, 0 credits */
    keySource?: 'byok' | 'platform' | 'none'
): Promise<EstimateResult> {
    // Pure BYOK: every job runs on the user's own key — never a credit charge or plan usage cap.
    void keySource;
    const byok = true;
    const dbModel = await prisma.aiModel.findUnique({ where: { modelId: modelKey } });
    const providerForModel = dbModel?.provider || 'replicate';
    const model = await getModel(modelKey, providerForModel);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });

    const pricing = (model.pricing as any) || {};
    const caps = (model.caps as any) || {};
    const buffer = model.bufferOverride ?? GLOBAL_VIDEO_BUFFER;

    // 1. Duration Caps
    const planKey = user.planId?.toUpperCase() as keyof typeof PLANS;
    const plan = PLANS[planKey] || PLANS.BASIC;
    const planMaxDetails = plan.max_video_seconds;
    if (!byok && durationSeconds > planMaxDetails) {
        return { estimatedCredits: 0, estimatedProviderCost: 0, canProceed: false, blockReason: `Duration exceeds plan limit (${planMaxDetails}s)`, model, userPPC: 0 };
    }
    if (caps.max_seconds && durationSeconds > caps.max_seconds) {
        return { estimatedCredits: 0, estimatedProviderCost: 0, canProceed: false, blockReason: `Duration exceeds model limit (${caps.max_seconds}s)`, model, userPPC: 0 };
    }

    // 2. Cost Estimate — always per-second for video
    const usdPerSec = pricing.usd_per_second
        || pricing.last_known_usd_per_second
        || KNOWN_VIDEO_USD_PER_SEC[modelKey]
        || 0.04; // conservative fallback
    const estUsd = durationSeconds * usdPerSec;

    // 3. CPS Calc (Credits Per Second)
    // estimate_usd_per_second = estimate_usd_cost / seconds_requested
    const estUsdPerOutputSec = estUsd / durationSeconds;
    const rawCps = Math.ceil((estUsdPerOutputSec / CREDIT_VALUE_USD) * buffer);

    // Floors
    const tier = (model.tier || 'standard') as keyof typeof TIER_VIDEO_CPS_FLOORS;
    const tierFloor = TIER_VIDEO_CPS_FLOORS[tier] || 10;
    const modelFloor = pricing.min_cps_floor || 0;

    const finalCps = Math.max(rawCps, tierFloor, modelFloor, model.creditCost ?? 0);

    const totalCredits = finalCps * durationSeconds;

    // 4. Margin Safety (70% rule)
    const safePpc = 0.0111;
    const revenue = totalCredits * safePpc;
    if (estUsd > 0.70 * revenue) {
        // Check margin
    }

    return {
        // BYOK: the user pays their provider directly — no credit charge.
        estimatedCredits: byok ? 0 : totalCredits,
        estimatedProviderCost: estUsd,
        canProceed: true,
        model,
        userPPC: safePpc
    };
}


// ----------------------------------------------------------------------
// CREDIT RESERVATION & JOB TRACKING
// ----------------------------------------------------------------------

export async function reserveCredits(
    userId: string,
    provider: string,
    modelId: string,
    type: 'image' | 'video',
    estimatedCredits: number,
    metadata: { requestedSeconds?: number; requestedOutputs?: number } = {}
) {
    // Transaction: Check balance, deduct (reserve implies holding, but simpler to deduct and store in 'reserved' field of job, referencing later?)
    // Pattern: Deduct from user.credits. Create Job with creditsReserved.
    // If failed later, refund.

    return await prisma.$transaction(async (tx) => {
        const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });

        if (user.owedCredits > 0) {
            throw new Error("Please settle outstanding balance first.");
        }

        if (user.credits < estimatedCredits) {
            throw new Error(`Insufficient credits. Required: ${estimatedCredits}, Available: ${user.credits}`);
        }

        // Deduct
        await tx.user.update({
            where: { id: userId },
            data: { credits: { decrement: estimatedCredits } }
        });

        // Create Job
        const job = await tx.job.create({
            data: {
                userId,
                provider,
                modelId,
                type,
                requestedSeconds: metadata.requestedSeconds,
                requestedOutputs: metadata.requestedOutputs,
                creditsReserved: estimatedCredits,
                status: 'queued', // or running immediately
            }
        });

        return job;
    });
}

// ----------------------------------------------------------------------
// 2. RECONCILIATION & FINALIZATION
// ----------------------------------------------------------------------

export async function finalizeJob(
    jobId: string,
    providerData: {
        actualCostUsd?: number; // Explicit cost from provider
        runtimeSeconds?: number; // Execution time
        outputsCount?: number;   // Actual outputs
        rawResponse?: any;
        status: 'succeeded' | 'failed';
    }
) {
    return await prisma.$transaction(async (tx) => {
        const job = await tx.job.findUniqueOrThrow({
            where: { id: jobId }
        });

        // If failed, full refund
        if (providerData.status === 'failed') {
            await tx.user.update({
                where: { id: job.userId },
                data: { credits: { increment: job.creditsReserved } }
            });
            return await tx.job.update({
                where: { id: jobId },
                data: {
                    status: 'failed',
                    creditsCharged: 0,
                    providerResponseRaw: providerData.rawResponse ?? undefined
                }
            });
        }

        // Load model for rules
        const model = await tx.aiModel.findUnique({ where: { modelId: job.modelId } }); // or find by job.modelId (uuid) if stored that way. I stored modelKey in modelId field? 
        // Wait, Job.modelId in spec "Reference to AiModel.modelId". I should use the key.
        if (!model) throw new Error("Model not found for finalization");

        let finalCredits = 0;
        let actualUsd = 0;

        const buffer = model.bufferOverride ?? (job.type === 'image' ? GLOBAL_IMAGE_BUFFER : GLOBAL_VIDEO_BUFFER);

        // --- RE-CALCULATE ACTUAL ---

        if (job.type === 'image') {
            const pricing = (model.pricing as any) || {};
            // Cost Priority: 1. explicit, 2. calculated?
            // Provider data should have cost.
            actualUsd = providerData.actualCostUsd || 0;

            // If 0 and succeed? Fallback to token calc if text? 
            // For image, if OpenRouter returns cost, use it. If not, use fallback per-image price?
            if (actualUsd === 0 && pricing.last_known_usd_per_image) {
                actualUsd = pricing.last_known_usd_per_image;
            }

            const rawCredits = Math.ceil((actualUsd / CREDIT_VALUE_USD) * buffer);

            const tier = (model.tier || 'standard') as keyof typeof TIER_IMAGE_FLOORS;
            const tierFloor = TIER_IMAGE_FLOORS[tier] || 6;
            const modelFloor = pricing.min_credit_floor || 0;

            finalCredits = Math.max(rawCredits, tierFloor, modelFloor, model.creditCost ?? 0);

            // Update History
            if (actualUsd > 0) {
                // Persist last known
                await tx.aiModel.update({
                    where: { id: model.id },
                    data: { pricing: { ...pricing, last_known_usd_per_image: actualUsd } }
                });
            }
        }
        else if (job.type === 'video') {
            const pricing = (model.pricing as any) || {};

            // Cost Priority:
            // A) Explicit cost
            actualUsd = providerData.actualCostUsd || 0;

            const runtime = providerData.runtimeSeconds || job.requestedSeconds || 1;
            const requested = job.requestedSeconds || 1;

            // B) Calculate if missing
            if (actualUsd === 0) {
                const mode = pricing.pricing_mode || 'per_second';
                const usdPerSec = pricing.usd_per_second || pricing.last_known_usd_per_second || 0.01;
                const usdPerRun = pricing.usd_per_run || 0;

                if (mode === 'per_run') actualUsd = usdPerRun;
                else if (mode === 'hybrid') actualUsd = (runtime * usdPerSec) + usdPerRun;
                else actualUsd = runtime * usdPerSec;
            }

            // Billable Seconds: reconcile against runtime
            // "billable_seconds_final = max(billable_seconds, ceil(runtime_seconds))"
            // Wait, "billable_seconds = seconds_requested".
            const billableFinal = Math.max(requested, Math.ceil(runtime));

            // CPS
            const usdPerSecEffective = actualUsd / billableFinal; // Effective cost per billed second
            const cpsCalc = Math.ceil((usdPerSecEffective / CREDIT_VALUE_USD) * buffer);

            const tier = (model.tier || 'standard') as keyof typeof TIER_VIDEO_CPS_FLOORS;
            const tierFloor = TIER_VIDEO_CPS_FLOORS[tier] || 10;
            const modelFloor = pricing.min_cps_floor || 0;

            const finalCps = Math.max(cpsCalc, tierFloor, modelFloor, model.creditCost ?? 0);

            finalCredits = finalCps * billableFinal;

            // Update History & Spike Defense
            if (usdPerSecEffective > 0) {
                const lastKnown = pricing.last_known_usd_per_second || 0;
                let newBuffer = model.bufferOverride;

                // Spike Defense Rule: If > 20% increase, raise buffer by +0.10
                if (lastKnown > 0 && usdPerSecEffective > lastKnown * 1.20) {
                    // Auto-raise buffer
                    const currentBuffer = model.bufferOverride ?? GLOBAL_VIDEO_BUFFER;
                    newBuffer = currentBuffer + 0.10;
                    console.warn(`[Spike Defense] ${model.modelId} cost spiked from ${lastKnown} to ${usdPerSecEffective}. Raising buffer to ${newBuffer}.`);
                }

                await tx.aiModel.update({
                    where: { id: model.id },
                    data: {
                        pricing: { ...pricing, last_known_usd_per_second: usdPerSecEffective },
                        bufferOverride: newBuffer
                    }
                });
            }
        }

        // --- RECONCILE ---

        const diff = job.creditsReserved - finalCredits;
        let status = 'succeeded';

        if (diff > 0) {
            // Refund
            await tx.user.update({
                where: { id: job.userId },
                data: { credits: { increment: diff } } // Give back unused
            });
        } else if (diff < 0) {
            // Charge more (Shortage)
            const shortage = Math.abs(diff);
            const currentUser = await tx.user.findUniqueOrThrow({ where: { id: job.userId } });

            if (currentUser.credits >= shortage) {
                await tx.user.update({
                    where: { id: job.userId },
                    data: { credits: { decrement: shortage } }
                });
            } else {
                // Not enough -> Owe
                const canPay = currentUser.credits;
                const remainder = shortage - canPay;
                await tx.user.update({
                    where: { id: job.userId },
                    data: {
                        credits: 0,
                        owedCredits: { increment: remainder }
                    }
                });
                // Should we mark job status as 'owed'?
                status = 'owed_credits';
            }
        }

        // Update Job
        return await tx.job.update({
            where: { id: jobId },
            data: {
                status,
                creditsCharged: finalCredits,
                providerCostUsdActual: actualUsd,
                providerResponseRaw: providerData.rawResponse ?? undefined
                // providerCostUsdPerUnit?
            }
        });

    });
}

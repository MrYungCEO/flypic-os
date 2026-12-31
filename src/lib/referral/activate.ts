/**
 * Referral Activation Hook
 * 
 * Call this on first successful generation to activate pending referrals.
 * Automatically handles the check and skips if already activated.
 */

import { ReferralService } from './service';

/**
 * Maybe activate a referral for a user
 * 
 * Safe to call multiple times - only activates once.
 * Should be called after:
 * - First successful image generation
 * - First successful design agent response
 * 
 * @param userId - The user ID to check/activate
 * @returns Object with activation status
 */
export async function maybeActivateReferral(userId: string): Promise<{
  activated: boolean;
  referrerId?: string;
  creditsAwarded?: number;
  alreadyActive?: boolean;
}> {
  try {
    // Check if user was referred
    const referralInfo = await ReferralService.getReferralInfo(userId);
    
    if (!referralInfo?.wasReferred) {
      return { activated: false };
    }

    // If already active or converted, skip
    if (referralInfo.status !== 'pending') {
      return { activated: false, alreadyActive: true };
    }

    // Activate the referral
    const result = await ReferralService.activateReferral(userId);
    
    if (result) {
      const config = await ReferralService.getConfig();
      return {
        activated: true,
        referrerId: referralInfo.referrer?.id,
        creditsAwarded: config.referrerCreditsOnSignup,
      };
    }
    
    return { activated: false };
  } catch (error) {
    console.error('[Referral] Error in maybeActivateReferral:', error);
    return { activated: false };
  }
}

/**
 * Check if user has a pending referral (not yet activated)
 */
export async function hasPendingReferral(userId: string): Promise<boolean> {
  const referralInfo = await ReferralService.getReferralInfo(userId);
  return referralInfo?.wasReferred === true && referralInfo?.status === 'pending';
}

/**
 * Check if user was referred (any status)
 */
export async function wasReferred(userId: string): Promise<boolean> {
  const referralInfo = await ReferralService.getReferralInfo(userId);
  return referralInfo?.wasReferred === true;
}

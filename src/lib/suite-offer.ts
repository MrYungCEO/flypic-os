/**
 * Canonical Kingly AI Suite Pro / Agency offer constants and types.
 *
 * Pure module (zero Node.js imports) so both client components and server
 * modules (such as `src/lib/suite-license.ts`) can share the exact same offer
 * copy, pricing, and 3-app bundle breakdown.
 */

export const SUITE_TIERS = ['free', 'pro', 'agency'] as const;
export type SuiteTier = (typeof SUITE_TIERS)[number];

export const SUITE_APPS = ['infinibot', 'flypic', 'robovoice'] as const;
export type SuiteApp = (typeof SUITE_APPS)[number];

export interface SuiteLicensePayload {
  sub: string;
  email?: string;
  tier: SuiteTier;
  apps: SuiteApp[];
  exp: number;
  iat?: number;
}

export interface SuiteAppBreakdown {
  id: SuiteApp;
  name: string;
  tagline: string;
  highlights: readonly string[];
}

export interface SuiteTierOffer {
  id: SuiteTier;
  name: string;
  priceMonthlyUsd: number;
  priceLabel: string;
  intervalLabel: string;
  badge?: string;
  popular?: boolean;
  tagline: string;
  ctaLabel: string;
  ctaUrl: string | null;
  features: readonly string[];
}

export const SUITE_PRICING_URL = 'https://cloud.infinibotos.com/pricing';

export const SUITE_PRO_OFFER = {
  suiteName: 'Kingly AI Suite',
  headline: 'One License = InfiniBot + FlyPic + RoboVoice',
  subheadline:
    'Local GPU models, single renders, storyboard, and pure BYOK are free forever (Apache-2.0). Upgrade once to unlock Pro across all 3 apps.',
  pricingUrl: SUITE_PRICING_URL,
  apps: [
    {
      id: 'infinibot',
      name: 'InfiniBot OS',
      tagline: 'Personal AI OS — multi-agent desktop & CLI, browser, kanban & MCP',
      highlights: [
        'Autonomous multi-agent workflows & swarm orchestration',
        'Managed cloud sync, channels & scheduled automations',
      ],
    },
    {
      id: 'flypic',
      name: 'FlyPic Studio',
      tagline: 'Local-first AI Image & Video Studio — local GPUs, BYOK & visual workflows',
      highlights: [
        'Bulk Reels & Carousels, Timeline Video Editor Pro, Brand Kits & Viral Watch',
        'Managed Cloud GPUs, MCP server & premium providers',
      ],
    },
    {
      id: 'robovoice',
      name: 'RoboVoice Runtime',
      tagline: 'Local-first AI Voice Assistant — sub-second STT/TTS, LiveKit & Ollama',
      highlights: [
        'Voice cloning studio, managed telephony & multi-channel voice pipelines',
        'Seamless local handoffs with InfiniBot & FlyPic',
      ],
    },
  ] as readonly SuiteAppBreakdown[],
  tiers: {
    free: {
      id: 'free',
      name: 'Open Core',
      priceMonthlyUsd: 0,
      priceLabel: '$0',
      intervalLabel: 'forever · Apache-2.0',
      tagline: 'Local-first studio with zero usage markup',
      ctaLabel: 'Included Free',
      ctaUrl: null,
      features: [
        'Local GPU models & Motion Swap on your own hardware',
        'Single image & video renders',
        'Interactive Storyboard & Visual Workflows',
        'Pure BYOK providers (zero usage markup)',
        'Free Electron Desktop App (offline guest mode)',
      ],
    },
    pro: {
      id: 'pro',
      name: 'Suite Pro',
      priceMonthlyUsd: 49,
      priceLabel: '$49/mo',
      intervalLabel: '/month',
      badge: '1 License · 3 Apps',
      popular: true,
      tagline: 'One license unlocks InfiniBot + FlyPic + RoboVoice',
      ctaLabel: 'Get Suite Pro — $49/mo',
      ctaUrl: `${SUITE_PRICING_URL}?plan=pro`,
      features: [
        'Unlocks Pro across InfiniBot + FlyPic + RoboVoice',
        'Bulk Reels & Carousels + Batch Generation',
        'Timeline Video Editor Pro & Brand Kits',
        'Viral Watch & Scheduled Workflows',
        'Managed Cloud GPUs, Cloud Storage & Suite Sync',
        'MCP & API access + Premium Providers (Kling, Runway, Veo, Higgsfield)',
      ],
    },
    agency: {
      id: 'agency',
      name: 'Agency',
      priceMonthlyUsd: 199,
      priceLabel: '$199/mo',
      intervalLabel: '/month',
      badge: 'Teams & OEM',
      tagline: 'High-volume pipelines, team workspaces & commercial rights',
      ctaLabel: 'Get Agency — $199/mo',
      ctaUrl: `${SUITE_PRICING_URL}?plan=agency`,
      features: [
        'Everything in Suite Pro across all 3 apps',
        'Team Workspaces & Shared Brand Kits',
        'Managed Batch & Scheduled Render Pipelines',
        'Priority Cloud GPUs & Higher Concurrency',
        'White-Label / OEM Distribution & Commercial SLAs',
      ],
    },
  } as Record<SuiteTier, SuiteTierOffer>,
  tierOrder: ['free', 'pro', 'agency'] as readonly SuiteTier[],
} as const;

// Canonical status vocabulary for the status page system.
// Keep in sync with Prisma schema comments.

export const SERVICE_STATUSES = [
  'operational',
  'degraded',
  'partial_outage',
  'major_outage',
  'maintenance',
] as const;
export type ServiceStatus = (typeof SERVICE_STATUSES)[number];

export const INCIDENT_STATUSES = [
  'investigating',
  'identified',
  'monitoring',
  'resolved',
  'scheduled',
  'in_progress',
  'completed',
] as const;
export type IncidentStatus = (typeof INCIDENT_STATUSES)[number];

export const INCIDENT_IMPACTS = [
  'none',
  'minor',
  'major',
  'critical',
  'maintenance',
] as const;
export type IncidentImpact = (typeof INCIDENT_IMPACTS)[number];

// Ordering used when rolling up many service statuses into one overall status.
// Higher number wins.
const STATUS_SEVERITY: Record<ServiceStatus, number> = {
  operational: 0,
  maintenance: 1,
  degraded: 2,
  partial_outage: 3,
  major_outage: 4,
};

export function rollupStatus(statuses: ServiceStatus[]): ServiceStatus {
  if (!statuses.length) return 'operational';
  return statuses.reduce<ServiceStatus>((worst, s) => {
    return STATUS_SEVERITY[s] > STATUS_SEVERITY[worst] ? s : worst;
  }, 'operational');
}

export const STATUS_LABELS: Record<ServiceStatus, string> = {
  operational: 'Operational',
  maintenance: 'Under maintenance',
  degraded: 'Degraded performance',
  partial_outage: 'Partial outage',
  major_outage: 'Major outage',
};

export const STATUS_COLORS: Record<ServiceStatus, string> = {
  operational: '#10b981',
  maintenance: '#6366f1',
  degraded: '#eab308',
  partial_outage: '#f97316',
  major_outage: '#ef4444',
};

export const IMPACT_COLORS: Record<IncidentImpact, string> = {
  none: '#6b7280',
  minor: '#eab308',
  major: '#f97316',
  critical: '#ef4444',
  maintenance: '#6366f1',
};

export const DEFAULT_SERVICES: Array<{
  key: string;
  name: string;
  description: string;
  group: string;
  probeKind: 'http' | 'replicate' | 'db' | 'internal' | 'manual';
  probeTarget?: string;
  sortOrder: number;
}> = [
  {
    key: 'web-app',
    name: 'Web application',
    description: 'flypic.ai marketing site and app shell',
    group: 'Core',
    probeKind: 'http',
    probeTarget: '/',
    sortOrder: 10,
  },
  {
    key: 'auth',
    name: 'Authentication',
    description: 'Sign in and account management (Clerk)',
    group: 'Core',
    probeKind: 'http',
    probeTarget: 'https://status.clerk.com',
    sortOrder: 20,
  },
  {
    key: 'database',
    name: 'Database',
    description: 'Primary PostgreSQL database',
    group: 'Core',
    probeKind: 'db',
    sortOrder: 30,
  },
  {
    key: 'replicate-api',
    name: 'Replicate API',
    description: 'External provider for image and video generation',
    group: 'AI Providers',
    probeKind: 'replicate',
    sortOrder: 40,
  },
  {
    key: 'image-generation',
    name: 'Image generation',
    description: 'End-to-end image generation pipeline',
    group: 'Generation',
    probeKind: 'internal',
    probeTarget: 'image-generation',
    sortOrder: 50,
  },
  {
    key: 'video-generation',
    name: 'Video generation',
    description: 'End-to-end video generation pipeline',
    group: 'Generation',
    probeKind: 'internal',
    probeTarget: 'video-generation',
    sortOrder: 60,
  },
  {
    key: 'webhooks',
    name: 'Webhook delivery',
    description: 'Incoming webhooks from Stripe, Whop, Telegram, Clerk',
    group: 'Integrations',
    probeKind: 'internal',
    probeTarget: 'webhooks',
    sortOrder: 70,
  },
];

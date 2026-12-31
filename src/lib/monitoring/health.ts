/**
 * API + infra health snapshot. Probes the core providers we depend on and
 * returns a compact report the admin dashboard (and Vercel health checks)
 * can render directly.
 */
import { prisma } from '@/lib/db';
import { probeDb, probeHttp, probeReplicate } from '@/lib/status/probes';

export type HealthStatus =
  | 'operational'
  | 'degraded'
  | 'partial_outage'
  | 'major_outage'
  | 'maintenance'
  | 'unknown';

export interface HealthCheck {
  key: string;
  label: string;
  status: HealthStatus;
  latencyMs?: number;
  statusCode?: number;
  error?: string;
  required: boolean;
}

export interface HealthReport {
  overall: HealthStatus;
  generatedAt: string;
  checks: HealthCheck[];
  errorRate: {
    last5m: number;
    last1h: number;
    last24h: number;
  };
  openAlerts: number;
}

async function probeSentry(): Promise<HealthCheck> {
  const dsn = process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN;
  if (!dsn) {
    return {
      key: 'sentry',
      label: 'Sentry',
      status: 'degraded',
      error: 'DSN not configured',
      required: false,
    };
  }
  // We can't safely call Sentry ingest from here — trust DSN presence and
  // flag as operational. The dashboard surfaces capture count elsewhere.
  return {
    key: 'sentry',
    label: 'Sentry',
    status: 'operational',
    required: false,
  };
}

async function probeOpenRouter(): Promise<HealthCheck> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) {
    return {
      key: 'openrouter',
      label: 'OpenRouter',
      status: 'degraded',
      error: 'OPENROUTER_API_KEY not configured',
      required: false,
    };
  }
  const started = Date.now();
  try {
    const res = await fetch('https://openrouter.ai/api/v1/auth/key', {
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(8000),
    });
    const latencyMs = Date.now() - started;
    if (!res.ok) {
      return {
        key: 'openrouter',
        label: 'OpenRouter',
        status: res.status >= 500 ? 'major_outage' : 'degraded',
        statusCode: res.status,
        latencyMs,
        error: `HTTP ${res.status}`,
        required: true,
      };
    }
    return {
      key: 'openrouter',
      label: 'OpenRouter',
      status: latencyMs > 3000 ? 'degraded' : 'operational',
      statusCode: res.status,
      latencyMs,
      required: true,
    };
  } catch (err) {
    return {
      key: 'openrouter',
      label: 'OpenRouter',
      status: 'major_outage',
      latencyMs: Date.now() - started,
      error: (err as Error)?.message ?? 'Request failed',
      required: true,
    };
  }
}

export async function buildHealthReport(): Promise<HealthReport> {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://flypic.ai';
  const [db, replicate, openrouter, sentry, webhookProbe] = await Promise.all([
    probeDb().then(
      (r): HealthCheck => ({
        key: 'db',
        label: 'Database',
        status: r.status,
        latencyMs: r.latencyMs,
        error: r.error,
        required: true,
      })
    ),
    probeReplicate().then(
      (r): HealthCheck => ({
        key: 'replicate',
        label: 'Replicate',
        status: r.status,
        latencyMs: r.latencyMs,
        statusCode: r.statusCode,
        error: r.error,
        required: true,
      })
    ),
    probeOpenRouter(),
    probeSentry(),
    probeHttp('/api/health', baseUrl).then(
      (r): HealthCheck => ({
        key: 'web',
        label: 'Web app',
        status: r.status,
        latencyMs: r.latencyMs,
        statusCode: r.statusCode,
        error: r.error,
        required: true,
      })
    ).catch(
      (): HealthCheck => ({
        key: 'web',
        label: 'Web app',
        status: 'unknown',
        required: true,
      })
    ),
  ]);

  const checks: HealthCheck[] = [db, replicate, openrouter, sentry, webhookProbe];

  // Error-rate bucket counts come from ErrorEvent so we don't need Sentry access.
  const now = new Date();
  const [last5m, last1h, last24h, openAlerts] = await Promise.all([
    prisma.errorEvent.count({
      where: { createdAt: { gte: new Date(now.getTime() - 5 * 60_000) } },
    }),
    prisma.errorEvent.count({
      where: { createdAt: { gte: new Date(now.getTime() - 60 * 60_000) } },
    }),
    prisma.errorEvent.count({
      where: { createdAt: { gte: new Date(now.getTime() - 24 * 60 * 60_000) } },
    }),
    prisma.monitorAlert.count({ where: { status: 'open' } }),
  ]);

  const severityOrder: HealthStatus[] = [
    'operational',
    'unknown',
    'maintenance',
    'degraded',
    'partial_outage',
    'major_outage',
  ];
  const overall = checks
    .filter((c) => c.required)
    .reduce<HealthStatus>((worst, c) => {
      return severityOrder.indexOf(c.status) > severityOrder.indexOf(worst) ? c.status : worst;
    }, 'operational');

  return {
    overall,
    generatedAt: now.toISOString(),
    checks,
    errorRate: { last5m, last1h, last24h },
    openAlerts,
  };
}

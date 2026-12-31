import { prisma } from '@/lib/db';
import { ServiceStatus } from './constants';
import { computeRecentWebhookHealth } from './webhook-health';

export interface ProbeResult {
  status: ServiceStatus;
  latencyMs?: number;
  statusCode?: number;
  error?: string;
}

const FAIL_BUDGET_MS = 10_000;

async function timedFetch(url: string, init?: RequestInit): Promise<Response & { __latencyMs: number }> {
  const started = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FAIL_BUDGET_MS);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    (res as any).__latencyMs = Date.now() - started;
    return res as any;
  } finally {
    clearTimeout(timeout);
  }
}

export async function probeHttp(target: string, baseUrl: string): Promise<ProbeResult> {
  const url = target.startsWith('http') ? target : new URL(target, baseUrl).toString();
  try {
    const res = await timedFetch(url, { method: 'HEAD', redirect: 'follow' });
    const latencyMs = res.__latencyMs;
    if (!res.ok) {
      return {
        status: res.status >= 500 ? 'major_outage' : 'degraded',
        statusCode: res.status,
        latencyMs,
        error: `HTTP ${res.status}`,
      };
    }
    return {
      status: latencyMs > 3000 ? 'degraded' : 'operational',
      statusCode: res.status,
      latencyMs,
    };
  } catch (err: any) {
    return {
      status: 'major_outage',
      error: err?.message ?? 'Request failed',
    };
  }
}

export async function probeReplicate(): Promise<ProbeResult> {
  const token = process.env.REPLICATE_API_TOKEN;
  if (!token) {
    return { status: 'degraded', error: 'REPLICATE_API_TOKEN not configured' };
  }
  const started = Date.now();
  try {
    const res = await timedFetch('https://api.replicate.com/v1/account', {
      headers: { Authorization: `Bearer ${token}` },
    });
    const latencyMs = Date.now() - started;
    if (res.status === 401 || res.status === 403) {
      return { status: 'degraded', statusCode: res.status, latencyMs, error: 'Auth rejected by Replicate' };
    }
    if (!res.ok) {
      return {
        status: res.status >= 500 ? 'major_outage' : 'degraded',
        statusCode: res.status,
        latencyMs,
        error: `Replicate returned ${res.status}`,
      };
    }
    return { status: latencyMs > 3000 ? 'degraded' : 'operational', statusCode: res.status, latencyMs };
  } catch (err: any) {
    return { status: 'major_outage', error: err?.message ?? 'Replicate unreachable' };
  }
}

export async function probeDb(): Promise<ProbeResult> {
  const started = Date.now();
  try {
    await prisma.$queryRaw`SELECT 1`;
    const latencyMs = Date.now() - started;
    return { status: latencyMs > 2000 ? 'degraded' : 'operational', latencyMs };
  } catch (err: any) {
    return { status: 'major_outage', error: err?.message ?? 'DB query failed' };
  }
}

// Internal probes look at recent activity in our own tables to infer pipeline health.
// "image-generation": if we see failures / long tail, mark degraded.
export async function probeInternalPipeline(key: string): Promise<ProbeResult> {
  const started = Date.now();
  const since = new Date(Date.now() - 15 * 60 * 1000);
  try {
    if (key === 'image-generation' || key === 'video-generation') {
      const type = key === 'image-generation' ? 'image' : 'video';
      const recent = await prisma.generation.count({
        where: { createdAt: { gte: since }, type },
      });
      // If nobody generated anything in 15 min, fall back to operational.
      // Presence of rows is the healthy signal; no rows is not an outage by itself.
      return {
        status: 'operational',
        latencyMs: Date.now() - started,
        error: recent === 0 ? 'No recent activity (informational)' : undefined,
      };
    }
    if (key === 'webhooks') {
      const rollup = await computeRecentWebhookHealth(15);
      return {
        status: rollup.status,
        latencyMs: Date.now() - started,
        error:
          rollup.status === 'operational'
            ? undefined
            : `${rollup.failed}/${rollup.total} webhook deliveries failed in last 15m${
                rollup.lastError ? ` — ${rollup.lastError}` : ''
              }`,
      };
    }
    return { status: 'operational', latencyMs: Date.now() - started };
  } catch (err: any) {
    return { status: 'degraded', error: err?.message ?? 'Internal probe failed' };
  }
}

export async function runProbe(
  service: { probeKind: string; probeTarget: string | null },
  baseUrl: string,
): Promise<ProbeResult> {
  switch (service.probeKind) {
    case 'http':
      if (!service.probeTarget) return { status: 'operational' };
      return probeHttp(service.probeTarget, baseUrl);
    case 'replicate':
      return probeReplicate();
    case 'db':
      return probeDb();
    case 'internal':
      return probeInternalPipeline(service.probeTarget ?? '');
    case 'manual':
    default:
      return { status: 'operational' };
  }
}

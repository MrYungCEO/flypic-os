/**
 * Client-safe model → provider map. Mirrors the server routing in
 * `job-source.ts` / `ai-generation.ts` / `api/video`: which provider key a
 * model actually runs on. No server-only imports, no secrets.
 */

import { PROVIDER_CATALOG, isProviderId, type ProviderId } from './providers';

export type ModelKind = 'image' | 'text' | 'video' | 'upscale' | 'audio';

export interface ModelRef {
  modelId?: string | null;
  /** Raw AiModel.provider string, when known */
  provider?: string | null;
  /** AiModel.type — decides the default provider. Defaults to 'image'. */
  type?: ModelKind | string | null;
}

/** Providers with no bring-your-own-key option — unavailable under pure BYOK. */
const PLATFORM_ONLY = new Set(['atlas-cloud', 'atlas_cloud', 'local', 'comfyui']);

/** Provider a kind of job is sent to unless the model routes natively. */
const DEFAULT_PROVIDER: Record<ModelKind, ProviderId> = {
  image: 'openrouter',
  text: 'openrouter',
  video: 'replicate',
  upscale: 'replicate',
  audio: 'elevenlabs',
};

/** Providers called directly when the model's row says so. */
const NATIVE_PROVIDERS: ProviderId[] = ['higgsfield'];

function toKind(type: ModelRef['type']): ModelKind {
  return type && type in DEFAULT_PROVIDER ? (type as ModelKind) : 'image';
}

/**
 * The catalog provider whose key this model runs on, or null when the model
 * has no bring-your-own-key option (it cannot run — there are no credits).
 */
export function providerForModel(model: ModelRef): ProviderId | null {
  const raw = (model.provider || '').toLowerCase();
  if (PLATFORM_ONLY.has(raw)) return null;

  if (model.modelId?.startsWith('higgsfield/')) return 'higgsfield';

  const normalized = raw.replace(/-/g, '_');
  const mapped = normalized === 'google' ? 'gemini' : normalized;
  if (isProviderId(mapped) && NATIVE_PROVIDERS.includes(mapped)) return mapped;

  return DEFAULT_PROVIDER[toKind(model.type)];
}

/** A key for `provider` — or the provider it aliases — satisfies it. */
export function providerKeyCandidates(provider: ProviderId): ProviderId[] {
  const alias = PROVIDER_CATALOG[provider].aliasOf;
  return alias ? [provider, alias] : [provider];
}

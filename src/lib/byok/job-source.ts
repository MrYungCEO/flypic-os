/**
 * Work out, before a job runs, which provider it will hit and whose key will
 * run it. Pure BYOK: routes refuse the job (`provider_setup_required`) unless
 * `source === 'byok'`.
 */

import { resolveProviderKey, toProviderId, type KeySource, type ResolvedKey } from './resolve';
import type { ProviderId } from './providers';

export interface JobKeyInfo {
  /** Catalog provider the model routes to, or null for non-BYOK providers (e.g. atlas-cloud) */
  provider: ProviderId | null;
  /** Raw AiModel.provider string */
  rawProvider: string;
  source: KeySource;
}

/**
 * @param defaultProvider provider the path sends a model to unless the model's
 *        AiModel.provider is one of `nativeProviders` (image/text default to
 *        OpenRouter — even for rows tagged google/openai/replicate, which
 *        generateContent still sends through OpenRouter).
 * @param nativeProviders providers this path calls directly when the model's
 *        row says so (e.g. generate → higgsfield, storyboard → replicate).
 */
export async function resolveJobKeySource(
  userId: string,
  modelId: string | null | undefined,
  defaultProvider: 'openrouter' | 'replicate' = 'openrouter',
  nativeProviders: ProviderId[] = ['higgsfield']
): Promise<JobKeyInfo> {
  let rawProvider: string = defaultProvider;
  if (modelId && modelId !== 'default') {
    try {
      const { prisma } = await import('@/lib/db');
      const row = await prisma.aiModel.findUnique({ where: { modelId }, select: { provider: true } });
      if (row?.provider) rawProvider = row.provider;
    } catch {
      /* fall back to the default provider */
    }
    // Higgsfield models route natively even without an AiModel row.
    if (rawProvider === defaultProvider && modelId.startsWith('higgsfield/')) rawProvider = 'higgsfield';
  }

  if (rawProvider === 'atlas-cloud') {
    // No BYOK support, so under pure BYOK it cannot run for a user.
    return { provider: null, rawProvider, source: 'none' };
  }

  const mapped = toProviderId(rawProvider);
  const provider: ProviderId = mapped && nativeProviders.includes(mapped) ? mapped : defaultProvider;
  const resolved: ResolvedKey = await resolveProviderKey(userId, provider);
  return { provider, rawProvider, source: resolved.source };
}

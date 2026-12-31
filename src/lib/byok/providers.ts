/**
 * BYOK provider catalog — one entry per AI provider a user can connect.
 *
 * `envVar` is the platform-held fallback key. `validate(key)` makes a cheap,
 * free authenticated call where the provider offers one; otherwise it is a
 * documented format-only stub (`live: false`) so the UI can say "saved — we'll
 * know for sure on your first generation".
 *
 * This file has no server-only imports so the metadata can be shared.
 */

export type ProviderId =
  | 'openrouter'
  | 'replicate'
  | 'gemini'
  | 'elevenlabs'
  | 'fal'
  | 'flux'
  | 'kling'
  | 'runway'
  | 'veo'
  | 'hedra'
  | 'nano_banana'
  | 'higgsfield';

export interface ValidationResult {
  ok: boolean;
  /** true = confirmed by a live provider call; false = format check only */
  live: boolean;
  message: string;
  /** Why it failed: provider said no, we couldn't reach it, or the format is off */
  reason?: 'rejected' | 'unreachable' | 'format';
}

export interface ProviderCatalogEntry {
  id: ProviderId;
  name: string;
  /** Platform fallback env var */
  envVar: string;
  /** Plain-language "what this powers" */
  powers: string;
  /** Where the user gets a key */
  getKeyUrl: string;
  /** Expected key prefix, when the provider has one */
  prefix?: string;
  /** Human format hint shown under the paste field */
  formatHint: string;
  /**
   * When the user has no key for this provider, also accept their key for
   * this one (same underlying credential, e.g. Veo / Nano Banana use a
   * Google Gemini key).
   */
  aliasOf?: ProviderId;
  /** Shown in the "recommended minimal setup" callout */
  recommended?: boolean;
  /** Needs the `premiumProviders` / `higgsfield` plan feature to use */
  premium?: boolean;
  validate: (key: string) => Promise<ValidationResult>;
}

const VALIDATE_TIMEOUT_MS = 10_000;

/** Run an authenticated GET and map the status to a ValidationResult. */
async function liveCheck(url: string, headers: Record<string, string>, providerName: string): Promise<ValidationResult> {
  try {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(VALIDATE_TIMEOUT_MS) });
    if (res.ok) return { ok: true, live: true, message: `Connected — your ${providerName} key works.` };
    if (res.status === 401 || res.status === 403) {
      return { ok: false, live: true, reason: 'rejected', message: `${providerName} rejected this key. Double-check you copied the whole thing.` };
    }
    return { ok: false, live: true, reason: 'unreachable', message: `${providerName} returned an unexpected response (${res.status}). Try again in a moment.` };
  } catch {
    return { ok: false, live: true, reason: 'unreachable', message: `Couldn't reach ${providerName} to test the key. Try again in a moment.` };
  }
}

/** Format-only check for providers with no free verification endpoint. */
function formatCheck(key: string, providerName: string, opts: { prefix?: string; minLength?: number; pattern?: RegExp } = {}): ValidationResult {
  const min = opts.minLength ?? 16;
  if (key.length < min || /\s/.test(key)) {
    return { ok: false, live: false, reason: 'format', message: `That doesn't look like a ${providerName} key — it's too short or contains spaces.` };
  }
  if (opts.prefix && !key.startsWith(opts.prefix)) {
    return { ok: false, live: false, reason: 'format', message: `${providerName} keys usually start with "${opts.prefix}".` };
  }
  if (opts.pattern && !opts.pattern.test(key)) {
    return { ok: false, live: false, reason: 'format', message: `That doesn't match the usual ${providerName} key format.` };
  }
  return { ok: true, live: false, message: `Looks right. We'll confirm it on your first ${providerName} generation.` };
}

const geminiValidate = (name: string) => (key: string) =>
  liveCheck(`https://generativelanguage.googleapis.com/v1beta/models?pageSize=1&key=${encodeURIComponent(key)}`, {}, name);

export const PROVIDER_CATALOG: Record<ProviderId, ProviderCatalogEntry> = {
  openrouter: {
    id: 'openrouter',
    name: 'OpenRouter',
    envVar: 'OPENROUTER_API_KEY',
    powers: 'Most image models, prompt enhancing, chat and the design assistant — one key covers the widest range.',
    getKeyUrl: 'https://openrouter.ai/keys',
    prefix: 'sk-or-',
    formatHint: 'Starts with sk-or-',
    recommended: true,
    validate: (key) => liveCheck('https://openrouter.ai/api/v1/key', { Authorization: `Bearer ${key}` }, 'OpenRouter'),
  },
  replicate: {
    id: 'replicate',
    name: 'Replicate',
    envVar: 'REPLICATE_API_TOKEN',
    powers: 'Video generation, upscaling, background removal and motion transfer.',
    getKeyUrl: 'https://replicate.com/account/api-tokens',
    prefix: 'r8_',
    formatHint: 'Starts with r8_',
    recommended: true,
    validate: (key) => liveCheck('https://api.replicate.com/v1/account', { Authorization: `Bearer ${key}` }, 'Replicate'),
  },
  gemini: {
    id: 'gemini',
    name: 'Google Gemini',
    envVar: 'GEMINI_API_KEY',
    powers: 'Google image editing and the design assistant\'s vision features.',
    getKeyUrl: 'https://aistudio.google.com/app/apikey',
    prefix: 'AIza',
    formatHint: 'Starts with AIza',
    validate: geminiValidate('Google Gemini'),
  },
  elevenlabs: {
    id: 'elevenlabs',
    name: 'ElevenLabs',
    envVar: 'ELEVENLABS_API_KEY',
    powers: 'Voiceovers and text-to-speech.',
    getKeyUrl: 'https://elevenlabs.io/app/settings/api-keys',
    formatHint: 'A long string, often starting with sk_',
    validate: (key) => liveCheck('https://api.elevenlabs.io/v1/user', { 'xi-api-key': key }, 'ElevenLabs'),
  },
  fal: {
    id: 'fal',
    name: 'fal.ai',
    envVar: 'FAL_KEY',
    powers: 'Fast background removal.',
    getKeyUrl: 'https://fal.ai/dashboard/keys',
    formatHint: 'Two parts joined by a colon (id:secret)',
    // fal has no free "whoami" endpoint — format check only.
    validate: async (key) => formatCheck(key, 'fal.ai', { minLength: 20 }),
  },
  flux: {
    id: 'flux',
    name: 'FLUX (Black Forest Labs)',
    envVar: 'FLUX_API_KEY',
    powers: 'FLUX image models direct from Black Forest Labs.',
    getKeyUrl: 'https://dashboard.bfl.ai/keys',
    formatHint: 'A long key from your BFL dashboard',
    // BFL has no free verification endpoint — format check only.
    validate: async (key) => formatCheck(key, 'FLUX'),
  },
  kling: {
    id: 'kling',
    name: 'Kling',
    envVar: 'KLING_API_KEY',
    powers: 'Kling video models direct from Kuaishou.',
    getKeyUrl: 'https://app.klingai.com/global/dev/api-key',
    formatHint: 'Your Kling access key',
    premium: true,
    // Kling auth is a signed JWT built from access+secret; no free check.
    validate: async (key) => formatCheck(key, 'Kling'),
  },
  runway: {
    id: 'runway',
    name: 'Runway',
    envVar: 'RUNWAY_API_KEY',
    powers: 'Runway Gen video models.',
    getKeyUrl: 'https://dev.runwayml.com/',
    prefix: 'key_',
    formatHint: 'Starts with key_',
    premium: true,
    // Runway's org endpoint requires a pinned version header that changes; format check only.
    validate: async (key) => formatCheck(key, 'Runway', { prefix: 'key_' }),
  },
  veo: {
    id: 'veo',
    name: 'Google Veo',
    envVar: 'VEO_API_KEY',
    powers: 'Google Veo video. Uses a Google Gemini key — if you already added Gemini you can skip this.',
    getKeyUrl: 'https://aistudio.google.com/app/apikey',
    prefix: 'AIza',
    formatHint: 'Starts with AIza (same as your Gemini key)',
    aliasOf: 'gemini',
    premium: true,
    validate: geminiValidate('Google Veo'),
  },
  hedra: {
    id: 'hedra',
    name: 'Hedra',
    envVar: 'HEDRA_API_KEY',
    powers: 'Talking-character and lip-sync video.',
    getKeyUrl: 'https://www.hedra.com/api-profile',
    formatHint: 'Your Hedra API key',
    premium: true,
    // No free verification endpoint documented — format check only.
    validate: async (key) => formatCheck(key, 'Hedra'),
  },
  nano_banana: {
    id: 'nano_banana',
    name: 'Nano Banana',
    envVar: 'GEMINI_API_KEY',
    powers: 'Google\'s Nano Banana image model. Uses a Google Gemini key — if you already added Gemini you can skip this.',
    getKeyUrl: 'https://aistudio.google.com/app/apikey',
    prefix: 'AIza',
    formatHint: 'Starts with AIza (same as your Gemini key)',
    aliasOf: 'gemini',
    validate: geminiValidate('Nano Banana'),
  },
  higgsfield: {
    id: 'higgsfield',
    name: 'Higgsfield',
    envVar: 'HIGGSFIELD_API_KEY',
    powers: 'Every Higgsfield image and video model your key unlocks (Soul, Kling, Minimax Hailuo, Qwen and more).',
    getKeyUrl: 'https://console.higgsfield.ai',
    formatHint: '<key_id>:<key_secret> — your API key ID and secret joined by a colon',
    premium: true,
    // VERIFY: Higgsfield has no documented free "whoami" endpoint, so this is
    // a format check only (expects "<key_id>:<key_secret>").
    validate: async (key) => formatCheck(key, 'Higgsfield', { minLength: 20, pattern: /^[^:\s]+:[^:\s]+$/ }),
  },
};

export const PROVIDER_IDS = Object.keys(PROVIDER_CATALOG) as ProviderId[];

export function isProviderId(value: unknown): value is ProviderId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(PROVIDER_CATALOG, value);
}

export function getProviderEntry(id: ProviderId): ProviderCatalogEntry {
  return PROVIDER_CATALOG[id];
}

/** Catalog metadata safe to send to the browser (no functions). */
export function publicCatalog() {
  return PROVIDER_IDS.map((id) => {
    const { validate: _validate, envVar: _envVar, ...meta } = PROVIDER_CATALOG[id];
    return meta;
  });
}

/**
 * Display helpers for generation metadata (feed cards + focus-view inspector).
 *
 * Pure and client-safe: no prisma, no server imports. The history API attaches
 * the catalog name (AiModel.name) when it has one; everything here is the
 * fallback that turns a raw model id into something a person can read.
 */

export interface GenerationMeta {
  /** Raw model id as stored on Generation.model, e.g. "higgsfield/soul". */
  model?: string | null;
  /** Catalog display name (AiModel.name), when the server found one. */
  modelName?: string | null;
  /** Catalog provider (AiModel.provider), when the server found one. */
  modelProvider?: string | null;
  aspectRatio?: string | null;
  width?: number | null;
  height?: number | null;
  /** "standard" | "hd" | "ultra" */
  quality?: string | null;
  /** Generation time in ms (Generation.duration — NOT playback length). */
  generationMs?: number | null;
  creditsUsed?: number | null;
  /** "byok" | "platform" */
  keySource?: string | null;
  seed?: string | number | null;
  /** e.g. "reference", "edit", "text-to-video" */
  mode?: string | null;
  /** Reference / source image URLs, when known. */
  references?: string[];
  status?: 'completed' | 'processing' | 'failed' | null;
  /** Video playback length in seconds, when known up front. */
  playbackSec?: number | null;
  fps?: number | null;
}

export interface ModelDescription {
  name: string;
  provider: string;
  /** Short task hint from the id path, e.g. "Reference to video". */
  task?: string;
}

const PROVIDER_LABELS: Record<string, string> = {
  openrouter: 'OpenRouter',
  replicate: 'Replicate',
  google: 'Google',
  higgsfield: 'Higgsfield',
  local: 'Local GPU',
  fal: 'fal.ai',
  openai: 'OpenAI',
  xai: 'xAI',
  bytedance: 'ByteDance',
  'bytedance-seed': 'ByteDance',
  'black-forest-labs': 'Black Forest Labs',
  kwaivgi: 'Kling',
  minimax: 'MiniMax',
  alibaba: 'Alibaba',
  ideogram: 'Ideogram',
  studio: 'FlyPic Studio',
};

/** Word-level fixes applied after title-casing a slug. */
const WORD_FIXES: Record<string, string> = {
  gpt: 'GPT', sdxl: 'SDXL', xl: 'XL', hd: 'HD', ai: 'AI', ugc: 'UGC', '3d': '3D',
  minimax: 'MiniMax', seedream: 'Seedream', seedance: 'Seedance', kling: 'Kling',
  veo: 'Veo', wan: 'Wan', qwen: 'Qwen', flux: 'FLUX', krea2: 'Krea 2', h3: 'H3',
  i2v: 'I2V', t2v: 'T2V', r2v: 'R2V', v3: 'V3', pro: 'Pro', grok: 'Grok',
};

export function providerLabel(raw?: string | null): string {
  if (!raw) return '';
  const key = raw.toLowerCase();
  return PROVIDER_LABELS[key] ?? titleCase(raw);
}

function titleCase(slug: string): string {
  return slug
    .replace(/[_]+/g, ' ')
    .split(/[\s-]+/)
    .filter(Boolean)
    .map((w) => {
      const lower = w.toLowerCase();
      if (WORD_FIXES[lower]) return WORD_FIXES[lower];
      if (/^v?\d/.test(lower)) return lower.startsWith('v') ? 'v' + lower.slice(1) : lower;
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

/** "Google: Nano Banana Pro (Gemini 3 Pro Image Preview)" → "Nano Banana Pro" */
function cleanCatalogName(name: string): string {
  return name
    .replace(/^[A-Za-z0-9 .-]+:\s+/, '')
    .replace(/\s*\([^)]*\)\s*$/, '')
    .trim();
}

export function describeModel(
  model?: string | null,
  catalogName?: string | null,
  catalogProvider?: string | null,
): ModelDescription | null {
  if (!model && !catalogName) return null;
  const id = (model || '').trim();

  if (id === 'studio-upload') return { name: 'Upload', provider: 'FlyPic Studio' };
  if (id === 'video-trim') return { name: 'Trimmed clip', provider: 'FlyPic' };

  // Higgsfield catalog paths: "higgsfield/path:/alibaba/wan-3.0/reference-to-video"
  const hfPath = id.match(/^higgsfield\/path:\/?(.+)$/);
  if (hfPath) {
    const parts = hfPath[1].split('/').filter(Boolean);
    const vendor = parts[0];
    const modelSlug = parts[1] ?? parts[0];
    const task = parts.slice(2).join(' ');
    // "ideogram/v4.0" → "Ideogram v4.0" (a bare version needs the vendor name)
    const slugName = /^v?\d/i.test(modelSlug) && vendor && modelSlug !== vendor
      ? `${providerLabel(vendor)} ${titleCase(modelSlug)}`
      : titleCase(modelSlug);
    return {
      name: catalogName ? cleanCatalogName(catalogName) : slugName,
      provider: `Higgsfield${vendor ? ` · ${providerLabel(vendor)}` : ''}`,
      task: task ? sentenceCase(task) : undefined,
    };
  }

  const slash = id.indexOf('/');
  const vendor = slash > 0 ? id.slice(0, slash) : '';
  const slug = slash > 0 ? id.slice(slash + 1) : id;

  const name = catalogName && catalogName !== id
    ? cleanCatalogName(catalogName)
    : titleCase(slug.replace(/-(preview)$/i, ''));

  // Prefer the vendor in the id ("google", "local") over a transport name
  // ("openrouter"), but show the transport when it is the only signal.
  let provider = vendor ? providerLabel(vendor) : providerLabel(catalogProvider);
  if (vendor === 'local') provider = 'Local GPU';
  else if (catalogProvider && vendor && catalogProvider.toLowerCase() !== vendor.toLowerCase()) {
    provider = `${providerLabel(vendor)} · via ${providerLabel(catalogProvider)}`;
  }
  return { name, provider: provider || 'FlyPic' };
}

function sentenceCase(slug: string): string {
  const s = slug.replace(/[-_]+/g, ' ').trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** 912806 → "15m 13s", 5914 → "5.9s" */
export function formatTook(ms?: number | null): string | null {
  if (ms == null || !Number.isFinite(ms) || ms <= 0) return null;
  const s = ms / 1000;
  if (s < 10) return `${s.toFixed(1)}s`;
  if (s < 60) return `${Math.round(s)}s`;
  const m = Math.floor(s / 60);
  const rem = Math.round(s % 60);
  if (m < 60) return rem ? `${m}m ${rem}s` : `${m}m`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

/** Playback length: 5.04 → "0:05", 75 → "1:15" */
export function formatPlayback(sec?: number | null): string | null {
  if (sec == null || !Number.isFinite(sec) || sec <= 0) return null;
  const total = Math.round(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatRelativeTime(input: string | number | Date, now = Date.now()): string {
  const t = new Date(input).getTime();
  if (!Number.isFinite(t)) return '';
  const diff = Math.max(0, now - t) / 1000;
  if (diff < 45) return 'just now';
  if (diff < 3600) return `${Math.round(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.round(diff / 3600)}h ago`;
  if (diff < 86400 * 7) return `${Math.round(diff / 86400)}d ago`;
  return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function formatAbsoluteTime(input: string | number | Date): string {
  const d = new Date(input);
  if (!Number.isFinite(d.getTime())) return '';
  return d.toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

/** 3840×2160 → "4K", 1920×1080 → "1080p", 672×384 → "384p" */
export function resolutionLabel(width?: number | null, height?: number | null): string | null {
  if (!width || !height) return null;
  const short = Math.min(width, height);
  const long = Math.max(width, height);
  if (long >= 3800) return '4K';
  if (long >= 2500) return '2.5K';
  if ([480, 540, 720, 1080, 1440].includes(short)) return `${short}p`;
  if (long >= 1900) return '2K';
  return `${short}p`;
}

function gcd(a: number, b: number): number {
  return b ? gcd(b, a % b) : a;
}

/** Aspect ratio from stored value, else reduced from pixel dims. */
export function aspectLabel(aspectRatio?: string | null, width?: number | null, height?: number | null): string | null {
  if (aspectRatio && /^\d+(\.\d+)?:\d+(\.\d+)?$/.test(aspectRatio)) return aspectRatio;
  if (!width || !height) return aspectRatio || null;
  const g = gcd(width, height);
  const w = width / g;
  const h = height / g;
  if (w <= 32 && h <= 32) return `${w}:${h}`;
  const r = width / height;
  const known: Array<[string, number]> = [['1:1', 1], ['16:9', 16 / 9], ['9:16', 9 / 16], ['4:3', 4 / 3], ['3:4', 3 / 4], ['3:2', 1.5], ['2:3', 2 / 3], ['21:9', 21 / 9], ['4:5', 0.8]];
  const best = known.reduce((a, b) => (Math.abs(b[1] - r) < Math.abs(a[1] - r) ? b : a));
  return `≈${best[0]}`;
}

export function qualityLabel(q?: string | null): string | null {
  if (!q) return null;
  const k = q.toLowerCase();
  if (k === 'hd') return 'HD';
  if (k === 'ultra') return 'Ultra';
  if (k === 'standard') return 'Standard';
  return titleCase(q);
}

/** CSS aspect-ratio value for a tile, or undefined when unknown. */
export function cssAspect(width?: number | null, height?: number | null, aspectRatio?: string | null): string | undefined {
  if (width && height) return `${width} / ${height}`;
  if (aspectRatio && /^\d+(\.\d+)?:\d+(\.\d+)?$/.test(aspectRatio)) return aspectRatio.replace(':', ' / ');
  return undefined;
}

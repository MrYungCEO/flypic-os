/**
 * FlyPic Desktop release metadata safe to ship to the browser.
 * Free & open-source local-first desktop app (Apache-2.0); installer manifest
 * and presigned downloads are served via GET /api/desktop/downloads and
 * GET /api/desktop/download/<file>. Bump DESKTOP_VERSION for a new release.
 */

export const DESKTOP_VERSION = '0.1.0-beta.2';
export const DESKTOP_CHANNEL = 'beta' as const;
export const DESKTOP_DOWNLOAD_PATH = '/download';
export const DESKTOP_DOWNLOADS_API = '/api/desktop/downloads';
/** GET <this>/<fileName> → short-lived presigned URL (302, or JSON with ?format=json). */
export const DESKTOP_FILE_API = '/api/desktop/download';

export type DesktopPlatform = 'linux' | 'windows' | 'macos';

export const DESKTOP_PLATFORMS: { id: DesktopPlatform; name: string; requirement: string }[] = [
  { id: 'windows', name: 'Windows', requirement: 'Windows 10 / 11 · x64' },
  { id: 'linux', name: 'Linux', requirement: 'x86_64 · Ubuntu 22.04+ or similar' },
  { id: 'macos', name: 'macOS', requirement: 'macOS 13+ · Apple Silicon (arm64)' },
];

/** Best-guess platform from a user agent; null when unknown/mobile. */
export function detectDesktopPlatform(userAgent: string): DesktopPlatform | null {
  const ua = userAgent.toLowerCase();
  if (/android|iphone|ipad|ipod|mobile/.test(ua)) return null;
  if (ua.includes('windows')) return 'windows';
  if (ua.includes('mac os') || ua.includes('macintosh')) return 'macos';
  if (ua.includes('linux') || ua.includes('x11')) return 'linux';
  return null;
}

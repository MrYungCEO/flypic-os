/**
 * FlyPic Desktop installer manifest — SERVER ONLY.
 *
 * FlyPic Desktop is free & open-source (Apache-2.0) and available to Free and
 * guest users with zero account or Pro paywall. Installers are served via
 * short-lived presigned URLs from GET /api/desktop/download/<fileName> (backed
 * by DESKTOP_RELEASES_BUCKET) and match the CI artifacts built by
 * `.github/workflows/desktop-release.yml` (Linux AppImage/.deb/.tar.gz,
 * Windows x64 NSIS .exe, macOS arm64 .dmg).
 *
 * Never import this from a client component; client-safe metadata lives in
 * ./desktop-release.
 */

import { DESKTOP_CHANNEL, DESKTOP_FILE_API, DESKTOP_VERSION, type DesktopPlatform } from './desktop-release';

export { DESKTOP_CHANNEL, DESKTOP_VERSION, DESKTOP_PLATFORMS, detectDesktopPlatform, type DesktopPlatform } from './desktop-release';

/** Releases bucket holding the installers. */
export const DESKTOP_RELEASES_BUCKET = process.env.DESKTOP_RELEASES_BUCKET || 'flypic-desktop-releases';
/** Object-key folder for the current release. */
export const DESKTOP_RELEASE_PREFIX = `desktop/${DESKTOP_CHANNEL}/${DESKTOP_VERSION}`;
/** Presigned download URLs expire after this many seconds. */
export const DESKTOP_URL_TTL_SEC = 600;

export const DESKTOP_CHECKSUMS_FILE = 'SHA256SUMS.txt';

/** Same-origin download route for one release file (never exposes raw storage URLs). */
export function desktopFileRoute(fileName: string): string {
  return `${DESKTOP_FILE_API}/${encodeURIComponent(fileName)}`;
}

export const DESKTOP_CHECKSUMS_URL = desktopFileRoute(DESKTOP_CHECKSUMS_FILE);

export interface DesktopDownload {
  id: string;
  platform: DesktopPlatform;
  /** Button label, e.g. "AppImage". */
  label: string;
  /** Same-origin route (/api/desktop/download/<file>); null while a build isn't published. */
  url: string | null;
  fileName: string | null;
  sizeMb: number | null;
  sha256: string | null;
  /** One-line install note shown under the button. */
  note: string;
  recommended?: boolean;
}

function file(name: string) {
  return { fileName: name, url: desktopFileRoute(name) };
}

export const DESKTOP_DOWNLOADS: DesktopDownload[] = [
  {
    id: 'linux-appimage',
    platform: 'linux',
    label: 'AppImage',
    ...file(`FlyPic-${DESKTOP_VERSION}-linux-x86_64.AppImage`),
    sizeMb: 125,
    sha256: 'a07d77a2c95c116d714560624ac28ddb9444c4772a778d2952bd34b0a2a4cde5',
    note: 'chmod +x the file, then double-click it. Runs on Ubuntu 22.04 / 24.04 as-is (no libfuse2 needed).',
    recommended: true,
  },
  {
    id: 'linux-deb',
    platform: 'linux',
    label: '.deb (Debian / Ubuntu)',
    ...file(`FlyPic-${DESKTOP_VERSION}-linux-amd64.deb`),
    sizeMb: 101,
    sha256: '5c7c64396ebac964cfbcbcfdcf7d32573da13c622fa693d409aff37b988809b8',
    note: 'sudo apt install ./FlyPic-*-linux-amd64.deb — then open FlyPic from your app menu.',
  },
  {
    id: 'linux-tar',
    platform: 'linux',
    label: '.tar.gz',
    ...file(`FlyPic-${DESKTOP_VERSION}-linux-x64.tar.gz`),
    sizeMb: 144,
    sha256: '7628f9351c519aafd099deb684374a005d3bf74ed8b72d56f000c76f1d38373e',
    note: 'Extract anywhere and run ./flypic inside the folder.',
  },
  {
    id: 'windows-exe',
    platform: 'windows',
    label: 'Installer (.exe)',
    ...file(`FlyPic-${DESKTOP_VERSION}-win-x64.exe`),
    sizeMb: 115,
    sha256: 'e1a2e61810910bb23ecad23546adc3bb325afe027fa54e593720429cd1a3bd5b',
    note: 'Windows 10 / 11 (x64) NSIS installer. Unsigned beta builds may show a SmartScreen prompt.',
    recommended: true,
  },
  {
    id: 'macos-dmg',
    platform: 'macos',
    label: 'Apple Silicon (.dmg)',
    ...file(`FlyPic-${DESKTOP_VERSION}-mac-arm64.dmg`),
    sizeMb: null,
    sha256: null,
    note: 'Open the .dmg and drag FlyPic to Applications (macOS 13+ Apple Silicon, built via CI).',
    recommended: true,
  },
];

export function downloadsFor(platform: DesktopPlatform): DesktopDownload[] {
  return DESKTOP_DOWNLOADS.filter((d) => d.platform === platform);
}

/** A downloadable file of the current release, or null (unknown names are never presigned). */
export function desktopReleaseFile(fileName: string): { fileName: string; key: string; sha256: string | null } | null {
  if (fileName === DESKTOP_CHECKSUMS_FILE) return { fileName, key: `${DESKTOP_RELEASE_PREFIX}/${fileName}`, sha256: null };
  const entry = DESKTOP_DOWNLOADS.find((d) => d.fileName && d.fileName === fileName);
  return entry?.fileName ? { fileName: entry.fileName, key: `${DESKTOP_RELEASE_PREFIX}/${entry.fileName}`, sha256: entry.sha256 } : null;
}

/**
 * FlyPic Desktop installer download handler logic.
 *
 * FlyPic Desktop is Free & open-source (Apache-2.0): guests (signed out) and
 * Free / Starter / Pro accounts can all fetch the installer manifest and
 * request short-lived presigned download URLs with zero paywall.
 *
 *   GET /api/desktop/downloads          the manifest (labels, sizes, sha256, and
 *                                       same-origin download routes — no raw storage URLs)
 *   GET /api/desktop/download/<file>    allowlist + rate-limit check → a presigned URL
 *                                       valid for DESKTOP_URL_TTL_SEC (302, or JSON with ?format=json)
 *
 * Unknown / traversal file names → 404, too many requests → 429.
 */

import { buildFeatureCheck, featureLockedBody } from '@/lib/plans/guard';
import { getUserPlan, type PlanUser } from '@/lib/plans/features';
import {
  DESKTOP_CHANNEL,
  DESKTOP_CHECKSUMS_URL,
  DESKTOP_DOWNLOADS,
  DESKTOP_RELEASES_BUCKET,
  DESKTOP_URL_TTL_SEC,
  DESKTOP_VERSION,
  desktopReleaseFile,
} from './desktop-downloads';

export type DesktopDownloadsResult = { status: number; body: Record<string, unknown> };

/** Per-caller cap on presigned URLs (each one is a ~100–200 MB download). */
export const DESKTOP_DOWNLOAD_RATE = { limit: 20, windowMs: 60 * 60 * 1000 };

function gate(user: PlanUser | null): DesktopDownloadsResult | null {
  const check = buildFeatureCheck(getUserPlan(user), 'localModels');
  if (!check.allowed) {
    return { status: 402, body: { ...featureLockedBody(check), version: DESKTOP_VERSION } };
  }
  return null;
}

export function desktopDownloadsFor(_userId: string | null, user: PlanUser | null): DesktopDownloadsResult {
  const denied = gate(user);
  if (denied) return denied;
  return {
    status: 200,
    body: { version: DESKTOP_VERSION, channel: DESKTOP_CHANNEL, checksumsUrl: DESKTOP_CHECKSUMS_URL, downloads: DESKTOP_DOWNLOADS },
  };
}

export interface DesktopFileDeps {
  presign: (key: string, opts: { bucket: string; expiresIn: number; downloadName: string }) => Promise<{ url: string; expiresAt: Date }>;
  /** true = allowed */
  rateLimit: (key: string) => boolean;
  logDownload: (event: { userId: string | null; fileName: string; version: string; expiresAt: Date }) => Promise<void> | void;
  /** Optional rate-limit identity for guest (unauthenticated) callers, e.g. IP hash. */
  guestRateKey?: string;
}

export type DesktopFileResult =
  | { status: 200; body: { url: string; expiresAt: string; fileName: string; version: string; sha256: string | null } }
  | DesktopDownloadsResult;

/** Allowlist + rate-limit + presign for one release file (the logic behind /api/desktop/download/<file>). */
export async function desktopFileFor(
  userId: string | null,
  user: PlanUser | null,
  fileName: string,
  deps: DesktopFileDeps,
): Promise<DesktopFileResult> {
  const denied = gate(user);
  if (denied) return denied;
  const file = desktopReleaseFile(fileName);
  if (!file) return { status: 404, body: { error: 'No such FlyPic Desktop file.', code: 'not_found' } };
  const callerKey = userId ?? deps.guestRateKey ?? 'guest';
  if (!deps.rateLimit(`desktop-download:${callerKey}`)) {
    return { status: 429, body: { error: 'Too many downloads — try again in a little while.', code: 'rate_limited' } };
  }
  const { url, expiresAt } = await deps.presign(file.key, {
    bucket: DESKTOP_RELEASES_BUCKET,
    expiresIn: DESKTOP_URL_TTL_SEC,
    downloadName: file.fileName,
  });
  await deps.logDownload({ userId: userId ?? null, fileName: file.fileName, version: DESKTOP_VERSION, expiresAt });
  return {
    status: 200,
    body: { url, expiresAt: expiresAt.toISOString(), fileName: file.fileName, version: DESKTOP_VERSION, sha256: file.sha256 },
  };
}

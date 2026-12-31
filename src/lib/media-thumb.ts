/**
 * Grid thumbnails via the Next.js image optimizer.
 *
 * Feed/gallery tiles used to download the full-resolution original (1–10 MB
 * PNGs) for a ~200px tile. On the HTTP/1.1 media host that saturates the
 * 6-connections-per-host pool, so videos on the same host never got a socket.
 * Routing tile images through /_next/image (resized webp, same-origin) cuts
 * each tile to tens of KB and frees the media host for video.
 *
 * Only hosts listed in next.config.ts `images.remotePatterns` may be
 * optimised; everything else passes through unchanged. Callers should fall
 * back to the original URL if the optimised one fails (RetryImg does).
 */

const OPTIMIZABLE_HOSTS: RegExp[] = [
  /(^|\.)fly\.storage\.tigris\.dev$/i,
  /\.public\.blob\.vercel-storage\.com$/i,
  /^replicate\.delivery$/i,
];

/** Must be one of Next's default deviceSizes/imageSizes. */
export type ThumbWidth = 384 | 640 | 828 | 1080;

export function thumbUrl(src: string, width: ThumbWidth = 640): string {
  if (!src || !/^https:\/\//i.test(src)) return src;
  try {
    const host = new URL(src).hostname;
    if (!OPTIMIZABLE_HOSTS.some((re) => re.test(host))) return src;
  } catch {
    return src;
  }
  // q=75 is the only quality Next 16 allows by default (images.qualities).
  return `/_next/image?url=${encodeURIComponent(src)}&w=${width}&q=75`;
}

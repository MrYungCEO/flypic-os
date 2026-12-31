/**
 * Browser-side direct upload — drop-in for `upload` from `@vercel/blob/client`.
 *
 * Asks `handleUploadUrl` (our `/api/upload/token` route) for a presigned PUT,
 * then sends the file straight to the bucket so large videos never pass
 * through the app server. Must stay free of server-only imports.
 */

export interface UploadOptions {
  /** Kept for call-site parity with `@vercel/blob/client`. */
  access?: 'public';
  handleUploadUrl: string;
  contentType?: string;
}

export interface UploadResult {
  url: string;
  pathname: string;
  contentType: string;
}

export async function upload(pathname: string, file: Blob, options: UploadOptions): Promise<UploadResult> {
  const contentType = options.contentType || file.type || 'application/octet-stream';

  const tokenRes = await fetch(options.handleUploadUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pathname, contentType, size: file.size }),
  });
  if (!tokenRes.ok) {
    const detail = await tokenRes.json().catch(() => null);
    throw new Error(detail?.error || `Failed to start upload (${tokenRes.status})`);
  }
  const presigned = (await tokenRes.json()) as {
    uploadUrl: string;
    headers: Record<string, string>;
    url: string;
    pathname: string;
    contentType: string;
  };

  const putRes = await fetch(presigned.uploadUrl, {
    method: 'PUT',
    headers: presigned.headers,
    body: file,
  });
  if (!putRes.ok) {
    throw new Error(`Upload failed (${putRes.status})`);
  }

  return { url: presigned.url, pathname: presigned.pathname, contentType: presigned.contentType };
}

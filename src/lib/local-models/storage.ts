/**
 * Persist local generation outputs (server-only).
 *
 * Blob mode mirrors the cloud video route (put → public URL) so the history
 * row works on every device; disk mode keeps everything on this machine and
 * serves it through /api/local/media.
 */

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { put } from '@/lib/storage';
import { localOutputDir, localStorageMode } from './config';

const MEDIA_NAME_RE = /^[a-z0-9_-]{6,120}\.(mp4|webm|png|jpg|webp)$/i;

export function isValidMediaName(name: string): boolean {
    return MEDIA_NAME_RE.test(name);
}

export function localMediaPath(name: string): string {
    if (!isValidMediaName(name)) throw new Error('Invalid media name');
    return path.join(localOutputDir(), name);
}

export async function storeLocalOutput(
    data: Buffer,
    opts: { baseName: string; ext: string; contentType: string; userId: string | null },
): Promise<{ url: string; storage: 'blob' | 'disk' }> {
    const name = `${opts.baseName}.${opts.ext}`;
    if (localStorageMode() === 'blob') {
        try {
            const blob = await put(`local/${opts.userId ?? 'anon'}/${name}`, data, {
                access: 'public',
                contentType: opts.contentType,
                addRandomSuffix: true,
            });
            return { url: blob.url, storage: 'blob' };
        } catch (err) {
            console.warn('[local-models] Blob upload failed, keeping the output on disk:', err instanceof Error ? err.message : err);
        }
    }
    await fs.mkdir(localOutputDir(), { recursive: true });
    await fs.writeFile(localMediaPath(name), data);
    return { url: `/api/local/media/${name}`, storage: 'disk' };
}

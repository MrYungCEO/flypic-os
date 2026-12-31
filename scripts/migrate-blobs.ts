/**
 * One-off: copy every object from the Vercel Blob store into the S3 bucket,
 * keeping the same pathname so URLs only differ by origin.
 *
 *   BLOB_READ_WRITE_TOKEN=... S3_ENDPOINT=... S3_BUCKET=... \
 *   S3_ACCESS_KEY_ID=... S3_SECRET_ACCESS_KEY=... S3_PUBLIC_BASE_URL=... \
 *   npx tsx scripts/migrate-blobs.ts [--dry-run] [--prefix showcase/] [--force]
 *
 *   --dry-run   list what would be copied, write nothing
 *   --prefix    only objects under this prefix
 *   --force     re-copy objects that already exist in the bucket
 *
 * Safe to re-run: objects already present with the same size are skipped.
 * Writes blob-migration-map.json (old URL -> new URL) for the DB rewrite
 * step in docs/VERCEL_MIGRATION.md. Never deletes anything from Vercel Blob.
 */

import { writeFileSync } from 'node:fs';
import { put, head, publicUrl, isStorageConfigured, StorageNotFoundError } from '../src/lib/storage';

// The list endpoint the @vercel/blob SDK calls — used directly so the app no
// longer depends on that package.
const BLOB_API_URL = process.env.VERCEL_BLOB_API_URL || 'https://vercel.com/api/blob';
const BLOB_API_VERSION = '12';
const CONCURRENCY = 4;

interface VercelBlob {
  url: string;
  pathname: string;
  size: number;
}

async function listPage(token: string, prefix: string | undefined, cursor: string | undefined) {
  const params = new URLSearchParams({ limit: '1000' });
  if (prefix) params.set('prefix', prefix);
  if (cursor) params.set('cursor', cursor);
  const res = await fetch(`${BLOB_API_URL}?${params}`, {
    headers: { authorization: `Bearer ${token}`, 'x-api-version': BLOB_API_VERSION },
  });
  if (!res.ok) throw new Error(`Vercel Blob list failed: ${res.status} ${await res.text()}`);
  return (await res.json()) as { blobs: VercelBlob[]; cursor?: string; hasMore: boolean };
}

async function alreadyCopied(blob: VercelBlob): Promise<boolean> {
  try {
    return (await head(blob.pathname)).size === blob.size;
  } catch (err) {
    if (err instanceof StorageNotFoundError) return false;
    throw err;
  }
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const force = args.includes('--force');
  const prefix = args.includes('--prefix') ? args[args.indexOf('--prefix') + 1] : undefined;

  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!token) throw new Error('BLOB_READ_WRITE_TOKEN is required');
  if (!isStorageConfigured()) throw new Error('S3_* env vars are required (see docs/VERCEL_MIGRATION.md)');
  if (!process.env.S3_PUBLIC_BASE_URL) throw new Error('S3_PUBLIC_BASE_URL is required to build the URL map');

  const blobs: VercelBlob[] = [];
  let cursor: string | undefined;
  do {
    const page = await listPage(token, prefix, cursor);
    blobs.push(...page.blobs);
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);

  const totalBytes = blobs.reduce((sum, b) => sum + b.size, 0);
  console.log(`Found ${blobs.length} objects (${(totalBytes / 1e9).toFixed(2)} GB)${dryRun ? ' — dry run' : ''}`);

  const map: Record<string, string> = {};
  const failed: string[] = [];
  let copied = 0;
  let skipped = 0;

  const queue = [...blobs];
  const worker = async () => {
    for (let blob = queue.shift(); blob; blob = queue.shift()) {
      map[blob.url] = publicUrl(blob.pathname);
      if (dryRun) continue;
      try {
        if (!force && (await alreadyCopied(blob))) {
          skipped++;
          continue;
        }
        const res = await fetch(blob.url);
        if (!res.ok) throw new Error(`download ${res.status}`);
        await put(blob.pathname, await res.arrayBuffer(), {
          contentType: res.headers.get('content-type') || undefined,
        });
        copied++;
        if (copied % 50 === 0) console.log(`  copied ${copied}/${blobs.length}`);
      } catch (err) {
        failed.push(blob.pathname);
        console.error(`  FAILED ${blob.pathname}: ${(err as Error).message}`);
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  writeFileSync('blob-migration-map.json', JSON.stringify(map, null, 2));
  console.log(`Done. copied=${copied} skipped=${skipped} failed=${failed.length}`);
  console.log('URL map written to blob-migration-map.json');
  if (failed.length) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

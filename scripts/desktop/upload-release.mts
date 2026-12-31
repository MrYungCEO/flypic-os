/**
 * Upload a FlyPic Desktop release to the PRIVATE releases bucket and prove it
 * landed intact and private:
 *
 *   tsx scripts/desktop/upload-release.mts <dir-with-installers> [--archive-public <old-version>]
 *
 * Uploads every installer + SHA256SUMS.txt in <dir> to
 * <DESKTOP_RELEASES_BUCKET>/desktop/<channel>/<DESKTOP_VERSION>/, then for each
 * file: anonymous GET must be 403, a presigned GET is streamed back and its
 * sha256 must match. --archive-public copies desktop/beta/<old-version>/* from
 * the public media bucket into the private bucket first (rollback archive).
 *
 * Credentials: the app's Tigris env (AWS_* / BUCKET_NAME), never printed.
 * Never publishes anything publicly.
 */
import { createHash } from 'node:crypto';
import { createReadStream, readdirSync, statSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { S3Client, PutObjectCommand, GetObjectCommand, CopyObjectCommand, ListObjectsV2Command } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { DESKTOP_RELEASE_PREFIX, DESKTOP_RELEASES_BUCKET, DESKTOP_VERSION } from '../../src/lib/desktop-downloads';

const dir = process.argv[2];
if (!dir) throw new Error('usage: upload-release.mts <dir> [--archive-public <version>]');
const archiveIdx = process.argv.indexOf('--archive-public');
const archiveVersion = archiveIdx > 0 ? process.argv[archiveIdx + 1] : null;

const s3 = new S3Client({ region: process.env.AWS_REGION || 'auto', endpoint: process.env.AWS_ENDPOINT_URL_S3 });
const PUBLIC_BUCKET = process.env.BUCKET_NAME || 'flypic-media';
const TYPES: Record<string, string> = {
  '.AppImage': 'application/vnd.appimage',
  '.deb': 'application/vnd.debian.binary-package',
  '.gz': 'application/gzip',
  '.exe': 'application/x-msdownload',
  '.txt': 'text/plain; charset=utf-8',
};

if (archiveVersion) {
  const prefix = `desktop/beta/${archiveVersion}/`;
  const listed = await s3.send(new ListObjectsV2Command({ Bucket: PUBLIC_BUCKET, Prefix: prefix }));
  for (const o of listed.Contents ?? []) {
    await s3.send(new CopyObjectCommand({ Bucket: DESKTOP_RELEASES_BUCKET, Key: o.Key!, CopySource: `${PUBLIC_BUCKET}/${encodeURIComponent(o.Key!).replace(/%2F/g, '/')}` }));
    console.log(`archived ${o.Key} (${o.Size} B) → ${DESKTOP_RELEASES_BUCKET}`);
  }
}

const sums = new Map(readFileSync(path.join(dir, 'SHA256SUMS.txt'), 'utf8').trim().split('\n').map((l) => {
  const [sum, name] = l.trim().split(/\s+\*?/);
  return [name, sum] as const;
}));
const files = readdirSync(dir).filter((n) => n === 'SHA256SUMS.txt' || (n.includes(DESKTOP_VERSION) && /\.(AppImage|deb|tar\.gz|exe)$/.test(n)));
for (const name of files) {
  const file = path.join(dir, name);
  const key = `${DESKTOP_RELEASE_PREFIX}/${name}`;
  const ext = name.endsWith('.tar.gz') ? '.gz' : path.extname(name);
  await s3.send(new PutObjectCommand({
    Bucket: DESKTOP_RELEASES_BUCKET, Key: key, Body: createReadStream(file), ContentLength: statSync(file).size,
    ContentType: TYPES[ext] ?? 'application/octet-stream',
  }));
  const anon = await fetch(`https://fly.storage.tigris.dev/${DESKTOP_RELEASES_BUCKET}/${key}`, { method: 'HEAD' });
  const anonVhost = await fetch(`https://${DESKTOP_RELEASES_BUCKET}.fly.storage.tigris.dev/${key}`, { method: 'HEAD' });
  const url = await getSignedUrl(s3, new GetObjectCommand({ Bucket: DESKTOP_RELEASES_BUCKET, Key: key }), { expiresIn: 600 });
  const res = await fetch(url);
  const hash = createHash('sha256');
  let size = 0;
  for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) { hash.update(chunk); size += chunk.length; }
  const sha = hash.digest('hex');
  const want = name === 'SHA256SUMS.txt' ? createHash('sha256').update(readFileSync(file)).digest('hex') : sums.get(name);
  const ok = anon.status === 403 && anonVhost.status === 403 && res.status === 200 && size === statSync(file).size && sha === want;
  console.log(`${ok ? 'OK ' : 'BAD'} ${key}  ${size} B  sha256 ${sha}  anon ${anon.status}/${anonVhost.status}  presigned ${res.status}`);
  if (!ok) process.exitCode = 1;
}

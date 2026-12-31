/**
 * Prod check that FlyPic Desktop downloads are locked to Pro:
 *
 *   tsx scripts/desktop/verify-download-lock.mts [https://flypic.ai]
 *
 *   1. the old public beta objects + public beta page → 403/404
 *   2. GET /api/desktop/downloads and /api/desktop/download/<file> signed out → 401
 *   3. each release file in the PRIVATE bucket: anonymous → 403; the URL the route
 *      hands out (presignGet, 10 min, GET-signed) → ranged GET 206 with the expected
 *      total size; a HEAD-signed URL → HEAD 200; a 1-second presign is rejected once
 *      expired.
 *
 * Needs the app's Tigris env (AWS_* ) for step 3; values are never printed.
 */
import { DESKTOP_DOWNLOADS, DESKTOP_CHECKSUMS_FILE, DESKTOP_RELEASES_BUCKET, desktopReleaseFile } from '../../src/lib/desktop-downloads';

process.env.S3_ENDPOINT ??= process.env.AWS_ENDPOINT_URL_S3;
process.env.S3_REGION ??= process.env.AWS_REGION;
process.env.S3_BUCKET ??= process.env.BUCKET_NAME;
process.env.S3_ACCESS_KEY_ID ??= process.env.AWS_ACCESS_KEY_ID;
process.env.S3_SECRET_ACCESS_KEY ??= process.env.AWS_SECRET_ACCESS_KEY;
const { presignGet } = await import('../../src/lib/storage');
const { S3Client, HeadObjectCommand } = await import('@aws-sdk/client-s3');
const { getSignedUrl } = await import('@aws-sdk/s3-request-presigner');
const s3 = new S3Client({
  endpoint: process.env.S3_ENDPOINT, region: process.env.S3_REGION || 'auto', forcePathStyle: true,
  credentials: { accessKeyId: process.env.S3_ACCESS_KEY_ID!, secretAccessKey: process.env.S3_SECRET_ACCESS_KEY! },
  requestChecksumCalculation: 'WHEN_REQUIRED', responseChecksumValidation: 'WHEN_REQUIRED',
});

const site = (process.argv[2] || 'https://flypic.ai').replace(/\/$/, '');
let failed = 0;
const check = (ok: boolean, label: string) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`); if (!ok) failed++; };

const OLD = 'https://flypic-media.fly.storage.tigris.dev/desktop/beta';
for (const p of ['0.1.0-beta.1/FlyPic-0.1.0-beta.1-linux-x86_64.AppImage', '0.1.0-beta.1/FlyPic-0.1.0-beta.1-linux-amd64.deb',
  '0.1.0-beta.1/FlyPic-0.1.0-beta.1-linux-x64.tar.gz', '0.1.0-beta.1/FlyPic-0.1.0-beta.1-win-x64.exe', '0.1.0-beta.1/SHA256SUMS.txt',
  '0.1.0-beta.1/artifacts.json', 'SHA256SUMS.txt', 'index.html', '']) {
  const s = (await fetch(`${OLD}/${p}`, { method: 'HEAD' })).status;
  check(s === 403 || s === 404, `old public ${p || 'desktop/beta/'} → ${s}`);
}

for (const path of ['/api/desktop/downloads', ...DESKTOP_DOWNLOADS.filter((d) => d.url).map((d) => d.url!), `/api/desktop/download/${DESKTOP_CHECKSUMS_FILE}?format=json`]) {
  const r = await fetch(site + path, { redirect: 'manual' });
  const body = await r.text();
  check(r.status === 401 && !/X-Amz|tigris/i.test(body), `signed out ${path} → ${r.status}`);
}

for (const name of [...DESKTOP_DOWNLOADS.filter((d) => d.fileName).map((d) => d.fileName!), DESKTOP_CHECKSUMS_FILE]) {
  const f = desktopReleaseFile(name)!;
  const anon = (await fetch(`https://${DESKTOP_RELEASES_BUCKET}.fly.storage.tigris.dev/${f.key}`, { method: 'HEAD' })).status;
  check(anon === 403, `anonymous private ${f.key} → ${anon}`);
  const entry = DESKTOP_DOWNLOADS.find((d) => d.fileName === name);
  const sizeOk = (size: number) => !entry?.sizeMb || Math.abs(size / 1024 ** 2 - entry.sizeMb) < 1;
  // (a) the exact URL the route hands out (signed for GET): first byte + total size.
  const { url } = await presignGet(f.key, { bucket: DESKTOP_RELEASES_BUCKET, expiresIn: 600, downloadName: name });
  const get = await fetch(url, { headers: { Range: 'bytes=0-0' } });
  await get.arrayBuffer();
  const total = Number((get.headers.get('content-range') || '').split('/')[1] || get.headers.get('content-length'));
  check((get.status === 206 || get.status === 200) && sizeOk(total), `presigned GET (route URL) ${name} → ${get.status} (${total} B, ${get.headers.get('content-disposition')})`);
  // (b) SigV4 signs the method, so HEAD needs a HEAD-signed URL from the same server config.
  const headUrl = await getSignedUrl(s3, new HeadObjectCommand({ Bucket: DESKTOP_RELEASES_BUCKET, Key: f.key }), { expiresIn: 600 });
  const head = await fetch(headUrl, { method: 'HEAD' });
  check(head.status === 200 && sizeOk(Number(head.headers.get('content-length'))), `presigned HEAD ${name} → ${head.status} (${head.headers.get('content-length')} B)`);
}

const short = await presignGet(desktopReleaseFile(DESKTOP_CHECKSUMS_FILE)!.key, { bucket: DESKTOP_RELEASES_BUCKET, expiresIn: 1 });
await new Promise((r) => setTimeout(r, 3000));
const expired = (await fetch(short.url)).status;
check(expired === 403, `expired presigned URL → ${expired}`);

console.log(failed ? `\n${failed} check(s) FAILED` : '\nall checks passed');
process.exitCode = failed ? 1 : 0;

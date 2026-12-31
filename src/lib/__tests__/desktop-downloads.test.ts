import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DESKTOP_CHECKSUMS_URL, DESKTOP_DOWNLOADS, DESKTOP_RELEASES_BUCKET, DESKTOP_URL_TTL_SEC, desktopReleaseFile, downloadsFor } from '../desktop-downloads';
import { DESKTOP_PLATFORMS, DESKTOP_VERSION, detectDesktopPlatform } from '../desktop-release';
import { desktopDownloadsFor, desktopFileFor, type DesktopFileDeps } from '../desktop-downloads-access';
import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

test('every published installer goes through the download route, never a raw storage URL', () => {
  const published = DESKTOP_DOWNLOADS.filter((d) => d.url);
  assert.equal(published.length, 5);
  for (const d of published) {
    assert.equal(d.url, `/api/desktop/download/${encodeURIComponent(d.fileName!)}`, d.id);
    assert.ok(d.fileName!.includes(DESKTOP_VERSION), d.id);
    if (d.sha256 !== null) assert.match(d.sha256, /^[0-9a-f]{64}$/, d.id);
    if (d.sizeMb !== null) assert.ok(d.sizeMb > 0, d.id);
    assert.ok(d.note.length > 0, d.id);
    assert.ok(!/tigris|storage\.dev|X-Amz/i.test(JSON.stringify(d)), d.id);
  }
  assert.equal(DESKTOP_CHECKSUMS_URL, '/api/desktop/download/SHA256SUMS.txt');
});

test('installers live in the releases bucket under desktop/<channel>/<version>/', () => {
  assert.equal(DESKTOP_RELEASES_BUCKET, 'flypic-desktop-releases');
  assert.notEqual(DESKTOP_RELEASES_BUCKET, 'flypic-media', 'never the public media bucket');
  const f = desktopReleaseFile(`FlyPic-${DESKTOP_VERSION}-win-x64.exe`)!;
  assert.equal(f.key, `desktop/beta/${DESKTOP_VERSION}/FlyPic-${DESKTOP_VERSION}-win-x64.exe`);
  const mac = desktopReleaseFile(`FlyPic-${DESKTOP_VERSION}-mac-arm64.dmg`)!;
  assert.equal(mac.key, `desktop/beta/${DESKTOP_VERSION}/FlyPic-${DESKTOP_VERSION}-mac-arm64.dmg`);
  assert.equal(desktopReleaseFile('SHA256SUMS.txt')!.key, `desktop/beta/${DESKTOP_VERSION}/SHA256SUMS.txt`);
  for (const bad of ['../../etc/passwd', 'FlyPic-0.1.0-beta.1-win-x64.exe', '', 'index.html', `desktop/beta/${DESKTOP_VERSION}/SHA256SUMS.txt`]) {
    assert.equal(desktopReleaseFile(bad), null, bad);
  }
});

test('Linux, Windows, and macOS CI installers are all listed cleanly', () => {
  const names = DESKTOP_DOWNLOADS.map((d) => d.fileName).filter(Boolean);
  assert.deepEqual(names, [
    `FlyPic-${DESKTOP_VERSION}-linux-x86_64.AppImage`,
    `FlyPic-${DESKTOP_VERSION}-linux-amd64.deb`,
    `FlyPic-${DESKTOP_VERSION}-linux-x64.tar.gz`,
    `FlyPic-${DESKTOP_VERSION}-win-x64.exe`,
    `FlyPic-${DESKTOP_VERSION}-mac-arm64.dmg`,
  ]);
});

test('macOS has a downloadable arm64 DMG entry matching CI artifacts', () => {
  const mac = downloadsFor('macos');
  assert.equal(mac.length, 1);
  assert.equal(mac[0].id, 'macos-dmg');
  assert.equal(mac[0].fileName, `FlyPic-${DESKTOP_VERSION}-mac-arm64.dmg`);
  assert.equal(mac[0].url, `/api/desktop/download/${encodeURIComponent(`FlyPic-${DESKTOP_VERSION}-mac-arm64.dmg`)}`);
});

test('every platform has at least one entry and ids are unique', () => {
  for (const p of DESKTOP_PLATFORMS) assert.ok(downloadsFor(p.id).length > 0, p.id);
  const ids = DESKTOP_DOWNLOADS.map((d) => d.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('detectDesktopPlatform', () => {
  assert.equal(detectDesktopPlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), 'windows');
  assert.equal(detectDesktopPlatform('Mozilla/5.0 (X11; Linux x86_64)'), 'linux');
  assert.equal(detectDesktopPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'), 'macos');
  assert.equal(detectDesktopPlatform('Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile'), null);
  assert.equal(detectDesktopPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)'), null);
});

test('installer manifest is free for guests (signed out), Free, Starter, Pro and admin users', () => {
  const guest = desktopDownloadsFor(null, null);
  assert.equal(guest.status, 200);
  assert.equal((guest.body.downloads as unknown[]).length, DESKTOP_DOWNLOADS.length);

  for (const subscriptionStatus of ['free', 'starter', 'pro', 'creator', null]) {
    const r = desktopDownloadsFor('u', { subscriptionStatus, role: 'user' });
    assert.equal(r.status, 200, String(subscriptionStatus));
    assert.equal((r.body.downloads as unknown[]).length, DESKTOP_DOWNLOADS.length);
  }
  const admin = desktopDownloadsFor('u', { subscriptionStatus: 'free', role: 'admin' });
  assert.equal(admin.status, 200);
  assert.equal((admin.body.downloads as unknown[]).length, DESKTOP_DOWNLOADS.length);
});

test('client code never imports the URL manifest', () => {
  const root = join(process.cwd(), 'src');
  for (const f of ['components/download/DesktopDownloadPage.tsx', 'components/byok/LocalDesktopModal.tsx', 'components/motion/LocalMotionControls.tsx', 'components/HeroLanding.tsx']) {
    const src = readFileSync(join(root, f), 'utf8');
    assert.ok(!/from '@\/lib\/desktop-downloads'/.test(src), f);
    assert.ok(!src.includes('flypic-media.fly.storage.tigris.dev/desktop'), f);
  }
});

const FREE = { subscriptionStatus: 'free', role: 'user' };
const PRO = { subscriptionStatus: 'pro', role: 'user' };
const EXE = `FlyPic-${DESKTOP_VERSION}-win-x64.exe`;
const DMG = `FlyPic-${DESKTOP_VERSION}-mac-arm64.dmg`;

function fakeDeps(overrides: Partial<DesktopFileDeps> = {}) {
  const calls = { presign: [] as unknown[], logs: [] as unknown[], limits: [] as string[] };
  const deps: DesktopFileDeps = {
    presign: async (key, opts) => {
      calls.presign.push({ key, ...opts });
      return { url: `https://signed.example/${key}?X-Amz-Expires=${opts.expiresIn}`, expiresAt: new Date(Date.now() + opts.expiresIn * 1000) };
    },
    rateLimit: (k) => { calls.limits.push(k); return true; },
    logDownload: (e) => { calls.logs.push(e); },
    ...overrides,
  };
  return { deps, calls };
}

test('download route: signed-out guest → 200 presigned URL (free local-first desktop)', async () => {
  const { deps, calls } = fakeDeps({ guestRateKey: '127.0.0.1' });
  const r = await desktopFileFor(null, null, DMG, deps);
  assert.equal(r.status, 200);
  assert.deepEqual(calls.presign, [{ key: `desktop/beta/${DESKTOP_VERSION}/${DMG}`, bucket: 'flypic-desktop-releases', expiresIn: 600, downloadName: DMG }]);
  assert.deepEqual(calls.limits, ['desktop-download:127.0.0.1']);
  assert.equal(calls.logs.length, 1);
  assert.equal((calls.logs[0] as { userId: string | null }).userId, null);
});

test('download route: Free & Starter users → 200 presigned URL with 10-minute expiry', async () => {
  for (const subscriptionStatus of ['free', 'starter', null]) {
    const { deps, calls } = fakeDeps();
    const r = await desktopFileFor('u1', { subscriptionStatus, role: 'user' }, EXE, deps);
    assert.equal(r.status, 200, String(subscriptionStatus));
    assert.equal(calls.presign.length, 1);
    assert.deepEqual(calls.limits, ['desktop-download:u1']);
  }
});

test('download route: Pro → presigned URL for the releases bucket, 10-minute expiry, logged', async () => {
  const { deps, calls } = fakeDeps();
  const r = await desktopFileFor('u1', PRO, EXE, deps);
  assert.equal(r.status, 200);
  assert.deepEqual(calls.presign, [{ key: `desktop/beta/${DESKTOP_VERSION}/${EXE}`, bucket: 'flypic-desktop-releases', expiresIn: 600, downloadName: EXE }]);
  assert.equal(DESKTOP_URL_TTL_SEC, 600);
  const body = r.body as { url: string; expiresAt: string; fileName: string };
  assert.equal(body.fileName, EXE);
  const ttl = (Date.parse(body.expiresAt) - Date.now()) / 1000;
  assert.ok(ttl > 590 && ttl <= 600, `ttl ${ttl}`);
  assert.equal(calls.logs.length, 1);
  assert.equal((calls.logs[0] as { userId: string | null }).userId, 'u1');
  assert.deepEqual(calls.limits, ['desktop-download:u1']);
});

test('download route: unknown / old-version / traversal file names → 404, never presigned', async () => {
  for (const name of ['FlyPic-0.1.0-beta.1-win-x64.exe', '../x', 'evil.exe']) {
    const { deps, calls } = fakeDeps();
    const r = await desktopFileFor('u1', FREE, name, deps);
    assert.equal(r.status, 404, name);
    assert.equal(calls.presign.length, 0);
  }
});

test('download route: rate limited → 429, nothing presigned', async () => {
  const { deps, calls } = fakeDeps({ rateLimit: () => false });
  const r = await desktopFileFor('u1', FREE, EXE, deps);
  assert.equal(r.status, 429);
  assert.equal(calls.presign.length, 0);
});

test('presigned URL (real SDK, offline): releases bucket, X-Amz-Expires=600, expires — not a public object URL', async () => {
  const s3 = new S3Client({ region: 'auto', endpoint: 'https://fly.storage.tigris.dev', forcePathStyle: true, credentials: { accessKeyId: 'tid_test', secretAccessKey: 'tsec_test' } });
  const signedAt = new Date('2026-10-07T12:00:00Z');
  const url = new URL(await getSignedUrl(s3, new GetObjectCommand({ Bucket: DESKTOP_RELEASES_BUCKET, Key: `desktop/beta/${DESKTOP_VERSION}/${EXE}` }), { expiresIn: DESKTOP_URL_TTL_SEC, signingDate: signedAt }));
  assert.equal(url.pathname, `/flypic-desktop-releases/desktop/beta/${DESKTOP_VERSION}/${EXE}`);
  assert.equal(url.searchParams.get('X-Amz-Expires'), '600');
  assert.ok(url.searchParams.get('X-Amz-Signature'));
  const amzDate = url.searchParams.get('X-Amz-Date')!;
  const issued = Date.parse(`${amzDate.slice(0, 4)}-${amzDate.slice(4, 6)}-${amzDate.slice(6, 8)}T${amzDate.slice(9, 11)}:${amzDate.slice(11, 13)}:${amzDate.slice(13, 15)}Z`);
  assert.equal(issued + 600_000, signedAt.getTime() + 600_000);
  assert.ok(issued + 600_000 < Date.now(), 'a URL signed earlier than 10 minutes ago is expired');
});

test('the download page fetches a fresh link at click time and never renders a storage URL', () => {
  const src = readFileSync(join(process.cwd(), 'src', 'components', 'download', 'DesktopDownloadPage.tsx'), 'utf8');
  assert.ok(src.includes('?format=json'), 'click → JSON presign request');
  assert.ok(src.includes('window.location.assign(body.url)'));
  assert.ok(!/href=\{d\.url\}/.test(src), 'no static installer href');
  assert.ok(!/tigris/i.test(src));
});

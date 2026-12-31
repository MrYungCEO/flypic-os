/**
 * Contract tests for src/lib/storage.ts. The S3 client is mocked — nothing
 * here touches a real bucket. Presigning is pure local signing.
 *
 *   npm run test:storage
 */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import type { S3Client } from '@aws-sdk/client-s3';

process.env.S3_ENDPOINT = 'https://acct.r2.example.com';
process.env.S3_BUCKET = 'flypic-test';
process.env.S3_ACCESS_KEY_ID = 'AKIATESTKEY';
process.env.S3_SECRET_ACCESS_KEY = 'test-secret';
process.env.S3_PUBLIC_BASE_URL = 'https://cdn.example.com/';
delete process.env.S3_OBJECT_ACL;

import * as storage from '../storage';
import { rejectUnauthorizedCron } from '../cron-auth';
// @ts-expect-error — plain .mjs script, no types
import { cronMatches, JOBS, runJob } from '../../../scripts/cron-runner.mjs';

type Sent = { name: string; input: any };
let sent: Sent[] = [];
let respond: (cmd: Sent) => any = () => ({});

beforeEach(() => {
  sent = [];
  respond = () => ({});
  storage.__setStorageClientForTests({
    send: async (command: any) => {
      const call = { name: command.constructor.name, input: command.input };
      sent.push(call);
      return respond(call);
    },
  } as unknown as S3Client);
});

test('put uploads to the bucket and returns the public URL contract', async () => {
  const result = await storage.put('uploads/u1/pic.png', Buffer.from('abc'), { access: 'public' });
  assert.equal(sent[0].name, 'PutObjectCommand');
  assert.equal(sent[0].input.Bucket, 'flypic-test');
  assert.equal(sent[0].input.Key, 'uploads/u1/pic.png');
  assert.equal(sent[0].input.ContentType, 'image/png');
  assert.equal(sent[0].input.ACL, undefined);
  assert.deepEqual(result, {
    url: 'https://cdn.example.com/uploads/u1/pic.png',
    downloadUrl: 'https://cdn.example.com/uploads/u1/pic.png',
    pathname: 'uploads/u1/pic.png',
    contentType: 'image/png',
  });
});

test('put takes content type from a Blob and buffers its bytes', async () => {
  const blob = new Blob(['hello'], { type: 'video/mp4' });
  await storage.put('video-1', blob);
  assert.equal(sent[0].input.ContentType, 'video/mp4');
  assert.equal(Buffer.from(sent[0].input.Body).toString(), 'hello');
});

test('put honours explicit contentType, S3_OBJECT_ACL and addRandomSuffix', async () => {
  process.env.S3_OBJECT_ACL = 'public-read';
  const result = await storage.put('a/b.jpg', 'x', { contentType: 'image/webp', addRandomSuffix: true });
  delete process.env.S3_OBJECT_ACL;
  assert.equal(sent[0].input.ACL, 'public-read');
  assert.equal(sent[0].input.ContentType, 'image/webp');
  assert.match(result.pathname, /^a\/b-[0-9a-f]{12}\.jpg$/);
});

test('keys are normalised and URL-encoded per segment', async () => {
  assert.equal(storage.normalizeKey('/a//../b/./c.png'), 'a/b/c.png');
  assert.throws(() => storage.normalizeKey('../..'));
  const result = await storage.put('motion-transfer/image-1-my photo #1.png', 'x');
  assert.equal(sent[0].input.Key, 'motion-transfer/image-1-my photo #1.png');
  assert.equal(result.url, 'https://cdn.example.com/motion-transfer/image-1-my%20photo%20%231.png');
  assert.equal(storage.keyFromUrl(result.url), 'motion-transfer/image-1-my photo #1.png');
});

test('keyFromUrl accepts bare keys and rejects foreign URLs', () => {
  assert.equal(storage.keyFromUrl('characters/x.png'), 'characters/x.png');
  assert.equal(storage.keyFromUrl('https://cdn.example.com/characters/x.png?v=1'), 'characters/x.png');
  const legacy = 'https://abc.public.blob.vercel-storage.com/characters/x.png';
  assert.equal(storage.keyFromUrl(legacy), null);
  assert.equal(storage.isStorageUrl(legacy), false);
  assert.equal(storage.isStorageUrl('https://cdn.example.com/characters/x.png'), true);
});

test('del resolves URLs to keys and skips legacy Vercel Blob URLs', async () => {
  await storage.del('https://cdn.example.com/assets/f/a.png');
  await storage.del(['assets/f/b.png', 'https://abc.public.blob.vercel-storage.com/old.png']);
  assert.deepEqual(
    sent.map((c) => [c.name, c.input.Key]),
    [
      ['DeleteObjectCommand', 'assets/f/a.png'],
      ['DeleteObjectCommand', 'assets/f/b.png'],
    ]
  );
});

test('head maps metadata and throws StorageNotFoundError on 404', async () => {
  const when = new Date('2026-01-02T03:04:05Z');
  respond = () => ({ ContentLength: 42, ContentType: 'image/png', LastModified: when });
  const meta = await storage.head('https://cdn.example.com/a/b.png');
  assert.equal(sent[0].name, 'HeadObjectCommand');
  assert.deepEqual(meta, {
    url: 'https://cdn.example.com/a/b.png',
    downloadUrl: 'https://cdn.example.com/a/b.png',
    pathname: 'a/b.png',
    size: 42,
    uploadedAt: when,
    contentType: 'image/png',
  });

  respond = () => {
    throw Object.assign(new Error('nope'), { name: 'NotFound', $metadata: { httpStatusCode: 404 } });
  };
  await assert.rejects(storage.head('a/missing.png'), storage.StorageNotFoundError);
});

test('list returns the { blobs, cursor, hasMore } shape', async () => {
  respond = () => ({
    Contents: [{ Key: 'g/one.png', Size: 1, LastModified: new Date(0) }, { Key: 'g/two.mp4', Size: 2 }],
    IsTruncated: true,
    NextContinuationToken: 'next',
  });
  const page = await storage.list({ limit: 50, prefix: 'g/', cursor: 'prev' });
  assert.deepEqual(sent[0].input, { Bucket: 'flypic-test', MaxKeys: 50, Prefix: 'g/', ContinuationToken: 'prev' });
  assert.equal(page.hasMore, true);
  assert.equal(page.cursor, 'next');
  assert.deepEqual(
    page.blobs.map((b) => [b.pathname, b.url, b.size]),
    [
      ['g/one.png', 'https://cdn.example.com/g/one.png', 1],
      ['g/two.mp4', 'https://cdn.example.com/g/two.mp4', 2],
    ]
  );
});

test('presignPut signs a PUT for the key with content-type and length bound in', async () => {
  // Real client, fake credentials: presigning never leaves the process.
  storage.__setStorageClientForTests(null);
  const presigned = await storage.presignPut('motion-transfer/video-1-clip.mp4', {
    contentType: 'video/mp4',
    contentLength: 1234,
    expiresIn: 600,
  });
  const url = new URL(presigned.uploadUrl);
  assert.equal(url.origin, 'https://acct.r2.example.com');
  assert.equal(url.pathname, '/flypic-test/motion-transfer/video-1-clip.mp4');
  assert.equal(url.searchParams.get('X-Amz-Expires'), '600');
  assert.equal(url.searchParams.get('X-Amz-Algorithm'), 'AWS4-HMAC-SHA256');
  assert.match(url.searchParams.get('X-Amz-Credential')!, /^AKIATESTKEY\/\d{8}\/auto\/s3\/aws4_request$/);
  const signed = url.searchParams.get('X-Amz-SignedHeaders')!.split(';');
  assert.ok(signed.includes('content-type'), `content-type not signed: ${signed}`);
  assert.ok(signed.includes('content-length'), `content-length not signed: ${signed}`);
  assert.ok(!url.search.includes('checksum'), 'checksum params break R2/browser uploads');
  assert.ok(url.searchParams.get('X-Amz-Signature'));
  assert.equal(presigned.method, 'PUT');
  assert.deepEqual(presigned.headers, { 'Content-Type': 'video/mp4' });
  assert.equal(presigned.url, 'https://cdn.example.com/motion-transfer/video-1-clip.mp4');
  assert.equal(presigned.pathname, 'motion-transfer/video-1-clip.mp4');
});

test('presignPut with addRandomSuffix returns a matching url/pathname pair', async () => {
  storage.__setStorageClientForTests(null);
  const presigned = await storage.presignPut('uploads/a.png', { addRandomSuffix: true });
  assert.match(presigned.pathname, /^uploads\/a-[0-9a-f]{12}\.png$/);
  assert.equal(presigned.url, `https://cdn.example.com/${presigned.pathname}`);
  assert.ok(new URL(presigned.uploadUrl).pathname.endsWith(presigned.pathname));
});

test('unconfigured storage is reported, not silently used', async () => {
  const saved = process.env.S3_BUCKET;
  delete process.env.S3_BUCKET;
  try {
    assert.equal(storage.isStorageConfigured(), false);
    await assert.rejects(storage.put('a.png', 'x'), storage.StorageNotConfiguredError);
  } finally {
    process.env.S3_BUCKET = saved;
  }
  assert.equal(storage.isStorageConfigured(), true);
});

test('cron guard: bearer or x-cron-secret, fails closed in production', () => {
  const env = process.env as Record<string, string | undefined>;
  const req = (headers: Record<string, string> = {}) => new Request('http://x/api/cron/y', { headers });
  const savedEnv = env.NODE_ENV;
  try {
    env.CRON_SECRET = 's3cret';
    assert.equal(rejectUnauthorizedCron(req({ authorization: 'Bearer s3cret' })), null);
    assert.equal(rejectUnauthorizedCron(req({ 'x-cron-secret': 's3cret' })), null);
    assert.equal(rejectUnauthorizedCron(req())?.status, 401);
    assert.equal(rejectUnauthorizedCron(req({ authorization: 'Bearer wrong' }))?.status, 401);
    // The old Vercel header must no longer bypass the secret.
    assert.equal(rejectUnauthorizedCron(req({ 'x-vercel-cron': '1' }))?.status, 401);

    delete env.CRON_SECRET;
    env.NODE_ENV = 'production';
    assert.equal(rejectUnauthorizedCron(req())?.status, 503);
    env.NODE_ENV = 'development';
    assert.equal(rejectUnauthorizedCron(req()), null);
  } finally {
    env.NODE_ENV = savedEnv;
    delete env.CRON_SECRET;
  }
});

test('cron runner: schedule matching (UTC) and authenticated calls', async () => {
  const at = (iso: string) => new Date(iso);
  assert.equal(cronMatches('* * * * *', at('2026-10-02T10:07:00Z')), true);
  assert.equal(cronMatches('*/5 * * * *', at('2026-10-02T10:10:00Z')), true);
  assert.equal(cronMatches('*/5 * * * *', at('2026-10-02T10:11:00Z')), false);
  assert.equal(cronMatches('0 * * * *', at('2026-10-02T10:00:00Z')), true);
  assert.equal(cronMatches('0 14 * * 1', at('2026-10-05T14:00:00Z')), true); // a Monday
  assert.equal(cronMatches('0 14 * * 1', at('2026-10-06T14:00:00Z')), false);
  assert.equal(JOBS.length, 8);

  const calls: Array<{ url: string; auth: string }> = [];
  const fetchImpl = async (url: string, init: any) => {
    calls.push({ url, auth: init.headers.authorization });
    return new Response('{}', { status: 200 });
  };
  const result = await runJob(JOBS[0], { baseUrl: 'http://web:3000', secret: 'abc', fetchImpl, log: () => {} });
  assert.equal(result.status, 200);
  assert.deepEqual(calls, [{ url: 'http://web:3000/api/cron/queue-drain', auth: 'Bearer abc' }]);
});

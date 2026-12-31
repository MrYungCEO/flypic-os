/**
 * Object storage — S3-compatible replacement for `@vercel/blob`.
 *
 * Works with any S3-compatible provider (Cloudflare R2, Fly Tigris,
 * Backblaze B2, AWS S3, MinIO). Driven entirely by env:
 *
 *   S3_ENDPOINT            e.g. https://<account>.r2.cloudflarestorage.com
 *   S3_REGION              default "auto"
 *   S3_BUCKET              bucket name
 *   S3_ACCESS_KEY_ID
 *   S3_SECRET_ACCESS_KEY
 *   S3_PUBLIC_BASE_URL     public origin objects are served from, e.g.
 *                          https://cdn.flypic.ai or https://pub-xxx.r2.dev
 *   S3_FORCE_PATH_STYLE    optional, default "true"
 *   S3_OBJECT_ACL          optional, e.g. "public-read" (B2/S3). Leave unset
 *                          on R2 — public access there is a bucket setting.
 *
 * The exported functions mirror the `@vercel/blob` shapes the routes were
 * written against (`put` → `{ url, pathname }`, `del(url)`, `head`, `list`),
 * so call sites only swap the import.
 */

import {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  GetObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

// Fly Tigris (`fly storage create`) injects the standard AWS_* / BUCKET_NAME
// secrets onto the app. Map them to the S3_* names this module reads, only
// when the S3_* name is unset and the fallback is defined (assigning undefined
// to process.env in Node coerces it to the literal string "undefined").
if (!process.env.S3_ENDPOINT && process.env.AWS_ENDPOINT_URL_S3) process.env.S3_ENDPOINT = process.env.AWS_ENDPOINT_URL_S3;
if (!process.env.S3_REGION && process.env.AWS_REGION) process.env.S3_REGION = process.env.AWS_REGION;
if (!process.env.S3_BUCKET && process.env.BUCKET_NAME) process.env.S3_BUCKET = process.env.BUCKET_NAME;
if (!process.env.S3_ACCESS_KEY_ID && process.env.AWS_ACCESS_KEY_ID) process.env.S3_ACCESS_KEY_ID = process.env.AWS_ACCESS_KEY_ID;
if (!process.env.S3_SECRET_ACCESS_KEY && process.env.AWS_SECRET_ACCESS_KEY) process.env.S3_SECRET_ACCESS_KEY = process.env.AWS_SECRET_ACCESS_KEY;

export type StorageBody =
  | string
  | Buffer
  | Uint8Array
  | ArrayBuffer
  | Blob
  | ReadableStream<Uint8Array>;

export interface PutOptions {
  /** Kept for `@vercel/blob` call-site parity. Objects are served publicly via S3_PUBLIC_BASE_URL. */
  access?: 'public' | 'private';
  contentType?: string;
  /** Insert a random suffix before the extension so the key can't collide. */
  addRandomSuffix?: boolean;
  /** `Cache-Control: public, max-age=<n>`; default one year like Vercel Blob. */
  cacheControlMaxAge?: number;
}

export interface PutResult {
  url: string;
  downloadUrl: string;
  pathname: string;
  contentType: string;
}

export interface StorageObject {
  url: string;
  downloadUrl: string;
  pathname: string;
  size: number;
  uploadedAt: Date;
}

export interface HeadResult extends StorageObject {
  contentType: string;
}

export interface ListOptions {
  limit?: number;
  prefix?: string;
  cursor?: string;
}

export interface ListResult {
  blobs: StorageObject[];
  cursor?: string;
  hasMore: boolean;
}

export interface PresignPutOptions {
  contentType?: string;
  /** Signed into the URL when given, so the upload must be exactly this size. */
  contentLength?: number;
  /** Seconds; default 15 minutes. */
  expiresIn?: number;
  addRandomSuffix?: boolean;
}

export interface PresignedPut {
  /** URL the client PUTs the file to. */
  uploadUrl: string;
  method: 'PUT';
  /** Headers the client must send with the PUT (they are part of the signature). */
  headers: Record<string, string>;
  /** Public URL the object will be readable at once uploaded. */
  url: string;
  pathname: string;
  contentType: string;
}

export class StorageNotConfiguredError extends Error {
  constructor(missing: string[]) {
    super(`Object storage is not configured (missing ${missing.join(', ')})`);
    this.name = 'StorageNotConfiguredError';
  }
}

export class StorageNotFoundError extends Error {
  constructor(pathname: string) {
    super(`Object not found: ${pathname}`);
    this.name = 'StorageNotFoundError';
  }
}

const REQUIRED_ENV = ['S3_ENDPOINT', 'S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY'] as const;

const CONTENT_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  avif: 'image/avif',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  json: 'application/json',
  pdf: 'application/pdf',
  html: 'text/html',
  txt: 'text/plain',
};

let client: S3Client | null = null;

/** True when every required S3_* variable is set. Replaces `BLOB_READ_WRITE_TOKEN` checks. */
export function isStorageConfigured(): boolean {
  return REQUIRED_ENV.every((name) => !!process.env[name]);
}

function bucket(): string {
  const missing = REQUIRED_ENV.filter((name) => !process.env[name]);
  if (missing.length) throw new StorageNotConfiguredError([...missing]);
  return process.env.S3_BUCKET!;
}

function getClient(): S3Client {
  if (client) return client;
  bucket();
  client = new S3Client({
    endpoint: process.env.S3_ENDPOINT,
    region: process.env.S3_REGION || 'auto',
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE !== 'false',
    credentials: {
      accessKeyId: process.env.S3_ACCESS_KEY_ID!,
      secretAccessKey: process.env.S3_SECRET_ACCESS_KEY!,
    },
    // R2/B2 reject the SDK's default CRC32 checksum headers, and a browser
    // PUT to a presigned URL can't supply them anyway.
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });
  return client;
}

/** Test seam: inject a mock S3 client (pass null to reset). */
export function __setStorageClientForTests(mock: S3Client | null): void {
  client = mock;
}

function publicBase(): string {
  const base = process.env.S3_PUBLIC_BASE_URL;
  if (base) return base.replace(/\/+$/, '');
  // No public origin configured — fall back to the path-style endpoint URL.
  return `${(process.env.S3_ENDPOINT || '').replace(/\/+$/, '')}/${process.env.S3_BUCKET || ''}`;
}

/** Normalise a caller-supplied pathname into a safe object key. */
export function normalizeKey(pathname: string): string {
  const key = pathname
    .replace(/\\/g, '/')
    .split('/')
    .filter((segment) => segment && segment !== '.' && segment !== '..')
    .join('/');
  if (!key) throw new Error('Storage key is empty');
  return key;
}

function withRandomSuffix(key: string): string {
  const suffix = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  const slash = key.lastIndexOf('/');
  const dot = key.lastIndexOf('.');
  return dot > slash + 1 ? `${key.slice(0, dot)}-${suffix}${key.slice(dot)}` : `${key}-${suffix}`;
}

/** Public URL for a key. */
export function publicUrl(key: string): string {
  return `${publicBase()}/${key.split('/').map(encodeURIComponent).join('/')}`;
}

/**
 * Resolve a public URL (or bare key) back to its object key. Returns null for
 * URLs that don't belong to this bucket — e.g. legacy Vercel Blob URLs.
 */
export function keyFromUrl(urlOrKey: string): string | null {
  if (!/^https?:\/\//i.test(urlOrKey)) return normalizeKey(urlOrKey);
  const base = `${publicBase()}/`;
  const bare = urlOrKey.split(/[?#]/)[0];
  if (!bare.startsWith(base)) return null;
  try {
    return normalizeKey(bare.slice(base.length).split('/').map(decodeURIComponent).join('/'));
  } catch {
    return null;
  }
}

/** True when the URL points at an object in this bucket. */
export function isStorageUrl(url: string): boolean {
  return /^https?:\/\//i.test(url) && keyFromUrl(url) !== null;
}

function guessContentType(key: string): string {
  const ext = key.slice(key.lastIndexOf('.') + 1).toLowerCase();
  return CONTENT_TYPES[ext] || 'application/octet-stream';
}

async function toBytes(body: StorageBody): Promise<Uint8Array | string> {
  if (typeof body === 'string' || body instanceof Uint8Array) return body;
  if (body instanceof ArrayBuffer) return new Uint8Array(body);
  if (typeof Blob !== 'undefined' && body instanceof Blob) return new Uint8Array(await body.arrayBuffer());
  // Web ReadableStream — S3 needs a known length, so buffer it.
  return new Uint8Array(await new Response(body as ReadableStream<Uint8Array>).arrayBuffer());
}

function describe(key: string, size: number, uploadedAt: Date): StorageObject {
  const url = publicUrl(key);
  return { url, downloadUrl: url, pathname: key, size, uploadedAt };
}

/** Upload an object and return its public URL. */
export async function put(pathname: string, body: StorageBody, options: PutOptions = {}): Promise<PutResult> {
  const Bucket = bucket();
  let key = normalizeKey(pathname);
  if (options.addRandomSuffix) key = withRandomSuffix(key);

  const blobType = typeof Blob !== 'undefined' && body instanceof Blob ? body.type : '';
  const contentType = options.contentType || blobType || guessContentType(key);
  const acl = process.env.S3_OBJECT_ACL;

  await getClient().send(
    new PutObjectCommand({
      Bucket,
      Key: key,
      Body: await toBytes(body),
      ContentType: contentType,
      CacheControl: `public, max-age=${options.cacheControlMaxAge ?? 31536000}`,
      ...(acl ? { ACL: acl as 'public-read' } : {}),
    })
  );

  const url = publicUrl(key);
  return { url, downloadUrl: url, pathname: key, contentType };
}

/** Delete one or more objects by public URL or key. URLs outside this bucket are skipped. */
export async function del(urlOrKey: string | string[]): Promise<void> {
  const Bucket = bucket();
  const keys = (Array.isArray(urlOrKey) ? urlOrKey : [urlOrKey])
    .map(keyFromUrl)
    .filter((key): key is string => !!key);
  await Promise.all(keys.map((Key) => getClient().send(new DeleteObjectCommand({ Bucket, Key }))));
}

/** Object metadata. Throws StorageNotFoundError when the object doesn't exist. */
export async function head(urlOrKey: string): Promise<HeadResult> {
  const Bucket = bucket();
  const key = keyFromUrl(urlOrKey);
  if (!key) throw new StorageNotFoundError(urlOrKey);
  try {
    const res = await getClient().send(new HeadObjectCommand({ Bucket, Key: key }));
    return {
      ...describe(key, res.ContentLength ?? 0, res.LastModified ?? new Date(0)),
      contentType: res.ContentType || guessContentType(key),
    };
  } catch (err) {
    const e = err as { name?: string; $metadata?: { httpStatusCode?: number } };
    if (e?.name === 'NotFound' || e?.name === 'NoSuchKey' || e?.$metadata?.httpStatusCode === 404) {
      throw new StorageNotFoundError(key);
    }
    throw err;
  }
}

/** List objects, newest page first as the provider returns them. */
export async function list(options: ListOptions = {}): Promise<ListResult> {
  const Bucket = bucket();
  const res = await getClient().send(
    new ListObjectsV2Command({
      Bucket,
      MaxKeys: options.limit ?? 1000,
      Prefix: options.prefix,
      ContinuationToken: options.cursor,
    })
  );
  return {
    blobs: (res.Contents ?? [])
      .filter((item) => !!item.Key)
      .map((item) => describe(item.Key!, item.Size ?? 0, item.LastModified ?? new Date(0))),
    cursor: res.NextContinuationToken,
    hasMore: !!res.IsTruncated,
  };
}

/**
 * Presign a direct browser upload (PUT). Replaces the `@vercel/blob/client`
 * `handleUpload` token handshake: the client asks the server for this, then
 * PUTs the file straight to the bucket.
 */
export async function presignPut(pathname: string, options: PresignPutOptions = {}): Promise<PresignedPut> {
  const Bucket = bucket();
  let key = normalizeKey(pathname);
  if (options.addRandomSuffix) key = withRandomSuffix(key);
  const contentType = options.contentType || guessContentType(key);

  const uploadUrl = await getSignedUrl(
    getClient(),
    new PutObjectCommand({
      Bucket,
      Key: key,
      ContentType: contentType,
      ...(options.contentLength != null ? { ContentLength: options.contentLength } : {}),
    }),
    {
      expiresIn: options.expiresIn ?? 900,
      // Sign content-type so the client can't swap it for something else.
      signableHeaders: new Set(['content-type']),
    }
  );

  return {
    uploadUrl,
    method: 'PUT',
    headers: { 'Content-Type': contentType },
    url: publicUrl(key),
    pathname: key,
    contentType,
  };
}

export interface PresignGetOptions {
  /** Read from this bucket instead of S3_BUCKET (e.g. a private releases bucket). */
  bucket?: string;
  /** Seconds the URL stays valid. Default 600. */
  expiresIn?: number;
  /** Sets `Content-Disposition: attachment; filename="…"` on the response. */
  downloadName?: string;
}

/**
 * Presign a short-lived GET for an object, typically in a PRIVATE bucket the
 * public can't read (FlyPic Desktop installers). Anyone holding the URL can
 * fetch the object until it expires, so hand it out only after an access check.
 */
export async function presignGet(key: string, options: PresignGetOptions = {}): Promise<{ url: string; expiresAt: Date }> {
  const Bucket = options.bucket || bucket();
  const expiresIn = options.expiresIn ?? 600;
  const name = options.downloadName?.replace(/["\\\r\n]/g, '');
  const url = await getSignedUrl(
    getClient(),
    new GetObjectCommand({
      Bucket,
      Key: normalizeKey(key),
      ...(name ? { ResponseContentDisposition: `attachment; filename="${name}"` } : {}),
    }),
    { expiresIn }
  );
  return { url, expiresAt: new Date(Date.now() + expiresIn * 1000) };
}

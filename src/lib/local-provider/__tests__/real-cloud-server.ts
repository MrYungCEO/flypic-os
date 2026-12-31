/**
 * Owner tool (not a unit test): serve the REAL local-provider handlers
 * (workers.ts, route.ts, provider-jobs/local.ts) over HTTP on 127.0.0.1 with
 * the in-memory fake DB, so the FlyPic Desktop worker can be run against the
 * cloud's actual code instead of a re-implementation. No network, no Prisma,
 * no storage provider, no generation.
 *
 *   npx tsx src/lib/local-provider/__tests__/real-cloud-server.ts
 *   → prints one JSON line { url, token } when listening
 *
 * Driven by flypic-motion-swap-h3 src/lib/local-provider/__tests__/real-cloud-crosscheck.ts.
 * Differences from production: the bearer token is mapped to a fixed user (auth
 * is not under test) and presigned PUTs go to this server's /storage/ path.
 *
 * Test-only endpoints:
 *   POST /__test/generate  { modelId, ...body }  → routeLocalGeneration (what /api/video does)
 *   GET  /__test/state                            → { jobs, generations, workers }
 */

import { fakePrisma, rows, seedUser } from '../../provider-jobs/__tests__/fake-db';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { registerWorker, heartbeatWorker } from '../workers';
import { routeLocalGeneration } from '../route';
import { claimLocalJob, localJobProgress, localJobUploadUrl, completeLocalJob, type LocalJobDeps } from '../../provider-jobs/local';

const TOKEN = 'fp_live_crosscheck_0123456789abcdef';
const USER = 'user_crosscheck';
let base = '';
const uploads = new Map<string, Buffer>();
seedUser(USER, 'pro'); // FlyPic Desktop is Pro-only

const deps = (): Partial<LocalJobDeps> => ({
    prisma: fakePrisma,
    now: () => Date.now(),
    presignPut: async (key, o) => ({ uploadUrl: `${base}/storage/${key}?sig=fake`, method: 'PUT' as const, headers: { 'Content-Type': o.contentType }, url: `${base}/storage/${key}` }),
    keyFromUrl: (u: string) => (u.startsWith(`${base}/storage/`) ? u.slice(`${base}/storage/`.length).split('?')[0] : null),
    storage: { isConfigured: () => true, put: async () => { throw new Error('storage.put must not be called for local jobs'); } } as any,
    audit: async () => undefined,
    log: (m: string) => console.error(m),
});
const ld = () => ({ prisma: fakePrisma, now: () => Date.now() });

const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', async () => {
        const raw = Buffer.concat(chunks);
        const url = new URL(req.url ?? '/', 'http://x');
        const send = (status: number, body: unknown) => res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
        try {
            if (req.method === 'PUT' && url.pathname.startsWith('/storage/')) {
                uploads.set(url.pathname.slice('/storage/'.length), raw);
                return void res.writeHead(200).end();
            }
            if (req.method === 'GET' && url.pathname.startsWith('/media/')) {
                const name = url.pathname.slice('/media/'.length);
                return void res.writeHead(200, { 'Content-Type': name.endsWith('.png') ? 'image/png' : 'video/mp4' }).end(Buffer.from(`MEDIA:${name}`));
            }
            const body = raw.length ? JSON.parse(raw.toString('utf8')) : null;
            if (url.pathname === '/__test/generate') {
                const { modelId, ...rest } = body ?? {};
                const r = await routeLocalGeneration({ userId: USER, modelId, body: rest }, { local: ld(), jobs: deps() });
                return send(r?.status ?? 404, r?.body ?? { error: 'not a local model' });
            }
            if (url.pathname === '/__test/state') {
                return send(200, { jobs: rows('job'), generations: rows('generation'), workers: rows('localWorker'), uploads: Object.fromEntries([...uploads].map(([k, v]) => [k, v.toString('utf8')])) });
            }
            // Same mapping as src/app/api/providers/local/**/route.ts.
            const userId = req.headers.authorization === `Bearer ${TOKEN}` ? USER : null;
            const m = /^\/api\/providers\/local\/jobs\/([^/]+)\/(progress|upload-url|complete)$/.exec(url.pathname);
            let out: { status: number; body: unknown };
            if (url.pathname === '/api/providers/local/register' && req.method === 'POST') out = await registerWorker(userId, body, ld());
            else if (url.pathname === '/api/providers/local/heartbeat' && req.method === 'POST') out = await heartbeatWorker(userId, body, ld());
            else if (url.pathname === '/api/providers/local/jobs' && req.method === 'GET') {
                const waitRaw = url.searchParams.get('waitMs');
                out = await claimLocalJob(userId, url.searchParams.get('workerId'), { waitMs: waitRaw == null ? undefined : Number(waitRaw), deps: deps() });
            } else if (m && req.method === 'POST') {
                const id = decodeURIComponent(m[1]);
                out = m[2] === 'progress' ? await localJobProgress(userId, id, body, deps())
                    : m[2] === 'upload-url' ? await localJobUploadUrl(userId, id, body, deps())
                    : await completeLocalJob(userId, id, body, deps());
            } else out = { status: 404, body: { error: `no route ${req.method} ${url.pathname}` } };
            send(out.status, out.body);
        } catch (err) {
            console.error(err);
            send(500, { error: String(err) });
        }
    });
});

server.listen(0, '127.0.0.1', () => {
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    console.log(JSON.stringify({ url: base, token: TOKEN }));
});

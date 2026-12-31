import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import {
    checkSuiteGatewayHealth,
    DEFAULT_INFINIBOT_URL,
    DEFAULT_ROBOVOICE_URL,
    handoffToInfiniBot,
    handoffToRoboVoice,
    resolveGatewayUrl,
} from '../suite-handoff';

function startLocalGateway(
    handler: (req: http.IncomingMessage, body: string, res: http.ServerResponse) => void,
): Promise<{ url: string; close: () => Promise<void> }> {
    return new Promise((resolve) => {
        const server = http.createServer((req, res) => {
            let body = '';
            req.on('data', (chunk) => { body += chunk; });
            req.on('end', () => handler(req, body, res));
        });
        server.listen(0, '127.0.0.1', () => {
            const { port } = server.address() as AddressInfo;
            resolve({
                url: `http://127.0.0.1:${port}`,
                close: () => new Promise((done) => server.close(() => done())),
            });
        });
    });
}

test('default gateway URLs target local loopback ports', () => {
    assert.equal(DEFAULT_ROBOVOICE_URL, 'http://127.0.0.1:7895');
    assert.equal(DEFAULT_INFINIBOT_URL, 'http://127.0.0.1:18789');
    assert.equal(resolveGatewayUrl('robovoice', 'http://127.0.0.1:7895/'), 'http://127.0.0.1:7895');
});

test('handoffToRoboVoice posts script + asset payload to local RoboVoice gateway', async () => {
    let received: { method?: string; url?: string; header?: string; auth?: string; body?: Record<string, unknown> } = {};
    const gw = await startLocalGateway((req, body, res) => {
        received = {
            method: req.method,
            url: req.url,
            header: String(req.headers['x-flypic-handoff'] ?? ''),
            auth: String(req.headers.authorization ?? ''),
            body: JSON.parse(body),
        };
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ accepted: true, handoffId: 'rv_123' }));
    });
    try {
        const res = await handoffToRoboVoice(
            {
                script: 'Welcome to FlyPic Studio.',
                assetPath: '/tmp/scene-01.mp4',
                voiceId: 'narrator-warm',
                language: 'en',
                metadata: { project: 'launch-reel' },
            },
            { baseUrl: gw.url, bearerToken: 'local-suite-token' },
        );
        assert.equal(res.ok, true);
        if (res.ok) {
            assert.equal(res.target, 'robovoice');
            assert.equal(res.status, 200);
            assert.deepEqual(res.data, { accepted: true, handoffId: 'rv_123' });
        }
        assert.equal(received.method, 'POST');
        assert.equal(received.url, '/api/handoff/voiceover');
        assert.equal(received.header, '1');
        assert.equal(received.auth, 'Bearer local-suite-token');
        assert.equal(received.body?.source, 'flypic');
        assert.equal(received.body?.kind, 'voiceover');
        assert.equal(received.body?.text, 'Welcome to FlyPic Studio.');
        assert.equal(received.body?.script, 'Welcome to FlyPic Studio.');
        assert.equal(received.body?.assetPath, '/tmp/scene-01.mp4');
        assert.equal(received.body?.voice, 'narrator-warm');
        assert.equal(received.body?.voiceId, 'narrator-warm');
    } finally {
        await gw.close();
    }
});

test('handoffToInfiniBot posts rendered asset + metadata to local InfiniBot gateway', async () => {
    const captured: { body: Record<string, unknown> | null } = { body: null };
    const gw = await startLocalGateway((_req, body, res) => {
        captured.body = JSON.parse(body) as Record<string, unknown>;
        res.writeHead(202, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ queued: true }));
    });
    try {
        const res = await handoffToInfiniBot(
            {
                assetType: 'video',
                assetUrl: 'http://127.0.0.1:3000/api/local/files/clip.mp4',
                prompt: 'A neon robot skateboarding',
                model: 'local/minimax-h3',
                width: 1280,
                height: 720,
                durationSeconds: 5,
            },
            { baseUrl: gw.url },
        );
        assert.equal(res.ok, true);
        if (res.ok) {
            assert.equal(res.target, 'infinibot');
            assert.equal(res.status, 202);
            assert.deepEqual(res.data, { queued: true });
        }
        assert.equal(captured.body?.source, 'flypic');
        assert.equal(captured.body?.kind, 'asset');
        assert.equal(captured.body?.assetType, 'video');
        assert.equal(captured.body?.model, 'local/minimax-h3');
        assert.equal(captured.body?.durationSeconds, 5);
    } finally {
        await gw.close();
    }
});

test('returns clear offline error when gateway is not running and timeout error when slow', async () => {
    const offline = await handoffToRoboVoice(
        { script: 'Offline check' },
        { baseUrl: 'http://127.0.0.1:1', timeoutMs: 1000 },
    );
    assert.equal(offline.ok, false);
    if (!offline.ok) {
        assert.equal(offline.code, 'offline');
        assert.match(offline.error, /RoboVoice is offline/i);
    }

    const slowGw = await startLocalGateway((_req, _body, res) => {
        setTimeout(() => {
            if (!res.writableEnded) {
                res.writeHead(200);
                res.end('{}');
            }
        }, 1_000).unref();
    });
    try {
        const timedOut = await handoffToInfiniBot(
            { assetType: 'image', assetPath: '/tmp/out.png' },
            { baseUrl: slowGw.url, timeoutMs: 120 },
        );
        assert.equal(timedOut.ok, false);
        if (!timedOut.ok) {
            assert.equal(timedOut.code, 'timeout');
            assert.match(timedOut.error, /InfiniBot did not respond within/i);
        }
    } finally {
        await slowGw.close();
    }
});

test('validates payload, blocks non-loopback hosts by default, and reports HTTP errors + health', async () => {
    const emptyRv = await handoffToRoboVoice({});
    assert.equal(emptyRv.ok, false);
    if (!emptyRv.ok) assert.equal(emptyRv.code, 'invalid_payload');

    const emptyIb = await handoffToInfiniBot({ assetType: 'image' });
    assert.equal(emptyIb.ok, false);
    if (!emptyIb.ok) assert.equal(emptyIb.code, 'invalid_payload');

    const remoteBlocked = await handoffToRoboVoice(
        { script: 'hello' },
        { baseUrl: 'https://evil.example.com' },
    );
    assert.equal(remoteBlocked.ok, false);
    if (!remoteBlocked.ok) assert.equal(remoteBlocked.code, 'invalid_url');

    const gw = await startLocalGateway((req, _body, res) => {
        if (req.url === '/.well-known/robovoice-local' || req.url === '/v1/local/health' || req.url === '/health') {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: true }));
            return;
        }
        res.writeHead(503, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'busy' }));
    });
    try {
        const health = await checkSuiteGatewayHealth('robovoice', { baseUrl: gw.url });
        assert.equal(health.ok, true);
        assert.equal(health.status, 200);

        const httpErr = await handoffToRoboVoice({ script: 'hello' }, { baseUrl: gw.url });
        assert.equal(httpErr.ok, false);
        if (!httpErr.ok) {
            assert.equal(httpErr.code, 'http_error');
            assert.equal(httpErr.status, 503);
            assert.match(httpErr.error, /busy/);
        }
    } finally {
        await gw.close();
    }
});

import test from 'node:test';
import assert from 'node:assert/strict';

test('GET /api/models succeeds in offline desktop mode with no DATABASE_URL', async () => {
    const prevDesktop = process.env.FLYPIC_DESKTOP;
    const prevDb = process.env.DATABASE_URL;
    const prevLocal = process.env.FLYPIC_LOCAL_MODELS;
    process.env.FLYPIC_DESKTOP = '1';
    process.env.FLYPIC_LOCAL_MODELS = 'off';
    delete process.env.DATABASE_URL;

    try {
        const { GET } = await import('../route');
        const res = await GET(new Request('http://127.0.0.1:3000/api/models'));
        assert.equal(res.status, 200);
        const body = (await res.json()) as { models: unknown[] };
        assert.ok(Array.isArray(body.models));
    } finally {
        if (prevDesktop === undefined) delete process.env.FLYPIC_DESKTOP;
        else process.env.FLYPIC_DESKTOP = prevDesktop;
        if (prevDb === undefined) delete process.env.DATABASE_URL;
        else process.env.DATABASE_URL = prevDb;
        if (prevLocal === undefined) delete process.env.FLYPIC_LOCAL_MODELS;
        else process.env.FLYPIC_LOCAL_MODELS = prevLocal;
    }
});

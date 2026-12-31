#!/usr/bin/env node
/**
 * Lightweight smoke test for /api/mcp.
 *
 * Verifies the unauthenticated path returns 401 — exercised against the
 * already-built Next route file so we don't need a running dev server (which
 * requires DATABASE_URL, Clerk, etc.) just to spot-check the auth wiring.
 *
 * Usage: `node scripts/mcp-smoke.mjs`
 */

import { GET, POST } from '../src/app/api/mcp/route.ts';

const base = 'http://localhost:3000/api/mcp';

async function run() {
    const cases = [
        {
            name: 'POST without auth → 401',
            req: new Request(base, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
            }),
            handler: POST,
            expectStatus: 401,
        },
        {
            name: 'GET ?ping=1 → 200 (server metadata)',
            req: new Request(`${base}?ping=1`),
            handler: GET,
            expectStatus: 200,
        },
        {
            name: 'POST with bogus bearer → 401',
            req: new Request(base, {
                method: 'POST',
                headers: { 'Authorization': 'Bearer xyz', 'Content-Type': 'application/json' },
                body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
            }),
            handler: POST,
            expectStatus: 401,
        },
    ];

    let fail = 0;
    for (const c of cases) {
        const res = await c.handler(c.req);
        const body = await res.text();
        const ok = res.status === c.expectStatus;
        console.log(`${ok ? '✓' : '✗'} ${c.name} (got ${res.status})`);
        if (!ok) {
            fail++;
            console.log(`  body: ${body.slice(0, 200)}`);
        }
    }
    process.exit(fail === 0 ? 0 : 1);
}

run().catch((e) => {
    console.error(e);
    process.exit(1);
});

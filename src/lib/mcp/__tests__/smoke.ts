/**
 * Minimal MCP smoke tests — run with `pnpm test:mcp` (tsx, no test runner
 * needed). Covers the pure, side-effect-free logic added for the
 * autopilot-first / headless-fallback policy and command sanitization.
 *
 * These intentionally avoid the DB- and network-bound service layer; the goal
 * is a fast guard against regressions in the fallback config + planner glue.
 */

import assert from 'node:assert';
import { getAutopilotFallbackMode, isHeadlessBrowserEnabled } from '../config';
import { sanitizeCommand } from '@/lib/agent-autonomy/planner';

let passed = 0;
function test(name: string, fn: () => void) {
    fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
}

console.log('MCP smoke tests');

// ─── config: fallback mode ───────────────────────────────────────
test('fallback mode defaults to headless', () => {
    delete process.env.FLYPIC_AUTOPILOT_FALLBACK;
    assert.equal(getAutopilotFallbackMode(), 'headless');
});
test('fallback mode "none" disables fallback', () => {
    process.env.FLYPIC_AUTOPILOT_FALLBACK = 'none';
    assert.equal(getAutopilotFallbackMode(), 'none');
});
test('fallback mode is case-insensitive and junk-tolerant', () => {
    process.env.FLYPIC_AUTOPILOT_FALLBACK = 'HEADLESS';
    assert.equal(getAutopilotFallbackMode(), 'headless');
    process.env.FLYPIC_AUTOPILOT_FALLBACK = 'banana';
    assert.equal(getAutopilotFallbackMode(), 'headless');
});

// ─── config: headless browser toggle ─────────────────────────────
test('headless browser enabled by default', () => {
    delete process.env.FLYPIC_HEADLESS_BROWSER;
    assert.equal(isHeadlessBrowserEnabled(), true);
});
test('headless browser disabled by 0/false/none', () => {
    for (const v of ['0', 'false', 'none']) {
        process.env.FLYPIC_HEADLESS_BROWSER = v;
        assert.equal(isHeadlessBrowserEnabled(), false, `value ${v}`);
    }
});

// ─── planner: command sanitization ───────────────────────────────
test('valid navigate passes through', () => {
    assert.deepEqual(sanitizeCommand({ kind: 'navigate', mode: 'generate' }), { kind: 'navigate', mode: 'generate' });
});
test('invalid navigate mode is rejected', () => {
    assert.equal(sanitizeCommand({ kind: 'navigate', mode: 'not-a-real-mode' }), null);
});
test('empty setPrompt is rejected', () => {
    assert.equal(sanitizeCommand({ kind: 'setPrompt', prompt: '   ' }), null);
});
test('generate is a bare passthrough', () => {
    assert.deepEqual(sanitizeCommand({ kind: 'generate' }), { kind: 'generate' });
});
test('unknown command kind is rejected', () => {
    assert.equal(sanitizeCommand({ kind: 'rm-rf' } as never), null);
});

console.log(`\n${passed} passed`);

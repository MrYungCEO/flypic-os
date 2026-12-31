#!/usr/bin/env node
/**
 * Type-check the desktop work:  pnpm desktop:typecheck
 *
 * The repo's root `tsc` has long-standing errors in unrelated cloud code, so a
 * plain `tsc --noEmit` can't gate this feature. This runs the root check and
 * fails only for errors in the desktop / local-setup files, then type-checks
 * the Electron shell (which must be fully clean).
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tsc = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'tsc.cmd' : 'tsc');
const shell = process.platform === 'win32';

/** Files this feature owns or changed. `src/middleware.ts` is checked separately below. */
const OWNED = [
    /^src\/lib\/desktop\//,
    /^src\/lib\/desktop-(downloads|downloads-access|release)\.ts/,
    /^src\/lib\/plans\/(features|comparison|suite-jwt)\.ts/,
    /^src\/lib\/plans\/__tests__\/suite-jwt\.test\.ts/,
    /^src\/lib\/handoffs\//,
    /^src\/lib\/local-models\/(requirements|comfy-detect|installer|setup-state|setup-service|setup-http|config|http)\.ts/,
    /^src\/lib\/local-models\/__tests__\/(desktop-setup|motion-swap)\.test\.ts/,
    /^src\/lib\/local-models\/(motion-swap\/|inputs\.ts|registry\.ts)/,
    /^src\/lib\/local-provider\//,
    /^src\/app\/api\/local\/provider\//,
    /^instrumentation\.ts/,
    /^src\/app\/api\/local\/setup\//,
    /^src\/app\/api\/models\/route\.ts/,
    /^src\/app\/(setup|desktop)\//,
    /^src\/app\/layout\.tsx/,
    /^src\/components\/(desktop|local\/setup)\//,
    /^src\/components\/(ImageTrail|BounceCards|DecayCard|CardSwap)\.tsx/,
    /^src\/components\/SettingsPage\.tsx/,
    /^scripts\/desktop\//,
    /^next\.config\.ts/,
];
/** Present before this work (clerkMiddleware's handler overload, untouched lines) — tracked with the repo's other baseline errors. */
const KNOWN = [/^src\/middleware\.ts\(\d+,\d+\): error TS2769/];

if (!fs.existsSync(tsc)) {
    console.error(`root tsc: FAILED (missing ${tsc} — run pnpm install first)`);
    process.exit(1);
}
const res = spawnSync(tsc, ['--noEmit', '-p', '.'], { cwd: root, encoding: 'utf8', shell, maxBuffer: 64 * 1024 * 1024 });
if (res.error || res.status === null) {
    console.error(`root tsc: FAILED to execute (${res.error?.message ?? 'no exit status'})`);
    process.exit(1);
}
const lines = `${res.stdout}${res.stderr}`.split('\n').filter(l => /error TS\d+/.test(l));
const mine = lines.filter(l => OWNED.some(r => r.test(l)));
const middleware = lines.filter(l => l.startsWith('src/middleware.ts') && !KNOWN.some(r => r.test(l)));
console.log(`root tsc: ${lines.length} error(s) in the repo, ${mine.length + middleware.length} in desktop files`);
for (const l of [...mine, ...middleware]) console.log(`  ${l}`);

let failed = mine.length + middleware.length > 0;
if (fs.existsSync(path.join(root, 'electron', 'node_modules'))) {
    const e = spawnSync(tsc, ['-p', 'tsconfig.json', '--noEmit'], { cwd: path.join(root, 'electron'), stdio: 'inherit', shell });
    console.log(`electron tsc: ${e.status === 0 ? 'clean' : 'FAILED'}`);
    failed ||= e.status !== 0;
} else {
    console.log('electron tsc: skipped (run `pnpm desktop:install` first)');
}
process.exit(failed ? 1 : 0);

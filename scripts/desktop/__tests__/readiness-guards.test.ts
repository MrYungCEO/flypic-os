import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test('scripts/desktop/typecheck.mjs fails loudly when node_modules/.bin/tsc is missing', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'flypic-tsc-guard-'));
    try {
        const scriptsDir = path.join(tmp, 'scripts', 'desktop');
        fs.mkdirSync(scriptsDir, { recursive: true });
        fs.copyFileSync(
            path.resolve(process.cwd(), 'scripts/desktop/typecheck.mjs'),
            path.join(scriptsDir, 'typecheck.mjs'),
        );
        const res = spawnSync(process.execPath, [path.join(scriptsDir, 'typecheck.mjs')], {
            cwd: tmp,
            encoding: 'utf8',
        });
        assert.notEqual(res.status, 0, 'typecheck.mjs must not exit 0 when tsc is missing');
        assert.match(`${res.stdout}${res.stderr}`, /missing.*tsc/i);
    } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
    }
});

test('src/lib/storage.ts does not coerce unset AWS_REGION into literal "undefined"', () => {
    const env = { ...process.env };
    delete env.S3_REGION;
    delete env.AWS_REGION;
    const res = spawnSync(
        path.resolve(process.cwd(), 'node_modules/.bin/tsx'),
        ['-e', "import './src/lib/storage.ts'; console.log(JSON.stringify({ S3_REGION: process.env.S3_REGION ?? null }));"],
        { cwd: process.cwd(), env, encoding: 'utf8' },
    );
    assert.equal(res.status, 0, res.stderr);
    const parsed = JSON.parse(res.stdout.trim()) as { S3_REGION: string | null };
    assert.equal(parsed.S3_REGION, null, `expected S3_REGION to stay unset, got ${parsed.S3_REGION}`);
});

/**
 * Real-ffmpeg smoke test for the video trim service. Safe to re-run: it makes
 * a tiny 6s synthetic clip locally (ffmpeg lavfi), runs the real trimVideo()
 * with the real ffmpeg binary, and fakes only download/storage/db. No network,
 * no AI provider, no billing.
 *
 *   npm run test:video-trim:ffmpeg
 */
import assert from 'node:assert/strict';
import { copyFile, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { buildProbeArgs, buildTrimArgs, parseFfmpegDuration } from '../src/lib/video-trim.ts';
import { spawnFfmpeg, trimVideo, type TrimDeps } from '../src/lib/video-trim-service.ts';

const work = await mkdtemp(path.join(tmpdir(), 'trim-smoke-'));
const src = path.join(work, 'src.mp4');
try {
    // 6s 320x240 test pattern + tone, keyframe every 2s (so copy cuts must snap).
    const gen = await spawnFfmpeg([
        '-hide_banner', '-nostdin', '-loglevel', 'error', '-y',
        '-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=30', '-f', 'lavfi', '-i', 'sine=frequency=440',
        '-t', '6', '-c:v', 'libx264', '-g', '60', '-pix_fmt', 'yuv420p', '-c:a', 'aac', src,
    ]);
    assert.equal(gen.code, 0, `synthetic clip failed: ${gen.stderr}`);
    const probe = async (f: string) => parseFfmpegDuration((await spawnFfmpeg(buildProbeArgs(f))).stderr);
    console.log('source duration', await probe(src));

    // 1. Raw argv in both modes.
    for (const mode of ['copy', 'reencode'] as const) {
        const out = path.join(work, `raw-${mode}.mp4`);
        const r = await spawnFfmpeg(buildTrimArgs({ input: src, output: out, startSec: 1.3, endSec: 4.3, mode }));
        assert.equal(r.code, 0, `${mode} failed: ${r.stderr}`);
        console.log(`raw ${mode} 1.3→4.3s: exit ${r.code}, duration ${await probe(out)}`);
    }

    // 2. Full service: copy drifts past tolerance → must fall back to re-encode.
    let stored: Buffer | null = null;
    const deps: TrimDeps = {
        runFfmpeg: (args) => spawnFfmpeg(args),
        download: async (_url, dest) => copyFile(src, dest),
        putObject: async (pathname, body) => {
            stored = body;
            return { url: `https://cdn.example.test/${pathname}` };
        },
        findGenerationById: async (_u, id) => (id === 'gen_1' ? { id, imageUrl: 'https://cdn.example.test/src.mp4', prompt: 'smoke', projectId: null } : null),
        findGenerationByUrl: async () => null,
        createGeneration: async () => ({ id: 'gen_new', createdAt: new Date() }),
        makeTempDir: () => mkdtemp(path.join(work, 'job-')),
        readFile: (p) => readFile(p),
        removeDir: (p) => rm(p, { recursive: true, force: true }),
        now: () => Date.now(),
        env: {},
    };
    const r = await trimVideo('user_smoke', { source: { kind: 'library', id: 'gen_1' }, startSec: 1.3, endSec: 4.3, precise: false }, deps);
    assert.ok(r.ok, JSON.stringify(r));
    console.log(`service 1.3→4.3s: mode ${r.item.mode}, duration ${r.item.durationSec}, bytes ${stored!.length}`);
    assert.equal(r.item.mode, 'reencode', 'keyframe drift should force a re-encode');
    assert.ok(Math.abs(r.item.durationSec - 3) <= 0.1, `expected ~3s, got ${r.item.durationSec}`);

    // 3. Cut aligned to keyframes (0→4s, GOP 2s): the fast copy is kept.
    const aligned = await trimVideo('user_smoke', { source: { kind: 'library', id: 'gen_1' }, startSec: 0, endSec: 4, precise: false }, deps);
    assert.ok(aligned.ok, JSON.stringify(aligned));
    console.log(`service 0→4s: mode ${aligned.item.mode}, duration ${aligned.item.durationSec}`);
    assert.ok(Math.abs(aligned.item.durationSec - 4) <= 0.25);

    console.log('video-trim ffmpeg smoke: OK');
} finally {
    await rm(work, { recursive: true, force: true });
}

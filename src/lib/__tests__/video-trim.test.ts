/**
 * Video trim — request validation, ffmpeg command construction and the full
 * trim flow with fake ffmpeg / storage / db. Never spawns a real encode.
 *
 *   pnpm test:video-trim
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    buildTrimArgs,
    clampToSource,
    copyResultAcceptable,
    isTrustedStorageUrl,
    parseFfmpegDuration,
    parseTrimRequest,
    referenceFitSec,
    trimOutputPath,
} from '../video-trim';
import { trimVideo, type TrimDeps, type FfmpegRun } from '../video-trim-service';

// ─── parseTrimRequest ────────────────────────────────────────────

test('accepts a sourceUrl range', () => {
    const r = parseTrimRequest({ sourceUrl: 'https://cdn.flypic.ai/a.mp4', startSec: 1.23456, endSec: 9 });
    assert.ok(r.ok);
    assert.deepEqual(r.value, { source: { kind: 'url', url: 'https://cdn.flypic.ai/a.mp4' }, startSec: 1.235, endSec: 9, precise: false });
});

test('accepts libraryId, numeric strings and precise', () => {
    const r = parseTrimRequest({ libraryId: 'cm123_abc', start: '0', end: '4.5', precise: true });
    assert.ok(r.ok);
    assert.deepEqual(r.value, { source: { kind: 'library', id: 'cm123_abc' }, startSec: 0, endSec: 4.5, precise: true });
});

test('rejects bad bodies with a user-facing error', () => {
    const cases: [unknown, RegExp][] = [
        [null, /JSON body/],
        [{ startSec: 0, endSec: 1 }, /Pick a video/],
        [{ sourceUrl: 'https://x.dev/a.mp4', libraryId: 'abc', startSec: 0, endSec: 1 }, /not both/],
        [{ sourceUrl: 'not a url', startSec: 0, endSec: 1 }, /not a valid URL/],
        [{ sourceUrl: 'file:///etc/passwd', startSec: 0, endSec: 1 }, /http\(s\)/],
        [{ libraryId: '../../etc', startSec: 0, endSec: 1 }, /libraryId is not valid/],
        [{ libraryId: 'abc', endSec: 1 }, /startSec must be a number/],
        [{ libraryId: 'abc', startSec: 0, endSec: 'x' }, /endSec must be a number/],
        [{ libraryId: 'abc', startSec: -1, endSec: 1 }, /negative/],
        [{ libraryId: 'abc', startSec: 5, endSec: 5 }, /after startSec/],
        [{ libraryId: 'abc', startSec: 5, endSec: 5.2 }, /at least 0.5s/],
        [{ libraryId: 'abc', startSec: 0, endSec: 601 }, /at most 600s/],
        [{ libraryId: 'abc', startSec: Infinity, endSec: 2 }, /startSec must be a number/],
    ];
    for (const [body, re] of cases) {
        const r = parseTrimRequest(body);
        assert.equal(r.ok, false, JSON.stringify(body));
        if (!r.ok) assert.match(r.error, re);
    }
});

test('clampToSource clamps end and rejects a start past the end', () => {
    assert.deepEqual(clampToSource(2, 50, 30), { ok: true, startSec: 2, endSec: 30 });
    assert.deepEqual(clampToSource(2, 10, null), { ok: true, startSec: 2, endSec: 10 });
    const past = clampToSource(31, 40, 30);
    assert.equal(past.ok, false);
    assert.equal(clampToSource(29.8, 40, 30).ok, false);
});

// ─── ffmpeg command construction ─────────────────────────────────

test('stream-copy args: input seek, explicit length, no re-encode, faststart mp4', () => {
    const args = buildTrimArgs({ input: '/tmp/in', output: '/tmp/out.mp4', startSec: 2.5, endSec: 12.25, mode: 'copy' });
    assert.deepEqual(args, [
        '-hide_banner', '-nostdin', '-loglevel', 'error', '-y',
        '-ss', '2.5', '-i', '/tmp/in', '-t', '9.75',
        '-map', '0:v:0', '-map', '0:a:0?',
        '-c', 'copy', '-avoid_negative_ts', 'make_zero',
        '-movflags', '+faststart', '-f', 'mp4', '/tmp/out.mp4',
    ]);
});

test('re-encode args: H.264/AAC yuv420p, frame-accurate', () => {
    const args = buildTrimArgs({ input: 'in', output: 'out.mp4', startSec: 0, endSec: 25, mode: 'reencode' });
    assert.ok(args.indexOf('-ss') < args.indexOf('-i'), '-ss is an input option (fast seek)');
    assert.equal(args[args.indexOf('-t') + 1], '25');
    for (const pair of [['-c:v', 'libx264'], ['-pix_fmt', 'yuv420p'], ['-c:a', 'aac']]) {
        assert.equal(args[args.indexOf(pair[0]) + 1], pair[1]);
    }
    assert.ok(!args.includes('copy'));
    assert.equal(args.at(-1), 'out.mp4');
});

test('float noise never reaches the command line', () => {
    const args = buildTrimArgs({ input: 'i', output: 'o', startSec: 0.1 + 0.2, endSec: 1.1 + 2.2, mode: 'copy' });
    assert.equal(args[args.indexOf('-ss') + 1], '0.3');
    assert.equal(args[args.indexOf('-t') + 1], '3');
});

test('parseFfmpegDuration reads the container duration from stderr', () => {
    assert.equal(parseFfmpegDuration('Input #0, mov,mp4\n  Duration: 00:01:02.50, start: 0.000000, bitrate: 1 kb/s'), 62.5);
    assert.equal(parseFfmpegDuration('  Duration: 01:00:00.00,'), 3600);
    assert.equal(parseFfmpegDuration('  Duration: N/A, start'), null);
    assert.equal(parseFfmpegDuration(''), null);
});

test('copyResultAcceptable allows ±0.25s keyframe drift', () => {
    assert.equal(copyResultAcceptable(10, 10.2), true);
    assert.equal(copyResultAcceptable(10, 11.4), false);
    assert.equal(copyResultAcceptable(10, null), false);
});

// ─── source trust + paths + fit ──────────────────────────────────

test('isTrustedStorageUrl: own storage and blob only, never LAN', () => {
    const env = { S3_PUBLIC_BASE_URL: 'https://cdn.flypic.ai', S3_ENDPOINT: 'https://fly.storage.tigris.dev' };
    assert.equal(isTrustedStorageUrl('https://cdn.flypic.ai/uploads/u/a.mp4', env), true);
    assert.equal(isTrustedStorageUrl('https://flypic.fly.storage.tigris.dev/a.mp4', env), true);
    assert.equal(isTrustedStorageUrl('https://abc.public.blob.vercel-storage.com/a.mp4', env), true);
    assert.equal(isTrustedStorageUrl('https://evil.example.com/a.mp4', env), false);
    assert.equal(isTrustedStorageUrl('https://cdn.flypic.ai.evil.com/a.mp4', env), false);
    assert.equal(isTrustedStorageUrl('http://127.0.0.1/a.mp4', { S3_PUBLIC_BASE_URL: 'http://127.0.0.1' }), false);
    assert.equal(isTrustedStorageUrl('http://169.254.169.254/latest', env), false);
});

test('trimOutputPath stays under the user upload prefix', () => {
    assert.equal(trimOutputPath('user_2abc', 1700000000000, 'r4nd0m'), 'uploads/user_2abc/trims/1700000000000-r4nd0m.mp4');
    assert.equal(trimOutputPath('../x', 1, 'r'), 'uploads/___x/trims/1-r.mp4');
});

test('referenceFitSec: combined budget minus output, capped by the per-clip max', () => {
    const wan3 = { maxDurationSec: 30, combinedMaxSec: 30 };
    assert.equal(referenceFitSec(wan3, 5), 25);
    assert.equal(referenceFitSec(wan3, 15), 15);
    assert.equal(referenceFitSec(wan3, null), 30);
    assert.equal(referenceFitSec({ maxDurationSec: 15 }, 10), 15);
    assert.equal(referenceFitSec({}, 5), null);
    assert.equal(referenceFitSec({ combinedMaxSec: 10 }, 10), null);
    assert.equal(referenceFitSec(null, 5), null);
});

// ─── trimVideo flow with fakes ───────────────────────────────────

type Call = string[];

function fakeDeps(opts: {
    sourceDur?: number;
    copyDur?: number | null;
    reencodeDur?: number;
    copyFails?: boolean;
    missing?: boolean;
    owned?: boolean;
} = {}) {
    const calls: Call[] = [];
    const created: Record<string, unknown>[] = [];
    const puts: string[] = [];
    const downloads: string[] = [];
    let removed = 0;
    const dur = (d: number | null | undefined): FfmpegRun => ({
        code: 1,
        stderr: d == null ? 'Input #0\n  Duration: N/A' : `Input #0\n  Duration: 00:00:${d.toFixed(2).padStart(5, '0')}, start: 0`,
    });
    const deps: TrimDeps = {
        runFfmpeg: async (args) => {
            calls.push(args);
            if (opts.missing) return { code: null, stderr: 'spawn ffmpeg ENOENT', missing: true };
            const out = args.at(-1)!;
            if (!args.includes('-t')) {
                // probe
                if (out.endsWith('source')) return dur(opts.sourceDur ?? 40);
                if (out.includes('out-copy')) return dur(opts.copyDur === undefined ? 10 : opts.copyDur);
                return dur(opts.reencodeDur ?? 10);
            }
            if (args.includes('copy') && opts.copyFails) return { code: 1, stderr: 'codec not supported in mp4' };
            return { code: 0, stderr: '' };
        },
        download: async (url) => {
            downloads.push(url);
        },
        putObject: async (pathname) => {
            puts.push(pathname);
            return { url: `https://cdn.flypic.ai/${pathname}` };
        },
        findGenerationById: async (_u, id) =>
            id === 'gen_1' ? { id: 'gen_1', imageUrl: 'https://provider.cdn/x.mp4', prompt: 'a cat dancing', projectId: 'proj_1' } : null,
        findGenerationByUrl: async (_u, url) =>
            opts.owned && url === 'https://provider.cdn/x.mp4' ? { id: 'gen_1', imageUrl: url, prompt: 'a cat', projectId: null } : null,
        createGeneration: async (d) => {
            created.push(d);
            return { id: 'gen_new', createdAt: new Date('2026-10-04T00:00:00Z') };
        },
        makeTempDir: async () => '/tmp/fake-trim',
        readFile: async () => Buffer.from('mp4bytes'),
        removeDir: async () => {
            removed += 1;
        },
        now: () => 1_000,
        env: { S3_PUBLIC_BASE_URL: 'https://cdn.flypic.ai' },
    };
    return { deps, calls, created, puts, downloads, removed: () => removed };
}

const req = (over: Partial<Parameters<typeof trimVideo>[1]> = {}) => ({
    source: { kind: 'library' as const, id: 'gen_1' },
    startSec: 2,
    endSec: 12,
    precise: false,
    ...over,
});

test('library item: stream copy kept when the length matches', async () => {
    const f = fakeDeps({ copyDur: 10.1 });
    const r = await trimVideo('user_1', req(), f.deps);
    assert.ok(r.ok, JSON.stringify(r));
    assert.equal(r.item.mode, 'copy');
    assert.equal(r.item.durationSec, 10.1);
    assert.equal(r.item.url, 'https://cdn.flypic.ai/uploads/user_1/trims/1000-' + f.puts[0].split('-').pop());
    assert.equal(r.item.sourceId, 'gen_1');
    assert.deepEqual(f.downloads, ['https://provider.cdn/x.mp4']);
    const trims = f.calls.filter((a) => a.includes('-t'));
    assert.equal(trims.length, 1);
    assert.ok(trims[0].includes('copy'));
    assert.equal(f.created.length, 1);
    assert.equal(f.created[0].projectId, 'proj_1');
    assert.match(String(f.created[0].prompt), /^Trimmed 0:02\.0–0:12\.0 \(10\.1s\) · a cat dancing$/);
    assert.equal(f.removed(), 1, 'temp dir cleaned up');
});

test('keyframe drift → falls back to a frame-accurate re-encode', async () => {
    const f = fakeDeps({ copyDur: 12.4, reencodeDur: 10 });
    const r = await trimVideo('user_1', req(), f.deps);
    assert.ok(r.ok);
    assert.equal(r.item.mode, 'reencode');
    assert.equal(r.item.durationSec, 10);
    const trims = f.calls.filter((a) => a.includes('-t'));
    assert.deepEqual(trims.map((a) => (a.includes('copy') ? 'copy' : 'reencode')), ['copy', 'reencode']);
});

test('copy failure → re-encode', async () => {
    const f = fakeDeps({ copyFails: true });
    const r = await trimVideo('user_1', req(), f.deps);
    assert.ok(r.ok);
    assert.equal(r.item.mode, 'reencode');
});

test('precise skips the copy attempt', async () => {
    const f = fakeDeps();
    const r = await trimVideo('user_1', req({ precise: true }), f.deps);
    assert.ok(r.ok);
    assert.equal(r.item.mode, 'reencode');
    assert.equal(f.calls.filter((a) => a.includes('copy')).length, 0);
});

test('end past the video is clamped to its length', async () => {
    const f = fakeDeps({ sourceDur: 8, copyDur: 6 });
    const r = await trimVideo('user_1', req({ startSec: 2, endSec: 30 }), f.deps);
    assert.ok(r.ok);
    assert.equal(r.item.endSec, 8);
    const copy = f.calls.find((a) => a.includes('copy'))!;
    assert.equal(copy[copy.indexOf('-t') + 1], '6');
});

test('start past the end → 400 bad_range', async () => {
    const f = fakeDeps({ sourceDur: 5 });
    const r = await trimVideo('user_1', req({ startSec: 6, endSec: 9 }), f.deps);
    assert.deepEqual(r.ok ? null : [r.status, r.code], [400, 'bad_range']);
    assert.equal(f.created.length, 0);
});

test('unknown library id → 404, nothing downloaded', async () => {
    const f = fakeDeps();
    const r = await trimVideo('user_1', req({ source: { kind: 'library', id: 'nope' } }), f.deps);
    assert.deepEqual(r.ok ? null : [r.status, r.code], [404, 'not_found']);
    assert.equal(f.downloads.length, 0);
});

test('foreign URL → 400 source_not_allowed (no SSRF fetch)', async () => {
    const f = fakeDeps();
    const r = await trimVideo('user_1', req({ source: { kind: 'url', url: 'https://evil.example.com/a.mp4' } }), f.deps);
    assert.deepEqual(r.ok ? null : [r.status, r.code], [400, 'source_not_allowed']);
    assert.equal(f.downloads.length, 0);
});

test('URL of one of the user\'s own library rows is allowed even off our CDN', async () => {
    const f = fakeDeps({ owned: true });
    const r = await trimVideo('user_1', req({ source: { kind: 'url', url: 'https://provider.cdn/x.mp4' } }), f.deps);
    assert.ok(r.ok);
    assert.equal(r.item.sourceId, 'gen_1');
});

test('own storage URL is allowed', async () => {
    const f = fakeDeps();
    const r = await trimVideo('user_1', req({ source: { kind: 'url', url: 'https://cdn.flypic.ai/uploads/u/clip.mov' } }), f.deps);
    assert.ok(r.ok);
    assert.equal(r.item.sourceId, null);
    assert.match(String(f.created[0].prompt), /^Trimmed 0:02\.0–0:12\.0/);
});

test('missing ffmpeg → 503 ffmpeg_unavailable and temp dir still removed', async () => {
    const f = fakeDeps({ missing: true });
    const r = await trimVideo('user_1', req(), f.deps);
    assert.deepEqual(r.ok ? null : [r.status, r.code], [503, 'ffmpeg_unavailable']);
    assert.equal(f.removed(), 1);
});

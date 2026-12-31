/**
 * Server-side source-video length, read from the MP4/MOV `moov/mvhd` box with
 * a few HTTP Range requests (no ffmpeg in the image, no full download).
 *
 * The client's `videoDurationSec` hint can be stale (a trimmed upload sent
 * with the original clip's length — e.g. 27s for a 15s `_cut` file), and the
 * combined reference + output cap (Wan 3.0) is only enforceable with the real
 * length. Returns null for anything it can't read (webm, no Range support,
 * timeouts) — callers then fall back to the hint.
 */

const HEAD_BYTES = 64 * 1024;
const MAX_MOOV_BYTES = 8 * 1024 * 1024;
const MAX_BOXES = 32;

type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

async function range(fetcher: Fetcher, url: string, start: number, end: number, signal: AbortSignal): Promise<{ buf: Buffer; total: number | null } | null> {
    const res = await fetcher(url, { headers: { Range: `bytes=${start}-${end}` }, signal, cache: 'no-store' });
    if (res.status !== 206 && !(res.status === 200 && start === 0)) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    const cr = res.headers.get('content-range');
    const m = cr?.match(/\/(\d+)\s*$/);
    const total = m ? Number(m[1]) : res.status === 200 ? buf.length : null;
    // A 200 is the whole file — only usable when we asked from 0.
    return { buf: res.status === 200 ? buf.subarray(0, end - start + 1) : buf, total };
}

/** Seconds from an `mvhd` payload (after the 8-byte box header). */
export function mvhdSeconds(p: Buffer): number | null {
    if (p.length < 20) return null;
    const version = p[0];
    let timescale: number;
    let duration: number;
    if (version === 1) {
        if (p.length < 32) return null;
        timescale = p.readUInt32BE(20);
        duration = Number(p.readBigUInt64BE(24));
    } else {
        timescale = p.readUInt32BE(12);
        duration = p.readUInt32BE(16);
    }
    if (!timescale || !Number.isFinite(duration) || duration <= 0) return null;
    return duration / timescale;
}

/** Find `mvhd` among the direct children of a `moov` payload. */
export function secondsFromMoov(moov: Buffer): number | null {
    let o = 0;
    while (o + 8 <= moov.length) {
        let size = moov.readUInt32BE(o);
        const type = moov.toString('latin1', o + 4, o + 8);
        let header = 8;
        if (size === 1) {
            if (o + 16 > moov.length) return null;
            size = Number(moov.readBigUInt64BE(o + 8));
            header = 16;
        } else if (size === 0) size = moov.length - o;
        if (size < header) return null;
        if (type === 'mvhd') return mvhdSeconds(moov.subarray(o + header, Math.min(moov.length, o + size)));
        o += size;
    }
    return null;
}

/** Length in seconds of an MP4/MOV at `url`, or null when it can't be read. */
export async function probeVideoDurationSec(
    url: string,
    opts: { fetcher?: Fetcher; timeoutMs?: number } = {}
): Promise<number | null> {
    if (!/^https?:\/\//i.test(url)) return null;
    const fetcher: Fetcher = opts.fetcher ?? ((u, i) => fetch(u, i));
    const signal = AbortSignal.timeout(opts.timeoutMs ?? 5000);
    try {
        const head = await range(fetcher, url, 0, HEAD_BYTES - 1, signal);
        if (!head) return null;
        const total = head.total;
        let buf = head.buf;
        let bufStart = 0;
        let o = 0;
        for (let i = 0; i < MAX_BOXES; i++) {
            if (total != null && o + 8 > total) return null;
            // Make sure the 16-byte header at `o` is in hand.
            if (o < bufStart || o + 16 > bufStart + buf.length) {
                const next = await range(fetcher, url, o, o + 15, signal);
                if (!next || next.buf.length < 8) return null;
                buf = next.buf;
                bufStart = o;
            }
            const at = o - bufStart;
            let size = buf.readUInt32BE(at);
            const type = buf.toString('latin1', at + 4, at + 8);
            let header = 8;
            if (size === 1) {
                if (at + 16 > buf.length) return null;
                size = Number(buf.readBigUInt64BE(at + 8));
                header = 16;
            } else if (size === 0) {
                if (total == null) return null;
                size = total - o;
            }
            if (size < header) return null;
            if (type === 'moov') {
                if (size > MAX_MOOV_BYTES) return null;
                const end = o + size;
                const moov = end <= bufStart + buf.length
                    ? buf.subarray(at + header, end - bufStart)
                    : (await range(fetcher, url, o + header, end - 1, signal))?.buf;
                return moov ? secondsFromMoov(moov) : null;
            }
            o += size;
        }
        return null;
    } catch {
        return null;
    }
}

/** The real source length when readable, else the client's hint. */
export async function sourceVideoSeconds(url: string | null | undefined, hint: unknown, opts: { fetcher?: Fetcher } = {}): Promise<number | null> {
    const h = typeof hint === 'number' ? hint : typeof hint === 'string' ? parseFloat(hint) : NaN;
    const hinted = Number.isFinite(h) && h > 0 ? h : null;
    if (!url) return hinted;
    const probed = await probeVideoDurationSec(url, opts);
    return probed ?? hinted;
}

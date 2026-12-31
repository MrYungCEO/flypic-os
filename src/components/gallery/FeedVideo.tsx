'use client';

/**
 * FeedVideo — a grid/feed tile for a video generation.
 *
 * Why this exists: video rows keep their .mp4 in Generation.imageUrl, and the
 * media host (Tigris) serves HTTP/1.1 with most files' `moov` atom at the END
 * of the file. Every `<video preload="metadata">` therefore has to open a
 * streaming request plus a second range request for the tail. With 8+ videos
 * mounted at once, they used up Chrome's 6-sockets-per-host HTTP/1.1 pool,
 * so most tiles (and the focus-view player) stayed at readyState 0 forever,
 * and images on the same host failed.
 *
 * Fixes here:
 *  - mount the <video> only near the viewport (IntersectionObserver)
 *  - a page-wide limiter allows only a few videos to fetch metadata at once
 *  - skeleton while loading, error state with retry, duration badge
 *  - muted inline preview: plays on hover (pointer devices) or while mostly
 *    on screen (touch devices, which have no hover)
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Play, RotateCw } from 'lucide-react';
import { formatPlayback } from '@/lib/generation-meta';

// ── Page-wide metadata-load limiter ─────────────────────────────────────────
const MAX_CONCURRENT_LOADS = 3;
let activeLoads = 0;
const waiters: Array<() => void> = [];

/** Calls onGrant(release) when a slot frees up; returns a cancel function. */
function requestLoadSlot(onGrant: (release: () => void) => void): () => void {
  let granted = false;
  let cancelled = false;
  const grant = () => {
    if (cancelled) return;
    granted = true;
    activeLoads++;
    let released = false;
    onGrant(() => {
      if (released) return;
      released = true;
      activeLoads--;
      const next = waiters.shift();
      if (next) next();
    });
  };
  if (activeLoads < MAX_CONCURRENT_LOADS) grant();
  else waiters.push(grant);
  return () => {
    cancelled = true;
    if (!granted) {
      const i = waiters.indexOf(grant);
      if (i >= 0) waiters.splice(i, 1);
    }
  };
}

type LoadState = 'idle' | 'queued' | 'loading' | 'ready' | 'error';

export interface FeedVideoProps {
  src: string;
  /** Play the muted preview (e.g. the card is hovered). */
  active?: boolean;
  className?: string;
  /** Reported once metadata is known. */
  onMetadata?: (info: { durationSec: number; width: number; height: number }) => void;
  /** Hide the built-in duration badge (the card renders its own). */
  hideBadge?: boolean;
}

export function FeedVideo({ src, active = false, className = '', onMetadata, hideBadge = false }: FeedVideoProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const releaseRef = useRef<(() => void) | null>(null);
  const [near, setNear] = useState(false);
  const [onScreen, setOnScreen] = useState(false);
  const [state, setState] = useState<LoadState>('idle');
  const [duration, setDuration] = useState<number | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [touchOnly, setTouchOnly] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    setTouchOnly(window.matchMedia('(hover: none)').matches);
  }, []);

  // Near-viewport mount + mostly-visible tracking.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setNear(true);
      return;
    }
    const nearObs = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { rootMargin: '400px 0px' });
    const visObs = new IntersectionObserver(([e]) => setOnScreen(e.intersectionRatio >= 0.6), { threshold: [0, 0.6, 1] });
    nearObs.observe(el);
    visObs.observe(el);
    return () => {
      nearObs.disconnect();
      visObs.disconnect();
    };
  }, []);

  const release = useCallback(() => {
    releaseRef.current?.();
    releaseRef.current = null;
  }, []);

  // Queue for a load slot when near; drop the source when scrolled far away so
  // the decoder and socket go back to the pool.
  useEffect(() => {
    if (!near) {
      release();
      setState((s) => (s === 'error' ? s : 'idle'));
      return;
    }
    if (state === 'ready' || state === 'loading' || state === 'error') return;
    let cancelled = false;
    setState('queued');
    const cancel = requestLoadSlot((rel) => {
      if (cancelled) { rel(); return; }
      releaseRef.current?.();
      releaseRef.current = rel;
      setState('loading');
    });
    return () => {
      cancelled = true;
      cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [near, attempt]);

  useEffect(() => () => release(), [release]);

  // A stuck request should not hold a slot forever.
  useEffect(() => {
    if (state !== 'loading') return;
    const t = setTimeout(release, 15000);
    return () => clearTimeout(t);
  }, [state, release]);

  const shouldPlay = state === 'ready' && (active || (touchOnly && onScreen));
  useEffect(() => {
    const v = videoRef.current;
    if (!v || state !== 'ready') return;
    if (shouldPlay) {
      v.play().catch(() => { /* autoplay refused — stays on first frame */ });
    } else if (!v.paused) {
      v.pause();
      try { v.currentTime = 0.1; } catch { /* ignore */ }
    }
  }, [shouldPlay, state]);

  const mounted = near && (state === 'loading' || state === 'ready');

  return (
    <div ref={wrapRef} className={`relative w-full h-full bg-black/60 ${className}`}>
      {mounted && (
        <video
          key={attempt}
          ref={videoRef}
          src={`${src}#t=0.1`}
          muted
          loop
          playsInline
          preload="metadata"
          disablePictureInPicture
          aria-hidden="true"
          className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-500 ${state === 'ready' ? 'opacity-100' : 'opacity-0'}`}
          onLoadedMetadata={(e) => {
            const v = e.currentTarget;
            if (Number.isFinite(v.duration)) setDuration(v.duration);
            onMetadata?.({ durationSec: v.duration, width: v.videoWidth, height: v.videoHeight });
          }}
          onLoadedData={() => {
            setState('ready');
            release();
          }}
          onError={() => {
            setState('error');
            release();
          }}
        />
      )}

      {/* Skeleton */}
      {state !== 'ready' && state !== 'error' && (
        <div className="absolute inset-0 overflow-hidden" aria-hidden="true">
          <div className="absolute inset-0 bg-gradient-to-br from-white/[0.05] via-white/[0.02] to-white/[0.05]" />
          <div className="absolute inset-0 -translate-x-full animate-[feedShimmer_1.6s_ease-in-out_infinite] bg-gradient-to-r from-transparent via-white/[0.07] to-transparent" />
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="w-9 h-9 rounded-full border border-white/10 bg-black/30 backdrop-blur-sm flex items-center justify-center">
              <Play className="w-3.5 h-3.5 text-white/50 translate-x-[1px]" />
            </div>
          </div>
        </div>
      )}

      {/* Error */}
      {state === 'error' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-rose-950/40 to-black/70 text-center px-3">
          <AlertTriangle className="w-5 h-5 text-rose-300/80" />
          <span className="text-[10px] uppercase tracking-[0.14em] text-white/60">Video unavailable</span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setState('idle');
              setAttempt((a) => a + 1);
            }}
            className="pointer-events-auto inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-[10px] font-medium text-white/80 hover:bg-white/10"
          >
            <RotateCw className="w-3 h-3" /> Retry
          </button>
        </div>
      )}

      {!hideBadge && duration != null && state === 'ready' && (
        <span className="absolute bottom-2 right-2 rounded-md bg-black/60 px-1.5 py-0.5 font-mono text-[10px] text-white/90 backdrop-blur-sm">
          {formatPlayback(duration)}
        </span>
      )}
    </div>
  );
}

export default FeedVideo;

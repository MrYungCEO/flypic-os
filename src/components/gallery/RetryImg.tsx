'use client';

/**
 * RetryImg — feed tile image: loads a resized thumbnail first (see
 * lib/media-thumb), shows a skeleton until it arrives, and retries
 * automatically (original file, then cache-busted original). A single dropped
 * connection (mobile handoff, ERR_NETWORK_CHANGED) used to leave a
 * permanently broken tile showing raw alt text.
 */

import React, { useEffect, useState } from 'react';
import { ImageOff, RotateCw } from 'lucide-react';
import { thumbUrl, type ThumbWidth } from '@/lib/media-thumb';

const MAX_RETRIES = 3;

/** Attempt 0 = resized thumbnail; later attempts = the original file. */
function srcForAttempt(src: string, attempt: number, thumb: ThumbWidth | false): string {
  if (attempt === 0) return thumb ? thumbUrl(src, thumb) : src;
  if (attempt === 1 || /^(data|blob):/.test(src)) return src;
  return `${src}${src.includes('?') ? '&' : '?'}r=${attempt}`;
}

export interface RetryImgProps {
  src: string;
  alt: string;
  className?: string;
  eager?: boolean;
  highPriority?: boolean;
  /** Resized thumbnail width, or false for the original file. */
  thumb?: ThumbWidth | false;
}

export function RetryImg({ src, alt, className = '', eager = false, highPriority = false, thumb = 640 }: RetryImgProps) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    setAttempt(0);
    setState('loading');
  }, [src]);

  return (
    <>
      {state === 'loading' && (
        <div className="absolute inset-0 overflow-hidden" aria-hidden="true">
          <div className="absolute inset-0 animate-[feedShimmer_1.6s_ease-in-out_infinite] bg-gradient-to-r from-transparent via-white/[0.06] to-transparent" />
        </div>
      )}
      {state === 'error' ? (
        <div className="flex h-full min-h-[120px] w-full flex-col items-center justify-center gap-2 text-white/40">
          <ImageOff className="h-5 w-5" />
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setState('loading');
              setAttempt((a) => a + 1);
            }}
            className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-[10px] font-medium text-white/75 hover:bg-white/10"
          >
            <RotateCw className="h-3 w-3" /> Retry
          </button>
        </div>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={attempt}
          src={srcForAttempt(src, attempt, thumb)}
          alt={alt}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          // @ts-expect-error - fetchpriority is a valid html attribute
          fetchpriority={highPriority ? 'high' : 'auto'}
          draggable={false}
          className={`${className} ${state === 'ready' ? 'opacity-100' : 'opacity-0'} transition-[opacity,transform] duration-500 ease-out`}
          onLoad={() => setState('ready')}
          onError={() => {
            if (attempt < MAX_RETRIES) {
              // Thumbnail failed → try the original right away; then back off.
              setTimeout(() => setAttempt((a) => a + 1), attempt === 0 ? 0 : 800 * attempt);
            } else {
              setState('error');
            }
          }}
        />
      )}
    </>
  );
}

export default RetryImg;

'use client';

import { useEffect, useRef } from 'react';

interface BounceCardsProps {
  className?: string;
  images?: string[];
  containerWidth?: number;
  containerHeight?: number;
  animationDelay?: number;
  animationStagger?: number;
  easeType?: string;
  transformStyles?: string[];
  enableHover?: boolean;
  inView?: boolean; // When provided, only animate when true
}

const SPRING_EASING = 'cubic-bezier(0.34, 1.56, 0.64, 1)';
const HOVER_EASING = 'cubic-bezier(0.34, 1.4, 0.64, 1)';

function withScale(base: string, scale: number): string {
  return base === 'none' ? `scale(${scale})` : `${base} scale(${scale})`;
}

export default function BounceCards({
  className = '',
  images = [],
  containerWidth = 400,
  containerHeight = 400,
  animationDelay = 0.5,
  animationStagger = 0.06,
  easeType = 'elastic.out(1, 0.8)',
  transformStyles = [
    'rotate(10deg) translate(-170px)',
    'rotate(5deg) translate(-85px)',
    'rotate(-3deg)',
    'rotate(-10deg) translate(85px)',
    'rotate(2deg) translate(170px)',
  ],
  enableHover = true,
  inView,
}: BounceCardsProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const hasAnimated = useRef(false);

  // If inView is not provided, animate immediately (backwards compatible)
  // If inView is provided, wait until it becomes true
  const shouldAnimate = inView === undefined ? true : inView;
  const isElastic = easeType.includes('elastic');

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !shouldAnimate || hasAnimated.current) return;
    hasAnimated.current = true;

    const cards = [...container.querySelectorAll<HTMLElement>('.bc-card')];
    const animations: Animation[] = [];
    cards.forEach((el, i) => {
      const base = transformStyles[i] || 'none';
      const keyframes: Keyframe[] = isElastic
        ? [
            { transform: withScale(base, 0), offset: 0 },
            { transform: withScale(base, 1.08), offset: 0.65 },
            { transform: withScale(base, 0.97), offset: 0.85 },
            { transform: withScale(base, 1), offset: 1 },
          ]
        : [
            { transform: withScale(base, 0) },
            { transform: withScale(base, 1) },
          ];
      const anim = el.animate(keyframes, {
        duration: isElastic ? 750 : 500,
        delay: Math.max(0, (animationDelay + i * animationStagger) * 1000),
        easing: SPRING_EASING,
        fill: 'backwards',
      });
      animations.push(anim);
    });

    return () => {
      animations.forEach(a => a.cancel());
    };
  }, [shouldAnimate, animationStagger, isElastic, animationDelay, transformStyles]);

  const getNoRotation = (t: string) => (/rotate\([\s\S]*?\)/.test(t) ? t.replace(/rotate\([\s\S]*?\)/, 'rotate(0deg)') : `${t} rotate(0deg)`);

  const getPushed = (base: string, offset: number) => {
    const m = base.match(/translate\(([-0-9.]+)px\)/);
    if (m) return base.replace(/translate\(([-0-9.]+)px\)/, `translate(${parseFloat(m[1]) + offset}px)`);
    return base === 'none' ? `translate(${offset}px)` : `${base} translate(${offset}px)`;
  };

  const pushSiblings = (idx: number) => {
    if (!enableHover || !containerRef.current) return;
    images.forEach((_, i) => {
      const target = containerRef.current?.querySelector<HTMLElement>(`.bc-card-${i}`);
      if (!target) return;
      const base = transformStyles[i] || 'none';
      target.style.transition = `transform 400ms ${HOVER_EASING}`;
      if (i === idx) {
        target.style.transitionDelay = '0ms';
        target.style.transform = getNoRotation(base);
      } else {
        const offset = i < idx ? -160 : 160;
        target.style.transitionDelay = `${Math.abs(idx - i) * 50}ms`;
        target.style.transform = getPushed(base, offset);
      }
    });
  };

  const resetSiblings = () => {
    if (!enableHover || !containerRef.current) return;
    images.forEach((_, i) => {
      const target = containerRef.current?.querySelector<HTMLElement>(`.bc-card-${i}`);
      if (!target) return;
      target.style.transition = `transform 400ms ${HOVER_EASING}`;
      target.style.transitionDelay = '0ms';
      target.style.transform = transformStyles[i] || 'none';
    });
  };

  return (
    <div className={`relative flex justify-center items-center ${className}`} ref={containerRef} style={{ width: containerWidth, height: containerHeight }}>
      {images.map((src, idx) => (
        <div
          key={idx}
          className={`bc-card bc-card-${idx} absolute rounded-[20px] overflow-hidden border-4 border-white/90 shadow-xl`}
          style={{ width: 180, aspectRatio: '1', transform: transformStyles[idx] ?? 'none', willChange: 'transform' }}
          onMouseEnter={() => pushSiblings(idx)}
          onMouseLeave={resetSiblings}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="w-full h-full object-cover" src={src} alt="" />
        </div>
      ))}
    </div>
  );
}

'use client';

import { useEffect, useRef } from 'react';

class Pixel {
  width: number; height: number; ctx: CanvasRenderingContext2D;
  x: number; y: number; color: string; speed: number; size = 0;
  sizeStep: number; minSize = 0.5; maxSizeInteger = 2; maxSize: number;
  delay: number; counter = 0; counterStep: number;
  isIdle = false; isReverse = false; isShimmer = false;

  constructor(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D, x: number, y: number, color: string, speed: number, delay: number) {
    this.width = canvas.width; this.height = canvas.height; this.ctx = ctx;
    this.x = x; this.y = y; this.color = color;
    this.speed = (Math.random() * 0.8 + 0.1) * speed;
    this.sizeStep = Math.random() * 0.4;
    this.maxSize = Math.random() * (this.maxSizeInteger - this.minSize) + this.minSize;
    this.delay = delay;
    this.counterStep = Math.random() * 4 + (this.width + this.height) * 0.01;
  }

  draw() {
    const off = this.maxSizeInteger * 0.5 - this.size * 0.5;
    this.ctx.fillStyle = this.color;
    this.ctx.fillRect(this.x + off, this.y + off, this.size, this.size);
  }

  appear() {
    this.isIdle = false;
    if (this.counter <= this.delay) { this.counter += this.counterStep; return; }
    if (this.size >= this.maxSize) this.isShimmer = true;
    if (this.isShimmer) this.shimmer(); else this.size += this.sizeStep;
    this.draw();
  }

  disappear() {
    this.isShimmer = false; this.counter = 0;
    if (this.size <= 0) { this.isIdle = true; return; }
    this.size -= 0.1;
    this.draw();
  }

  shimmer() {
    if (this.size >= this.maxSize) this.isReverse = true;
    else if (this.size <= this.minSize) this.isReverse = false;
    this.size += this.isReverse ? -this.speed : this.speed;
  }
}

const VARIANTS: Record<string, { activeColor: string | null; gap: number; speed: number; colors: string; noFocus: boolean }> = {
  default: { activeColor: null, gap: 5, speed: 35, colors: '#f8fafc,#f1f5f9,#cbd5e1', noFocus: false },
  blue: { activeColor: '#e0f2fe', gap: 10, speed: 25, colors: '#e0f2fe,#7dd3fc,#0ea5e9', noFocus: false },
  purple: { activeColor: '#e9d5ff', gap: 8, speed: 30, colors: '#c084fc,#a855f7,#7c3aed', noFocus: false },
  pink: { activeColor: '#fecdd3', gap: 6, speed: 80, colors: '#fecdd3,#fda4af,#e11d48', noFocus: true },
  amber: { activeColor: '#fef08a', gap: 5, speed: 25, colors: '#fef08a,#fde047,#f59e0b', noFocus: false },
  emerald: { activeColor: '#a7f3d0', gap: 7, speed: 30, colors: '#6ee7b7,#34d399,#10b981', noFocus: false },
};

interface PixelCardProps {
  variant?: string;
  gap?: number;
  speed?: number;
  colors?: string;
  noFocus?: boolean;
  className?: string;
  children?: React.ReactNode;
}

export default function PixelCard({ variant = 'default', gap, speed, colors, noFocus, className = '', children }: PixelCardProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pixelsRef = useRef<Pixel[]>([]);
  const animationRef = useRef<number>(0);
  const timePreviousRef = useRef(0);
  const reducedMotion = useRef(false);

  const cfg = VARIANTS[variant] || VARIANTS.default;
  const fGap = gap ?? cfg.gap;
  const fSpeed = speed ?? cfg.speed;
  const fColors = colors ?? cfg.colors;
  const fNoFocus = noFocus ?? cfg.noFocus;

  const initPixels = () => {
    if (!containerRef.current || !canvasRef.current) return;
    reducedMotion.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const rect = containerRef.current.getBoundingClientRect();
    const w = Math.floor(rect.width), h = Math.floor(rect.height);
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;
    canvasRef.current.width = w; canvasRef.current.height = h;
    canvasRef.current.style.width = `${w}px`; canvasRef.current.style.height = `${h}px`;

    const arr = fColors.split(',');
    const pxs: Pixel[] = [];
    const throttle = 0.001;
    const effectiveSpeed = reducedMotion.current ? 0 : Math.min(fSpeed, 100) * throttle;

    for (let x = 0; x < w; x += fGap) {
      for (let y = 0; y < h; y += fGap) {
        const color = arr[Math.floor(Math.random() * arr.length)];
        const dx = x - w / 2, dy = y - h / 2;
        const delay = reducedMotion.current ? 0 : Math.sqrt(dx * dx + dy * dy);
        pxs.push(new Pixel(canvasRef.current, ctx, x, y, color, effectiveSpeed, delay));
      }
    }
    pixelsRef.current = pxs;
  };

  const doAnimate = (fnName: 'appear' | 'disappear') => {
    animationRef.current = requestAnimationFrame(() => doAnimate(fnName));
    const now = performance.now();
    if (now - timePreviousRef.current < 1000 / 60) return;
    timePreviousRef.current = now;

    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx || !canvasRef.current) return;
    ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);

    let allIdle = true;
    for (const px of pixelsRef.current) { px[fnName](); if (!px.isIdle) allIdle = false; }
    if (allIdle) cancelAnimationFrame(animationRef.current);
  };

  const handleAnimation = (name: 'appear' | 'disappear') => {
    cancelAnimationFrame(animationRef.current);
    animationRef.current = requestAnimationFrame(() => doAnimate(name));
  };

  useEffect(() => {
    initPixels();
    const ro = new ResizeObserver(() => initPixels());
    if (containerRef.current) ro.observe(containerRef.current);
    return () => { ro.disconnect(); cancelAnimationFrame(animationRef.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fGap, fSpeed, fColors, fNoFocus]);

  return (
    <div
      ref={containerRef}
      className={`pixel-card ${className}`}
      onMouseEnter={() => handleAnimation('appear')}
      onMouseLeave={() => handleAnimation('disappear')}
      onFocus={fNoFocus ? undefined : (e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) handleAnimation('appear'); }}
      onBlur={fNoFocus ? undefined : (e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) handleAnimation('disappear'); }}
      tabIndex={fNoFocus ? -1 : 0}
    >
      <canvas className="pixel-canvas" ref={canvasRef} />
      {children}
    </div>
  );
}

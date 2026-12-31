'use client';

import { useRef, useEffect } from 'react';

function lerp(a: number, b: number, n: number) { return (1 - n) * a + n * b; }

function getLocalPointerPos(e: MouseEvent | TouchEvent, rect: DOMRect) {
  const touch = 'touches' in e ? e.touches[0] : undefined;
  const clientX = touch ? touch.clientX : (e as MouseEvent).clientX;
  const clientY = touch ? touch.clientY : (e as MouseEvent).clientY;
  return { x: clientX - rect.left, y: clientY - rect.top };
}

function getMouseDistance(p1: { x: number; y: number }, p2: { x: number; y: number }) {
  return Math.hypot(p1.x - p2.x, p1.y - p2.y);
}

class ImageItem {
  DOM: { el: HTMLElement; inner: HTMLElement | null };
  rect: DOMRect | null = null;
  private onResize: () => void;

  constructor(el: HTMLElement) {
    this.DOM = { el, inner: el.querySelector('.trail-img-inner') };
    this.getRect();
    this.onResize = () => {
      this.DOM.el.getAnimations().forEach(a => a.cancel());
      this.DOM.el.style.transform = 'translate3d(0px, 0px, 0px) scale(1)';
      this.DOM.el.style.opacity = '0';
      this.getRect();
    };
    window.addEventListener('resize', this.onResize);
  }

  getRect() {
    this.rect = this.DOM.el.getBoundingClientRect();
  }

  destroy() {
    window.removeEventListener('resize', this.onResize);
    this.DOM.el.getAnimations().forEach(a => a.cancel());
  }
}

class TrailEngine {
  container: HTMLElement;
  images: ImageItem[];
  imagesTotal: number;
  imgPosition = 0;
  zIndexVal = 1;
  activeImagesCount = 0;
  isIdle = true;
  threshold = 80;
  mousePos = { x: 0, y: 0 };
  lastMousePos = { x: 0, y: 0 };
  cacheMousePos = { x: 0, y: 0 };
  private frameId: number | null = null;
  private destroyed = false;
  private handleMove: (ev: MouseEvent | TouchEvent) => void;
  private initRender: (ev: MouseEvent | TouchEvent) => void;

  constructor(container: HTMLElement) {
    this.container = container;
    this.container.style.perspective = '1000px';
    this.images = [...container.querySelectorAll('.trail-img')].map(el => new ImageItem(el as HTMLElement));
    this.imagesTotal = this.images.length;

    this.handleMove = (ev: MouseEvent | TouchEvent) => {
      const rect = container.getBoundingClientRect();
      this.mousePos = getLocalPointerPos(ev, rect);
    };
    container.addEventListener('mousemove', this.handleMove);
    container.addEventListener('touchmove', this.handleMove, { passive: true });

    this.initRender = (ev: MouseEvent | TouchEvent) => {
      const rect = container.getBoundingClientRect();
      this.mousePos = getLocalPointerPos(ev, rect);
      this.cacheMousePos = { ...this.mousePos };
      this.frameId = requestAnimationFrame(() => this.render());
      container.removeEventListener('mousemove', this.initRender);
      container.removeEventListener('touchmove', this.initRender);
    };
    container.addEventListener('mousemove', this.initRender);
    container.addEventListener('touchmove', this.initRender, { passive: true });
  }

  render() {
    if (this.destroyed) return;
    const distance = getMouseDistance(this.mousePos, this.lastMousePos);
    this.cacheMousePos.x = lerp(this.cacheMousePos.x, this.mousePos.x, 0.1);
    this.cacheMousePos.y = lerp(this.cacheMousePos.y, this.mousePos.y, 0.1);
    if (distance > this.threshold) {
      this.showNextImage();
      this.lastMousePos = { ...this.mousePos };
    }
    if (this.isIdle && this.zIndexVal !== 1) this.zIndexVal = 1;
    this.frameId = requestAnimationFrame(() => this.render());
  }

  showNextImage() {
    if (this.imagesTotal === 0) return;
    const rect = this.container.getBoundingClientRect();
    const centerX = rect.width / 2 || 1;
    const centerY = rect.height / 2 || 1;
    const relX = this.mousePos.x - centerX;
    const relY = this.mousePos.y - centerY;
    const distFromCenter = Math.sqrt(relX * relX + relY * relY);
    const maxDist = Math.sqrt(centerX * centerX + centerY * centerY) || 1;
    const proportion = distFromCenter / maxDist;
    const zValue = proportion * 1200 - 600;
    const normalizedZ = (zValue + 600) / 1200;
    const brightness = 0.2 + normalizedZ * 2.3;
    const rotX = -(relY / centerY) * 30;
    const rotY = (relX / centerX) * 30;
    const scale = 1 + zValue / 1000;

    ++this.zIndexVal;
    this.imgPosition = this.imgPosition < this.imagesTotal - 1 ? this.imgPosition + 1 : 0;
    const img = this.images[this.imgPosition];
    if (!img?.rect) return;

    const el = img.DOM.el;
    el.getAnimations().forEach(a => a.cancel());

    const startX = this.cacheMousePos.x - img.rect.width / 2;
    const startY = this.cacheMousePos.y - img.rect.height / 2;
    const endX = this.mousePos.x - img.rect.width / 2;
    const endY = this.mousePos.y - img.rect.height / 2;
    const midX = lerp(startX, endX, 0.75);
    const midY = lerp(startY, endY, 0.75);

    el.style.zIndex = String(this.zIndexVal);
    el.style.filter = `brightness(${brightness})`;

    this.activeImagesCount++;
    this.isIdle = false;

    const anim = el.animate(
      [
        {
          offset: 0,
          opacity: 1,
          transform: `translate3d(${startX}px, ${startY}px, 0px) scale(${scale}) rotateX(${rotX}deg) rotateY(${rotY}deg)`,
          easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
        },
        {
          offset: 0.3,
          opacity: 1,
          transform: `translate3d(${midX}px, ${midY}px, 0px) scale(${scale}) rotateX(${rotX}deg) rotateY(${rotY}deg)`,
          easing: 'cubic-bezier(0.25, 0.46, 0.45, 0.94)',
        },
        {
          offset: 0.7,
          opacity: 0,
          transform: `translate3d(${endX}px, ${endY}px, -800px) scale(${scale}) rotateX(${rotX}deg) rotateY(${rotY}deg)`,
        },
        {
          offset: 1,
          opacity: 0,
          transform: `translate3d(${endX}px, ${endY}px, -800px) scale(${scale}) rotateX(${rotX}deg) rotateY(${rotY}deg)`,
        },
      ],
      { duration: 1000, fill: 'forwards' },
    );

    const onDone = () => {
      this.activeImagesCount = Math.max(0, this.activeImagesCount - 1);
      if (this.activeImagesCount === 0) this.isIdle = true;
    };
    anim.onfinish = onDone;
    anim.oncancel = onDone;
  }

  destroy() {
    this.destroyed = true;
    if (this.frameId !== null) cancelAnimationFrame(this.frameId);
    this.container.removeEventListener('mousemove', this.handleMove);
    this.container.removeEventListener('touchmove', this.handleMove);
    this.container.removeEventListener('mousemove', this.initRender);
    this.container.removeEventListener('touchmove', this.initRender);
    this.images.forEach(img => img.destroy());
  }
}

interface ImageTrailProps {
  items: string[];
}

export default function ImageTrail({ items = [] }: ImageTrailProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current || items.length === 0) return;
    const engine = new TrailEngine(containerRef.current);
    return () => engine.destroy();
  }, [items]);

  return (
    <div className="w-full h-full relative z-10 overflow-hidden" ref={containerRef}>
      {items.map((url, i) => (
        <div className="trail-img" key={i} style={{ width: '190px', aspectRatio: '1.1', borderRadius: '15px', position: 'absolute', top: 0, left: 0, opacity: 0, overflow: 'hidden', willChange: 'transform, filter' }}>
          <div className="trail-img-inner" style={{ backgroundImage: `url(${url})`, backgroundPosition: '50% 50%', backgroundSize: 'cover', width: 'calc(100% + 20px)', height: 'calc(100% + 20px)', position: 'absolute', top: '-10px', left: '-10px' }} />
        </div>
      ))}
    </div>
  );
}

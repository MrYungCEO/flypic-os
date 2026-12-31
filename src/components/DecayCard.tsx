'use client';

import { useEffect, useRef } from 'react';

interface DecayCardProps {
  width?: number;
  height?: number;
  image?: string;
  children?: React.ReactNode;
  filterId?: string;
}

export default function DecayCard({ width = 300, height = 400, image = '', children, filterId = 'imgFilter' }: DecayCardProps) {
  const svgRef = useRef<HTMLDivElement>(null);
  const displacementMapRef = useRef<SVGFEDisplacementMapElement>(null);
  const initX = typeof window !== 'undefined' ? window.innerWidth / 2 : 0;
  const initY = typeof window !== 'undefined' ? window.innerHeight / 2 : 0;
  const cursor = useRef({ x: initX, y: initY });
  const cachedCursor = useRef({ x: initX, y: initY });
  const winsize = useRef({ width: typeof window !== 'undefined' ? window.innerWidth : 1920, height: typeof window !== 'undefined' ? window.innerHeight : 1080 });

  useEffect(() => {
    const lerp = (a: number, b: number, n: number) => (1 - n) * a + n * b;
    const map = (x: number, a: number, b: number, c: number, d: number) => ((x - a) * (d - c)) / (b - a) + c;
    const distance = (x1: number, x2: number, y1: number, y2: number) => Math.hypot(x1 - x2, y1 - y2);

    const handleResize = () => { winsize.current = { width: window.innerWidth, height: window.innerHeight }; };
    const handleMouseMove = (ev: MouseEvent) => { cursor.current = { x: ev.clientX, y: ev.clientY }; };

    window.addEventListener('resize', handleResize);
    window.addEventListener('mousemove', handleMouseMove);

    const imgValues = { imgTransforms: { x: 0, y: 0, rz: 0 }, displacementScale: 0 };
    let frameId: number;

    const render = () => {
      frameId = requestAnimationFrame(render);
      const bound = 50;
      let targetX = lerp(imgValues.imgTransforms.x, map(cursor.current.x, 0, winsize.current.width, -120, 120), 0.1);
      let targetY = lerp(imgValues.imgTransforms.y, map(cursor.current.y, 0, winsize.current.height, -120, 120), 0.1);
      const targetRz = lerp(imgValues.imgTransforms.rz, map(cursor.current.x, 0, winsize.current.width, -10, 10), 0.1);

      if (targetX > bound) targetX = bound + (targetX - bound) * 0.2;
      if (targetX < -bound) targetX = -bound + (targetX + bound) * 0.2;
      if (targetY > bound) targetY = bound + (targetY - bound) * 0.2;
      if (targetY < -bound) targetY = -bound + (targetY + bound) * 0.2;

      imgValues.imgTransforms = { x: targetX, y: targetY, rz: targetRz };

      if (svgRef.current) {
        svgRef.current.style.transform = `translate3d(${targetX}px, ${targetY}px, 0px) rotate(${targetRz}deg)`;
      }

      const dist = distance(cachedCursor.current.x, cursor.current.x, cachedCursor.current.y, cursor.current.y);
      imgValues.displacementScale = lerp(imgValues.displacementScale, map(dist, 0, 200, 0, 400), 0.06);

      if (displacementMapRef.current) {
        displacementMapRef.current.setAttribute('scale', String(imgValues.displacementScale));
      }

      cachedCursor.current = { ...cursor.current };
    };
    frameId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(frameId);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('mousemove', handleMouseMove);
    };
  }, []);

  return (
    <div className="relative" style={{ width: `${width}px`, height: `${height}px`, willChange: 'transform' }} ref={svgRef}>
      <svg viewBox="-60 -75 720 900" preserveAspectRatio="xMidYMid slice" className="relative w-full h-full block will-change-transform">
        <filter id={filterId}>
          <feTurbulence type="turbulence" baseFrequency="0.015" numOctaves="5" seed="4" stitchTiles="stitch" x="0%" y="0%" width="100%" height="100%" result="turbulence1" />
          <feDisplacementMap ref={displacementMapRef} in="SourceGraphic" in2="turbulence1" scale="0" xChannelSelector="R" yChannelSelector="B" x="0%" y="0%" width="100%" height="100%" result="displacementMap3" />
        </filter>
        <g>
          <image href={image} x="0" y="0" width="600" height="750" filter={`url(#${filterId})`} preserveAspectRatio="xMidYMid slice" />
        </g>
      </svg>
      {children && (
        <div className="absolute bottom-5 left-5 font-black text-4xl leading-tight tracking-tight text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.8)]" style={{ lineHeight: '1.1' }}>
          {children}
        </div>
      )}
    </div>
  );
}

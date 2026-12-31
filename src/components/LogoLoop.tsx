'use client';

import { useCallback, useEffect, useRef, useState, memo } from 'react';

interface LogoItem {
    node: React.ReactNode;
    label: string;
    color?: string; // accent gradient for glass back
}

interface LogoLoopProps {
    logos: LogoItem[];
    speed?: number;        // pixels per second
    direction?: 'left' | 'right';
    logoHeight?: number;
    gap?: number;
    hoverSpeed?: number;   // speed on hover (0 = pause)
    scaleOnHover?: boolean;
    fadeOut?: boolean;
    glassEffect?: boolean; // 3D glass icon hover
    monochrome?: boolean;  // white/gray only, no color
    className?: string;
}

const SMOOTH_TAU = 0.25;

function LogoLoop({
    logos,
    speed = 80,
    direction = 'left',
    logoHeight = 72,
    gap = 56,
    hoverSpeed = 0,
    scaleOnHover = true,
    fadeOut = true,
    glassEffect = true,
    monochrome = false,
    className = '',
}: LogoLoopProps) {
    const trackRef = useRef<HTMLDivElement>(null);
    const seqRef = useRef<HTMLUListElement>(null);
    const rafRef = useRef<number>(0);
    const offsetRef = useRef(0);
    const velocityRef = useRef(direction === 'left' ? speed : -speed);
    const hoveredRef = useRef(false);
    const lastTimeRef = useRef<number | null>(null);
    const [copies, setCopies] = useState(3);

    // Measure how many copies we need
    useEffect(() => {
        const seq = seqRef.current;
        const track = trackRef.current;
        if (!seq || !track) return;

        const measure = () => {
            const seqW = seq.getBoundingClientRect().width;
            const containerW = track.parentElement?.clientWidth || window.innerWidth;
            if (seqW > 0) {
                setCopies(Math.ceil(containerW / seqW) + 3);
            }
        };

        measure();
        const ro = new ResizeObserver(measure);
        ro.observe(track.parentElement || track);
        return () => ro.disconnect();
    }, [logos]);

    // Animation loop
    useEffect(() => {
        const track = trackRef.current;
        const seq = seqRef.current;
        if (!track || !seq) return;

        const targetSpeed = direction === 'left' ? speed : -speed;

        const animate = (ts: number) => {
            if (lastTimeRef.current === null) lastTimeRef.current = ts;
            const dt = Math.max(0, ts - lastTimeRef.current) / 1000;
            lastTimeRef.current = ts;

            const target = hoveredRef.current ? (direction === 'left' ? hoverSpeed : -hoverSpeed) : targetSpeed;
            const ease = 1 - Math.exp(-dt / SMOOTH_TAU);
            velocityRef.current += (target - velocityRef.current) * ease;

            offsetRef.current += velocityRef.current * dt;

            const seqW = seq.getBoundingClientRect().width;
            if (seqW > 0) {
                offsetRef.current = ((offsetRef.current % seqW) + seqW) % seqW;
            }

            track.style.transform = `translate3d(${-offsetRef.current}px, 0, 0)`;
            rafRef.current = requestAnimationFrame(animate);
        };

        rafRef.current = requestAnimationFrame(animate);
        return () => cancelAnimationFrame(rafRef.current);
    }, [speed, direction, hoverSpeed]);

    const onMouseEnter = useCallback(() => { hoveredRef.current = true; }, []);
    const onMouseLeave = useCallback(() => { hoveredRef.current = false; }, []);

    const renderItem = (item: LogoItem, idx: number, isFirst: boolean) => (
        <li
            key={idx}
            className="ll-item"
            style={{
                flex: '0 0 auto',
                marginRight: gap,
                height: logoHeight,
            }}
        >
            {glassEffect ? (
                <button
                    className="gi-btn"
                    type="button"
                    style={{ width: logoHeight, height: logoHeight, fontSize: logoHeight / 4.5 }}
                >
                    <span
                        className="gi-back"
                        style={{ background: monochrome ? 'linear-gradient(135deg, rgba(255,255,255,0.08), rgba(255,255,255,0.03))' : (item.color || 'linear-gradient(135deg, hsl(270,60%,40%), hsl(255,60%,30%))') }}
                    />
                    <span className="gi-front" style={monochrome ? { color: 'rgba(255,255,255,0.7)' } : undefined}>
                        <span className="gi-icon" style={monochrome ? { filter: 'grayscale(1) brightness(1.5)' } : undefined}>{item.node}</span>
                    </span>
                    <span className="gi-label">{item.label}</span>
                </button>
            ) : (
                <div
                    className={`flex flex-col items-center gap-2 transition-transform duration-300 ${scaleOnHover ? 'hover:scale-110' : ''}`}
                    style={{ height: logoHeight }}
                >
                    <div className="flex items-center justify-center flex-1">{item.node}</div>
                    <span className="text-[10px] text-neutral-500 font-medium tracking-wider uppercase">{item.label}</span>
                </div>
            )}
        </li>
    );

    return (
        <div
            className={`ll-container ${fadeOut ? 'll-fade' : ''} ${className}`}
            onMouseEnter={onMouseEnter}
            onMouseLeave={onMouseLeave}
        >
            <div className="ll-viewport">
                <div ref={trackRef} className="ll-track">
                    <ul ref={seqRef} className="ll-list">
                        {logos.map((logo, i) => renderItem(logo, i, true))}
                    </ul>
                    {Array.from({ length: copies }).map((_, c) => (
                        <ul key={c} className="ll-list" aria-hidden="true">
                            {logos.map((logo, i) => renderItem(logo, i, false))}
                        </ul>
                    ))}
                </div>
            </div>
        </div>
    );
}

export default memo(LogoLoop);

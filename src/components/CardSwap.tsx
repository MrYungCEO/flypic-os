'use client';

import React, { Children, cloneElement, forwardRef, isValidElement, useEffect, useMemo, useRef } from 'react';
import './CardSwap.css';

export const Card = forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement> & { customClass?: string }>(
    ({ customClass, ...rest }, ref) => (
        <div ref={ref} {...rest} className={`card ${customClass ?? ''} ${rest.className ?? ''}`.trim()} />
    )
);
Card.displayName = 'Card';

interface Slot {
    x: number;
    y: number;
    z: number;
    zIndex: number;
}

const makeSlot = (i: number, distX: number, distY: number, total: number): Slot => ({
    x: i * distX,
    y: -i * distY,
    z: -i * distX * 1.5,
    zIndex: total - i,
});

const slotTransform = (slot: Pick<Slot, 'x' | 'y' | 'z'>, skew: number) =>
    `translate(-50%, -50%) translate3d(${slot.x}px, ${slot.y}px, ${slot.z}px) skewY(${skew}deg)`;

const placeNow = (el: HTMLElement, slot: Slot, skew: number) => {
    el.style.transformOrigin = 'center center';
    el.style.transform = slotTransform(slot, skew);
    el.style.zIndex = String(slot.zIndex);
};

interface CardSwapProps {
    width?: number;
    height?: number;
    cardDistance?: number;
    verticalDistance?: number;
    delay?: number;
    pauseOnHover?: boolean;
    onCardClick?: (index: number) => void;
    skewAmount?: number;
    easing?: 'elastic' | 'smooth';
    children: React.ReactNode;
}

const CardSwap: React.FC<CardSwapProps> = ({
    width = 500,
    height = 400,
    cardDistance = 60,
    verticalDistance = 70,
    delay = 5000,
    pauseOnHover = false,
    onCardClick,
    skewAmount = 6,
    easing = 'elastic',
    children,
}) => {
    const config =
        easing === 'elastic'
            ? {
                cssEasing: 'cubic-bezier(0.34, 1.4, 0.64, 1)',
                durDropMs: 1400,
                durMoveMs: 1400,
                durReturnMs: 1400,
                promoteOverlap: 0.75,
                returnDelay: 0.08,
            }
            : {
                cssEasing: 'cubic-bezier(0.45, 0, 0.55, 1)',
                durDropMs: 800,
                durMoveMs: 800,
                durReturnMs: 800,
                promoteOverlap: 0.45,
                returnDelay: 0.2,
            };

    const childArr = useMemo(() => Children.toArray(children), [children]);
    const refs = useMemo(
        () => childArr.map(() => React.createRef<HTMLDivElement>()),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [childArr.length]
    );

    const order = useRef(Array.from({ length: childArr.length }, (_, i) => i));
    const activeAnims = useRef<Animation[]>([]);
    const pendingTimers = useRef<number[]>([]);
    const intervalRef = useRef<number | undefined>(undefined);
    const container = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const clearPending = () => {
            pendingTimers.current.forEach((id) => window.clearTimeout(id));
            pendingTimers.current = [];
            activeAnims.current.forEach((a) => a.cancel());
            activeAnims.current = [];
        };

        let cleanupHover: (() => void) | undefined;

        // Small delay to ensure refs are attached
        const initTimeout = window.setTimeout(() => {
            const total = refs.length;
            refs.forEach((r, i) => {
                if (r.current) placeNow(r.current, makeSlot(i, cardDistance, verticalDistance, total), skewAmount);
            });

            const animateTo = (el: HTMLElement, from: string, to: string, duration: number, animDelay = 0) => {
                const anim = el.animate([{ transform: from }, { transform: to }], {
                    duration,
                    delay: animDelay,
                    easing: config.cssEasing,
                    fill: 'forwards',
                });
                activeAnims.current.push(anim);
                anim.onfinish = () => {
                    el.style.transform = to;
                    anim.cancel();
                    activeAnims.current = activeAnims.current.filter((a) => a !== anim);
                };
                return anim;
            };

            const swap = () => {
                if (order.current.length < 2) return;

                const [front, ...rest] = order.current;
                const elFront = refs[front]?.current;
                if (!elFront) return;

                const frontSlot = makeSlot(0, cardDistance, verticalDistance, refs.length);
                const droppedSlot = { x: frontSlot.x, y: frontSlot.y + 500, z: frontSlot.z };
                const frontStart = slotTransform(frontSlot, skewAmount);
                const frontDropped = slotTransform(droppedSlot, skewAmount);

                animateTo(elFront, frontStart, frontDropped, config.durDropMs);

                const promoteDelayMs = Math.max(0, Math.round(config.durDropMs * (1 - config.promoteOverlap)));
                const promoteTimer = window.setTimeout(() => {
                    rest.forEach((idx, i) => {
                        const el = refs[idx]?.current;
                        if (!el) return;
                        const prevSlot = makeSlot(i + 1, cardDistance, verticalDistance, refs.length);
                        const nextSlot = makeSlot(i, cardDistance, verticalDistance, refs.length);
                        el.style.zIndex = String(nextSlot.zIndex);
                        animateTo(
                            el,
                            slotTransform(prevSlot, skewAmount),
                            slotTransform(nextSlot, skewAmount),
                            config.durMoveMs,
                            i * 150
                        );
                    });
                }, promoteDelayMs);
                pendingTimers.current.push(promoteTimer);

                const backSlot = makeSlot(refs.length - 1, cardDistance, verticalDistance, refs.length);
                const returnDelayMs = promoteDelayMs + Math.round(config.durMoveMs * config.returnDelay);
                const returnTimer = window.setTimeout(() => {
                    elFront.style.zIndex = String(backSlot.zIndex);
                    animateTo(elFront, frontDropped, slotTransform(backSlot, skewAmount), config.durReturnMs);
                    order.current = [...rest, front];
                }, returnDelayMs);
                pendingTimers.current.push(returnTimer);
            };

            swap();
            intervalRef.current = window.setInterval(swap, delay);

            if (pauseOnHover && container.current) {
                const node = container.current;
                const pause = () => {
                    activeAnims.current.forEach((a) => a.pause());
                    window.clearInterval(intervalRef.current);
                };
                const resume = () => {
                    activeAnims.current.forEach((a) => a.play());
                    intervalRef.current = window.setInterval(swap, delay);
                };
                node.addEventListener('mouseenter', pause);
                node.addEventListener('mouseleave', resume);
                cleanupHover = () => {
                    node.removeEventListener('mouseenter', pause);
                    node.removeEventListener('mouseleave', resume);
                };
            }
        }, 100);

        return () => {
            window.clearTimeout(initTimeout);
            window.clearInterval(intervalRef.current);
            cleanupHover?.();
            clearPending();
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [cardDistance, verticalDistance, delay, pauseOnHover, skewAmount, easing, refs]);

    const rendered = childArr.map((child, i) => {
        if (!isValidElement<React.HTMLAttributes<HTMLDivElement>>(child)) return child;
        const childProps = child.props;
        return cloneElement(
            child as React.ReactElement<React.HTMLAttributes<HTMLDivElement> & { ref?: React.Ref<HTMLDivElement> }>,
            {
                key: i,
                ref: refs[i],
                style: { width, height, ...(childProps.style ?? {}) },
                onClick: (e: React.MouseEvent<HTMLDivElement>) => {
                    childProps.onClick?.(e);
                    onCardClick?.(i);
                },
            }
        );
    });

    return (
        <div ref={container} className="card-swap-container" style={{ width, height }}>
            {rendered}
        </div>
    );
};

export default CardSwap;

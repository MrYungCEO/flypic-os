'use client';

import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';

// We'll dynamically import the Vanta effect on the client side only
let vantaEffect: any = null;

export interface VantaWavesProps {
    children?: React.ReactNode;
    className?: string;
    color?: number;
    waveHeight?: number;
    waveSpeed?: number;
    zoom?: number;
    shininess?: number;
}

export const VantaWaves: React.FC<VantaWavesProps> = ({
    children,
    className = '',
    color = 0x7C3AED, // Bright purple/violet - much more visible
    waveHeight = 15,
    waveSpeed = 1,
    zoom = 1,
    shininess = 30,
}) => {
    const vantaRef = useRef<HTMLDivElement>(null);
    const effectRef = useRef<any>(null);

    useEffect(() => {
        if (!vantaRef.current) {
            console.warn('[VantaWaves] Ref not ready');
            return;
        }

        console.log('[VantaWaves] Starting initialization...');

        // Dynamic import of Vanta on client side only
        const initVanta = async () => {
            try {
                console.log('[VantaWaves] Importing Vanta module...');
                // Import the Vanta waves effect
                const VANTA = await import('@/lib/vanta/vanta.waves.js');
                console.log('[VantaWaves] Vanta module imported:', VANTA);
                console.log('[VantaWaves] VANTA.default:', VANTA.default);

                if (typeof window !== 'undefined') {
                    console.log('[VantaWaves] Setting THREE on window...');
                    // @ts-ignore - Assign THREE to window for Vanta
                    if (!(window as any).THREE) {
                        (window as any).THREE = THREE;
                        console.log('[VantaWaves] THREE assigned to window');
                    } else {
                        console.log('[VantaWaves] THREE already on window');
                    }
                }

                console.log('[VantaWaves] Initializing Vanta effect with config:', {
                    color, waveHeight, waveSpeed, zoom, shininess
                });

                // Initialize the Vanta effect
                effectRef.current = VANTA.default({
                    el: vantaRef.current,
                    THREE: THREE,
                    mouseControls: true,
                    touchControls: true,
                    gyroControls: false,
                    minHeight: 200.00,
                    minWidth: 200.00,
                    scale: 1.00,
                    scaleMobile: 1.00,
                    color: color,
                    shininess: shininess,
                    waveHeight: waveHeight,
                    waveSpeed: waveSpeed,
                    zoom: zoom,
                    backgroundColor: 0x0a0014, // Dark purple background - visible
                    backgroundAlpha: 1,  // Changed from 0 to 1 - fully opaque background
                });

                console.log('[VantaWaves] Effect initialized:', effectRef.current);

                // Verify canvas was created
                setTimeout(() => {
                    const canvas = vantaRef.current?.querySelector('canvas');
                    if (canvas) {
                        console.log('[VantaWaves] ✅ Canvas found:', canvas);
                        console.log('[VantaWaves] Canvas dimensions:', canvas.width, 'x', canvas.height);
                        console.log('[VantaWaves] Canvas z-index:', window.getComputedStyle(canvas).zIndex);
                        console.log('[VantaWaves] Canvas visibility:', window.getComputedStyle(canvas).visibility);
                        console.log('[VantaWaves] Canvas opacity:', window.getComputedStyle(canvas).opacity);

                        // Check if WebGL context is working
                        const gl = canvas.getContext('webgl') || canvas.getContext('webgl2');
                        if (gl) {
                            console.log('[VantaWaves] ✅ WebGL context active');
                        } else {
                            console.error('[VantaWaves] ❌ WebGL context failed!');
                        }

                        // Check renderer info
                        if (effectRef.current?.renderer) {
                            console.log('[VantaWaves] Renderer info:', effectRef.current.renderer.info);
                        }
                    } else {
                        console.error('[VantaWaves] ❌ No canvas element found!');
                    }
                }, 200);
            } catch (error) {
                console.error('[VantaWaves] Failed to initialize Vanta Waves:', error);
                console.error('[VantaWaves] Error stack:', error instanceof Error ? error.stack : 'No stack trace');
            }
        };

        initVanta();

        // Cleanup on unmount
        return () => {
            console.log('[VantaWaves] Cleaning up effect');
            if (effectRef.current) {
                effectRef.current.destroy();
            }
        };
    }, [color, waveHeight, waveSpeed, zoom, shininess]);

    return (
        <div
            ref={vantaRef}
            className={`absolute inset-0 z-0 overflow-hidden`}
            style={{ backgroundColor: 'transparent' }}
        >
            {children}
        </div>
    );
};

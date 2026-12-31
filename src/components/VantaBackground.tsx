'use client';

import React, { useEffect, useRef, useState } from 'react';

interface VantaBackgroundProps {
    color?: number;
    shininess?: number;
    waveHeight?: number;
    waveSpeed?: number;
    zoom?: number;
    className?: string;
    children?: React.ReactNode;
}

declare global {
    interface Window {
        VANTA?: {
            WAVES: (options: any) => {
                destroy: () => void;
            };
        };
        THREE?: any;
    }
}

export const VantaBackground: React.FC<VantaBackgroundProps> = ({
    color = 0x1a0f2e,
    shininess = 25,
    waveHeight = 20,
    waveSpeed = 0.6,
    zoom = 0.75,
    className = '',
    children
}) => {
    const vantaRef = useRef<HTMLDivElement>(null);
    const [vantaEffect, setVantaEffect] = useState<any>(null);

    useEffect(() => {
        // Load Three.js first
        const loadThree = () => {
            return new Promise<void>((resolve, reject) => {
                if (window.THREE) {
                    resolve();
                    return;
                }

                const script = document.createElement('script');
                script.src = 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r134/three.min.js';
                script.async = true;
                script.onload = () => resolve();
                script.onerror = () => reject(new Error('Failed to load Three.js'));
                document.body.appendChild(script);
            });
        };

        // Load Vanta script
        const loadVanta = () => {
            return new Promise<void>((resolve, reject) => {
                if (window.VANTA?.WAVES) {
                    resolve();
                    return;
                }

                const script = document.createElement('script');
                script.src = '/vanta.waves.min.js';
                script.async = true;
                script.onload = () => resolve();
                script.onerror = () => reject(new Error('Failed to load Vanta'));
                document.body.appendChild(script);
            });
        };

        // Initialize Vanta effect
        const initVanta = async () => {
            if (!vantaRef.current) return;

            try {
                await loadThree();
                await loadVanta();

                if (window.VANTA?.WAVES && window.THREE) {
                    const effect = window.VANTA.WAVES({
                        el: vantaRef.current,
                        THREE: window.THREE,
                        color,
                        shininess,
                        waveHeight,
                        waveSpeed,
                        zoom,
                        mouseControls: true,
                        touchControls: true,
                        gyroControls: false,
                        minHeight: 200.0,
                        minWidth: 200.0,
                        scale: 1.0,
                        scaleMobile: 1.0
                    });
                    setVantaEffect(effect);
                }
            } catch (error) {
                console.error('Failed to initialize Vanta:', error);
            }
        };

        initVanta();

        // Cleanup
        return () => {
            if (vantaEffect) {
                vantaEffect.destroy();
            }
        };
    }, []); // Empty dependency array - only run once on mount

    return (
        <div
            ref={vantaRef}
            className={`absolute inset-0 w-full h-full ${className}`}
            style={{ zIndex: 0 }}
        >
            {/* Ensure overlay content sits above the canvas but inside this container */}
            <div className="relative z-10 w-full h-full pointer-events-none">
                {children}
            </div>
        </div>
    );
};

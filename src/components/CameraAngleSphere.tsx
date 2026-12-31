'use client';

import { useRef, useCallback, useEffect, useState, useMemo } from 'react';
import { RotateCcw, X, Camera, Minimize2, Maximize2 } from 'lucide-react';

interface CameraAngleSphereProps {
    rotation: number;
    tilt: number;
    zoom: number;
    onChange: (values: { rotation: number; tilt: number; zoom: number }) => void;
    size?: number;
    className?: string;
}

export function getCameraAnglePrompt(rotation: number, tilt: number, zoom: number): string {
    const r = ((rotation % 360) + 360) % 360;

    // ── Horizontal direction ──
    let horizDesc: string;
    if (r >= 350 || r < 10) horizDesc = 'front view (0°)';
    else if (r >= 10 && r < 35) horizDesc = `slightly angled from the front-right (${r}° clockwise)`;
    else if (r >= 35 && r < 55) horizDesc = `three-quarter view from the right (${r}° clockwise)`;
    else if (r >= 55 && r < 80) horizDesc = `angled side view from the right (${r}° clockwise)`;
    else if (r >= 80 && r < 100) horizDesc = `right side profile view (${r}° clockwise)`;
    else if (r >= 100 && r < 125) horizDesc = `angled rear view from the right (${r}° clockwise)`;
    else if (r >= 125 && r < 145) horizDesc = `three-quarter rear view from the right (${r}° clockwise)`;
    else if (r >= 145 && r < 170) horizDesc = `slightly angled from the rear-right (${r}° clockwise)`;
    else if (r >= 170 && r < 190) horizDesc = 'rear view (180°)';
    else if (r >= 190 && r < 215) horizDesc = `slightly angled from the rear-left (${r}° clockwise)`;
    else if (r >= 215 && r < 235) horizDesc = `three-quarter rear view from the left (${r}° clockwise)`;
    else if (r >= 235 && r < 260) horizDesc = `angled rear view from the left (${r}° clockwise)`;
    else if (r >= 260 && r < 280) horizDesc = `left side profile view (${r}° clockwise)`;
    else if (r >= 280 && r < 305) horizDesc = `angled side view from the left (${r}° clockwise)`;
    else if (r >= 305 && r < 325) horizDesc = `three-quarter view from the left (${r}° clockwise)`;
    else horizDesc = `slightly angled from the front-left (${r}° clockwise)`;

    // ── Vertical tilt ──
    let tiltDesc: string;
    const absTilt = Math.abs(tilt);
    if (tilt <= -60) tiltDesc = `extreme low-angle shot looking up (camera tilted ${absTilt}° below eye level)`;
    else if (tilt <= -35) tiltDesc = `low-angle shot looking up (camera tilted ${absTilt}° below eye level)`;
    else if (tilt <= -15) tiltDesc = `slight low-angle perspective (camera tilted ${absTilt}° below eye level)`;
    else if (tilt < 15) tiltDesc = `eye-level (${tilt}° tilt)`;
    else if (tilt < 35) tiltDesc = `slight high-angle looking down (camera tilted ${absTilt}° above eye level)`;
    else if (tilt < 60) tiltDesc = `high-angle shot looking down (camera tilted ${absTilt}° above eye level)`;
    else tiltDesc = `extreme overhead bird's-eye view (camera tilted ${absTilt}° above eye level)`;

    // ── Zoom / framing ──
    let zoomDesc: string;
    if (zoom >= 80) zoomDesc = `extreme close-up (zoom ${zoom}%)`;
    else if (zoom >= 60) zoomDesc = `close-up shot (zoom ${zoom}%)`;
    else if (zoom >= 40) zoomDesc = `medium close-up (zoom ${zoom}%)`;
    else if (zoom >= 20) zoomDesc = `medium shot (zoom ${zoom}%)`;
    else zoomDesc = `wide shot (zoom ${zoom}%)`;

    return `${horizDesc}, ${tiltDesc}, ${zoomDesc}`;
}

export const BEST_ANGLES = [
    { rotation: 0, tilt: 0, zoom: 20, label: 'Front' },
    { rotation: 45, tilt: 0, zoom: 20, label: '¾ Right' },
    { rotation: 90, tilt: 0, zoom: 20, label: 'Right' },
    { rotation: 135, tilt: 0, zoom: 20, label: '¾ Rear R' },
    { rotation: 180, tilt: 0, zoom: 20, label: 'Rear' },
    { rotation: 225, tilt: 0, zoom: 20, label: '¾ Rear L' },
    { rotation: 270, tilt: 0, zoom: 20, label: 'Left' },
    { rotation: 315, tilt: 0, zoom: 20, label: '¾ Left' },
    { rotation: 0, tilt: 45, zoom: 20, label: 'Top Front' },
    { rotation: 0, tilt: -45, zoom: 20, label: 'Low Front' },
    { rotation: 45, tilt: 30, zoom: 60, label: 'Close ¾' },
    { rotation: 0, tilt: 0, zoom: 80, label: 'Close-up' },
];

// ─── High-quality Canvas Globe ───────────────────────────────

function drawGlobe(
    canvas: HTMLCanvasElement,
    rotation: number,
    tilt: number,
    zoom: number,
    dpr: number,
) {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width / dpr;
    const h = canvas.height / dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const cx = w / 2;
    const cy = h / 2;
    const radius = Math.min(w, h) / 2 - 12;
    const perspective = 400;

    // Fixed viewing angle — slight tilt so globe looks 3D
    const viewTilt = -15 * (Math.PI / 180); // 15° downward view
    const viewRot = 10 * (Math.PI / 180);   // slight side angle

    // Project 3D point to 2D with fixed viewing transform + perspective
    const project = (x: number, y: number, z: number): [number, number, number] => {
        // Apply fixed view rotation (Y axis)
        const x1 = x * Math.cos(viewRot) - z * Math.sin(viewRot);
        const z1 = x * Math.sin(viewRot) + z * Math.cos(viewRot);
        // Apply fixed view tilt (X axis)
        const y1 = y * Math.cos(viewTilt) - z1 * Math.sin(viewTilt);
        const z2 = y * Math.sin(viewTilt) + z1 * Math.cos(viewTilt);

        const s = perspective / (perspective + z2);
        return [cx + x1 * s, cy + y1 * s, z2];
    };

    // Camera position on sphere surface from rotation + tilt values
    const camRotRad = rotation * (Math.PI / 180);
    const camTiltRad = tilt * (Math.PI / 180);
    const camX = radius * Math.sin(camRotRad) * Math.cos(camTiltRad);
    const camY = -radius * Math.sin(camTiltRad);
    const camZ = radius * Math.cos(camRotRad) * Math.cos(camTiltRad);

    // ── Ambient glow behind sphere ──
    const glowGrad = ctx.createRadialGradient(cx, cy, radius * 0.2, cx, cy, radius * 1.4);
    glowGrad.addColorStop(0, 'rgba(139, 92, 246, 0.08)');
    glowGrad.addColorStop(0.5, 'rgba(139, 92, 246, 0.03)');
    glowGrad.addColorStop(1, 'rgba(139, 92, 246, 0)');
    ctx.fillStyle = glowGrad;
    ctx.fillRect(0, 0, w, h);

    // ── Sphere body with gradient ──
    const sphereGrad = ctx.createRadialGradient(
        cx - radius * 0.3, cy - radius * 0.3, radius * 0.1,
        cx, cy, radius
    );
    sphereGrad.addColorStop(0, 'rgba(60, 40, 90, 0.35)');
    sphereGrad.addColorStop(0.6, 'rgba(30, 20, 50, 0.25)');
    sphereGrad.addColorStop(1, 'rgba(10, 5, 20, 0.15)');
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fillStyle = sphereGrad;
    ctx.fill();

    // ── Outer rim ──
    const rimGrad = ctx.createLinearGradient(cx - radius, cy - radius, cx + radius, cy + radius);
    rimGrad.addColorStop(0, 'rgba(168, 130, 255, 0.3)');
    rimGrad.addColorStop(0.5, 'rgba(100, 60, 200, 0.15)');
    rimGrad.addColorStop(1, 'rgba(168, 130, 255, 0.25)');
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.strokeStyle = rimGrad;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // ── Grid lines ──
    const segments = 48;

    // Helper to draw a 3D polyline with depth-based opacity
    const drawLine3D = (
        pts: [number, number, number][],
        baseColor: [number, number, number],
        baseAlpha: number,
        lineW: number
    ) => {
        for (let i = 0; i < pts.length - 1; i++) {
            const [x1, y1, z1] = pts[i];
            const [x2, y2, z2] = pts[i + 1];
            const avgZ = (z1 + z2) / 2;
            // Front lines brighter, back lines dimmer
            const depthFactor = Math.max(0, Math.min(1, (avgZ + radius) / (2 * radius)));
            const alpha = baseAlpha * (0.15 + depthFactor * 0.85);
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.strokeStyle = `rgba(${baseColor[0]},${baseColor[1]},${baseColor[2]},${alpha})`;
            ctx.lineWidth = lineW;
            ctx.stroke();
        }
    };

    // Meridians (vertical great circles)
    const meridianCount = 12;
    for (let i = 0; i < meridianCount; i++) {
        const theta = (i / meridianCount) * Math.PI;
        const pts: [number, number, number][] = [];
        for (let j = 0; j <= segments; j++) {
            const phi = (j / segments) * Math.PI * 2;
            const x = radius * Math.sin(theta) * Math.cos(phi);
            const y = -radius * Math.sin(phi);
            const z = radius * Math.cos(theta) * Math.cos(phi);
            pts.push(project(x, y, z));
        }
        drawLine3D(pts, [180, 160, 255], 0.18, 0.6);
    }

    // Parallels (horizontal circles)
    const parallelCount = 7;
    for (let i = 1; i < parallelCount; i++) {
        const phi = (i / parallelCount) * Math.PI - Math.PI / 2;
        const pr = radius * Math.cos(phi);
        const py = -radius * Math.sin(phi);
        const pts: [number, number, number][] = [];
        for (let j = 0; j <= segments; j++) {
            const theta = (j / segments) * Math.PI * 2;
            const x = pr * Math.sin(theta);
            const z = pr * Math.cos(theta);
            pts.push(project(x, py, z));
        }
        drawLine3D(pts, [180, 160, 255], 0.18, 0.6);
    }

    // Equator (brighter)
    {
        const pts: [number, number, number][] = [];
        for (let j = 0; j <= segments; j++) {
            const theta = (j / segments) * Math.PI * 2;
            pts.push(project(radius * Math.sin(theta), 0, radius * Math.cos(theta)));
        }
        drawLine3D(pts, [200, 180, 255], 0.35, 1);
    }

    // Prime meridian (brighter)
    {
        const pts: [number, number, number][] = [];
        for (let j = 0; j <= segments; j++) {
            const phi = (j / segments) * Math.PI * 2;
            pts.push(project(0, -radius * Math.sin(phi), radius * Math.cos(phi)));
        }
        drawLine3D(pts, [200, 180, 255], 0.35, 1);
    }

    // ── Camera position on sphere surface ──
    // Project camera position
    const [fpx, fpy, fpz] = project(camX, camY, camZ);
    const isFront = fpz > 0;
    const camAlpha = isFront ? 1 : 0.4;

    // ── Orbit trail — shows the horizontal ring at camera's current tilt ──
    ctx.save();
    const trailRadius = radius * Math.cos(camTiltRad);
    const trailY = -radius * Math.sin(camTiltRad);
    const trailPts: [number, number, number][] = [];
    for (let j = 0; j <= segments; j++) {
        const theta = (j / segments) * Math.PI * 2;
        trailPts.push(project(
            trailRadius * Math.sin(theta),
            trailY,
            trailRadius * Math.cos(theta)
        ));
    }
    for (let i = 0; i < trailPts.length - 1; i++) {
        const [x1, y1, z1] = trailPts[i];
        const [x2, y2, z2] = trailPts[i + 1];
        const avgZ = (z1 + z2) / 2;
        const df = Math.max(0, Math.min(1, (avgZ + radius) / (2 * radius)));
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.strokeStyle = `rgba(168, 85, 247, ${0.06 + df * 0.18})`;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([3, 3]);
        ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.restore();

    // ── Connecting line from camera to center ──
    ctx.save();
    const lineSteps = 20;
    for (let i = 0; i < lineSteps; i++) {
        const t1 = i / lineSteps;
        const t2 = (i + 1) / lineSteps;
        const p1 = project(camX * (1 - t1), camY * (1 - t1), camZ * (1 - t1));
        const p2 = project(camX * (1 - t2), camY * (1 - t2), camZ * (1 - t2));
        const avgZ = (p1[2] + p2[2]) / 2;
        const df = Math.max(0, Math.min(1, (avgZ + radius) / (2 * radius)));
        const alpha = (0.1 + df * 0.5) * (1 - t1 * 0.6) * camAlpha;
        ctx.beginPath();
        ctx.moveTo(p1[0], p1[1]);
        ctx.lineTo(p2[0], p2[1]);
        ctx.strokeStyle = `rgba(168, 85, 247, ${alpha})`;
        ctx.lineWidth = 1.5;
        ctx.stroke();
    }
    ctx.restore();

    // ── Center target crosshair ──
    ctx.save();
    ctx.globalAlpha = 0.4;
    const crossSize = 6;
    ctx.beginPath();
    ctx.moveTo(cx - crossSize, cy);
    ctx.lineTo(cx + crossSize, cy);
    ctx.moveTo(cx, cy - crossSize);
    ctx.lineTo(cx, cy + crossSize);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.lineWidth = 1;
    ctx.stroke();
    // Small ring
    ctx.beginPath();
    ctx.arc(cx, cy, 3, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(168, 85, 247, 0.6)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();

    // ── Camera glow ──
    const camGlow = ctx.createRadialGradient(fpx, fpy, 3, fpx, fpy, 30);
    camGlow.addColorStop(0, `rgba(168, 85, 247, ${0.6 * camAlpha})`);
    camGlow.addColorStop(0.4, `rgba(168, 85, 247, ${0.15 * camAlpha})`);
    camGlow.addColorStop(1, 'rgba(168, 85, 247, 0)');
    ctx.fillStyle = camGlow;
    ctx.fillRect(fpx - 35, fpy - 35, 70, 70);

    // ── Camera body ──
    const camScale = 1.3;
    const cw = 18 * camScale;
    const ch = 14 * camScale;

    ctx.save();
    ctx.globalAlpha = camAlpha;

    const bx = fpx - cw / 2;
    const by = fpy - ch / 2 + 2;
    const br = 3.5;

    // Shadow
    ctx.save();
    ctx.shadowColor = 'rgba(168, 85, 247, 0.5)';
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(bx + br, by);
    ctx.lineTo(bx + cw - br, by);
    ctx.quadraticCurveTo(bx + cw, by, bx + cw, by + br);
    ctx.lineTo(bx + cw, by + ch - br);
    ctx.quadraticCurveTo(bx + cw, by + ch, bx + cw - br, by + ch);
    ctx.lineTo(bx + br, by + ch);
    ctx.quadraticCurveTo(bx, by + ch, bx, by + ch - br);
    ctx.lineTo(bx, by + br);
    ctx.quadraticCurveTo(bx, by, bx + br, by);
    ctx.closePath();
    const bodyGrad = ctx.createLinearGradient(bx, by, bx, by + ch);
    bodyGrad.addColorStop(0, 'rgba(180, 100, 255, 0.95)');
    bodyGrad.addColorStop(1, 'rgba(120, 50, 200, 0.95)');
    ctx.fillStyle = bodyGrad;
    ctx.fill();
    ctx.restore();

    // Body outline
    ctx.beginPath();
    ctx.moveTo(bx + br, by);
    ctx.lineTo(bx + cw - br, by);
    ctx.quadraticCurveTo(bx + cw, by, bx + cw, by + br);
    ctx.lineTo(bx + cw, by + ch - br);
    ctx.quadraticCurveTo(bx + cw, by + ch, bx + cw - br, by + ch);
    ctx.lineTo(bx + br, by + ch);
    ctx.quadraticCurveTo(bx, by + ch, bx, by + ch - br);
    ctx.lineTo(bx, by + br);
    ctx.quadraticCurveTo(bx, by, bx + br, by);
    ctx.closePath();
    ctx.strokeStyle = 'rgba(220, 180, 255, 0.7)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Lens
    ctx.beginPath();
    ctx.arc(fpx, fpy + 2, 5.5 * camScale, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(20, 5, 40, 0.95)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(220, 180, 255, 0.8)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // Lens inner ring
    ctx.beginPath();
    ctx.arc(fpx, fpy + 2, 3.5 * camScale, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(168, 85, 247, 0.5)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
    // Lens highlight
    ctx.beginPath();
    ctx.arc(fpx - 2, fpy, 2 * camScale, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
    ctx.fill();

    // Viewfinder bump
    ctx.beginPath();
    const vx = fpx - 5, vy2 = by - 5, vw2 = 10, vh2 = 5, vr2 = 2;
    ctx.moveTo(vx + vr2, vy2);
    ctx.lineTo(vx + vw2 - vr2, vy2);
    ctx.quadraticCurveTo(vx + vw2, vy2, vx + vw2, vy2 + vr2);
    ctx.lineTo(vx + vw2, vy2 + vh2 - vr2);
    ctx.quadraticCurveTo(vx + vw2, vy2 + vh2, vx + vw2 - vr2, vy2 + vh2);
    ctx.lineTo(vx + vr2, vy2 + vh2);
    ctx.quadraticCurveTo(vx, vy2 + vh2, vx, vy2 + vh2 - vr2);
    ctx.lineTo(vx, vy2 + vr2);
    ctx.quadraticCurveTo(vx, vy2, vx + vr2, vy2);
    ctx.closePath();
    ctx.fillStyle = 'rgba(150, 80, 230, 0.9)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(220, 180, 255, 0.5)';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // Flash dot
    ctx.beginPath();
    ctx.arc(bx + cw - 5, by + 5, 2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 230, 100, 0.9)';
    ctx.fill();

    // Recording dot (top-left of body)
    ctx.beginPath();
    ctx.arc(bx + 5, by + 5, 1.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 80, 80, 0.8)';
    ctx.fill();

    ctx.restore();

    // ── Directional labels on sphere surface ──
    const labels: { text: string; x: number; y: number; z: number }[] = [
        { text: 'FRONT', x: 0, y: 0, z: radius * 0.65 },
        { text: 'BACK',  x: 0, y: 0, z: -radius * 0.65 },
        { text: 'LEFT',  x: -radius * 0.65, y: 0, z: 0 },
        { text: 'RIGHT', x: radius * 0.65, y: 0, z: 0 },
        { text: 'TOP',   x: 0, y: -radius * 0.65, z: 0 },
        { text: 'BTM',   x: 0, y: radius * 0.65, z: 0 },
    ];

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const lbl of labels) {
        const [lx, ly, lz] = project(lbl.x, lbl.y, lbl.z);
        // Depth-based visibility: only show labels on the front half
        const depthFactor = Math.max(0, Math.min(1, (lz + radius) / (2 * radius)));
        if (depthFactor < 0.35) continue; // hidden on back side
        const alpha = depthFactor * 0.7;
        const fontSize = 8 + depthFactor * 2; // slightly larger when closer
        ctx.font = `bold ${fontSize}px system-ui, -apple-system, sans-serif`;
        ctx.fillStyle = `rgba(200, 180, 255, ${alpha})`;
        ctx.fillText(lbl.text, lx, ly);
    }
    ctx.restore();

    // ── Specular highlight on sphere ──
    const specGrad = ctx.createRadialGradient(
        cx - radius * 0.35, cy - radius * 0.35, 0,
        cx - radius * 0.35, cy - radius * 0.35, radius * 0.6
    );
    specGrad.addColorStop(0, 'rgba(255, 255, 255, 0.06)');
    specGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fillStyle = specGrad;
    ctx.fill();
}

export default function CameraAngleSphere({
    rotation,
    tilt,
    zoom,
    onChange,
    size = 180,
    className = '',
}: CameraAngleSphereProps) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const isDragging = useRef(false);
    const lastPos = useRef({ x: 0, y: 0 });
    const animFrame = useRef<number>(0);

    // Draw on every prop change
    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const dpr = window.devicePixelRatio || 1;
        canvas.width = size * dpr;
        canvas.height = size * dpr;
        canvas.style.width = `${size}px`;
        canvas.style.height = `${size}px`;
        drawGlobe(canvas, rotation, tilt, zoom, dpr);
    }, [rotation, tilt, zoom, size]);

    const handlePointerDown = useCallback((e: React.PointerEvent) => {
        isDragging.current = true;
        lastPos.current = { x: e.clientX, y: e.clientY };
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
    }, []);

    const handlePointerMove = useCallback((e: React.PointerEvent) => {
        if (!isDragging.current) return;
        const dx = e.clientX - lastPos.current.x;
        const dy = e.clientY - lastPos.current.y;
        lastPos.current = { x: e.clientX, y: e.clientY };
        const newRotation = ((rotation + dx * 1.2) % 360 + 360) % 360;
        const newTilt = Math.max(-90, Math.min(90, tilt + dy * 1.5));
        onChange({ rotation: Math.round(newRotation), tilt: Math.round(newTilt), zoom });
    }, [rotation, tilt, zoom, onChange]);

    // Scroll wheel: zoom by default, shift+scroll for tilt
    const handleWheel = useCallback((e: React.WheelEvent) => {
        e.preventDefault();
        const delta = Math.sign(e.deltaY) * 5;
        if (e.shiftKey) {
            const newTilt = Math.max(-90, Math.min(90, tilt + delta));
            onChange({ rotation, tilt: Math.round(newTilt), zoom });
        } else {
            const newZoom = Math.max(0, Math.min(100, zoom + delta));
            onChange({ rotation, tilt, zoom: Math.round(newZoom) });
        }
    }, [rotation, tilt, zoom, onChange]);

    const handlePointerUp = useCallback(() => {
        isDragging.current = false;
    }, []);

    // ── Joystick state ──
    const joystickRef = useRef<HTMLDivElement>(null);
    const joyDragging = useRef(false);
    const joyInterval = useRef<ReturnType<typeof setInterval> | null>(null);
    const joyOffset = useRef({ x: 0, y: 0 });
    const [thumbPos, setThumbPos] = useState({ x: 0, y: 0 });
    const joyRadius = 36;
    const thumbRadius = 14;

    const startJoystickLoop = useCallback(() => {
        if (joyInterval.current) return;
        joyInterval.current = setInterval(() => {
            const dx = joyOffset.current.x;
            const dy = joyOffset.current.y;
            if (Math.abs(dx) < 2 && Math.abs(dy) < 2) return;
            // Speed proportional to distance from center
            const dist = Math.sqrt(dx * dx + dy * dy);
            const speed = (dist / joyRadius) * 4;
            const normX = dx / (dist || 1);
            const normY = dy / (dist || 1);
            onChange({
                rotation: ((rotation - normX * speed) % 360 + 360) % 360,
                tilt: Math.max(-90, Math.min(90, Math.round(tilt - normY * speed))),
                zoom,
            });
        }, 30);
    }, [rotation, tilt, zoom, onChange, joyRadius]);

    // Clean up interval
    useEffect(() => {
        return () => { if (joyInterval.current) clearInterval(joyInterval.current); };
    }, []);

    const onJoyPointerDown = useCallback((e: React.PointerEvent) => {
        joyDragging.current = true;
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
        const rect = joystickRef.current?.getBoundingClientRect();
        if (!rect) return;
        const centerX = rect.left + rect.width / 2;
        const centerY = rect.top + rect.height / 2;
        const ox = e.clientX - centerX;
        const oy = e.clientY - centerY;
        const dist = Math.sqrt(ox * ox + oy * oy);
        const clamped = Math.min(dist, joyRadius);
        const angle = Math.atan2(oy, ox);
        const cx2 = Math.cos(angle) * clamped;
        const cy2 = Math.sin(angle) * clamped;
        joyOffset.current = { x: cx2, y: cy2 };
        setThumbPos({ x: cx2, y: cy2 });
        startJoystickLoop();
    }, [startJoystickLoop]);

    const onJoyPointerMove = useCallback((e: React.PointerEvent) => {
        if (!joyDragging.current) return;
        const rect = joystickRef.current?.getBoundingClientRect();
        if (!rect) return;
        const centerX = rect.left + rect.width / 2;
        const centerY = rect.top + rect.height / 2;
        const ox = e.clientX - centerX;
        const oy = e.clientY - centerY;
        const dist = Math.sqrt(ox * ox + oy * oy);
        const clamped = Math.min(dist, joyRadius);
        const angle = Math.atan2(oy, ox);
        const cx2 = Math.cos(angle) * clamped;
        const cy2 = Math.sin(angle) * clamped;
        joyOffset.current = { x: cx2, y: cy2 };
        setThumbPos({ x: cx2, y: cy2 });
    }, [joyRadius]);

    const onJoyPointerUp = useCallback(() => {
        joyDragging.current = false;
        joyOffset.current = { x: 0, y: 0 };
        setThumbPos({ x: 0, y: 0 });
        if (joyInterval.current) { clearInterval(joyInterval.current); joyInterval.current = null; }
    }, []);

    // Restart loop when values change (so the interval closure has fresh values)
    useEffect(() => {
        if (joyDragging.current && joyInterval.current) {
            clearInterval(joyInterval.current);
            joyInterval.current = null;
            startJoystickLoop();
        }
    }, [rotation, tilt, startJoystickLoop]);

    return (
        <div className={`flex flex-col items-center ${className}`}>
            {/* Canvas globe */}
            <canvas
                ref={canvasRef}
                className="cursor-grab active:cursor-grabbing select-none nodrag"
                style={{ width: size, height: size }}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                onWheel={handleWheel}
            />

            {/* Joystick + Zoom row */}
            <div className="flex items-center gap-4 mt-2" style={{ maxWidth: size }}>
                {/* Joystick pad */}
                <div className="flex flex-col items-center gap-1">
                    <div
                        ref={joystickRef}
                        className="relative nodrag select-none"
                        style={{ width: joyRadius * 2 + thumbRadius, height: joyRadius * 2 + thumbRadius }}
                        onPointerDown={onJoyPointerDown}
                        onPointerMove={onJoyPointerMove}
                        onPointerUp={onJoyPointerUp}
                        onPointerCancel={onJoyPointerUp}
                    >
                        {/* Base ring */}
                        <div
                            className="absolute rounded-full border border-white/[0.08] bg-white/[0.02]"
                            style={{
                                width: joyRadius * 2,
                                height: joyRadius * 2,
                                left: thumbRadius / 2,
                                top: thumbRadius / 2,
                            }}
                        />
                        {/* Crosshair */}
                        <div className="absolute bg-white/[0.06]" style={{ width: 1, height: joyRadius * 2, left: joyRadius + thumbRadius / 2, top: thumbRadius / 2 }} />
                        <div className="absolute bg-white/[0.06]" style={{ height: 1, width: joyRadius * 2, top: joyRadius + thumbRadius / 2, left: thumbRadius / 2 }} />
                        {/* Direction labels */}
                        <span className="absolute text-[7px] text-neutral-600 font-bold" style={{ top: 0, left: '50%', transform: 'translateX(-50%)' }}>UP</span>
                        <span className="absolute text-[7px] text-neutral-600 font-bold" style={{ bottom: 0, left: '50%', transform: 'translateX(-50%)' }}>DN</span>
                        <span className="absolute text-[7px] text-neutral-600 font-bold" style={{ left: -2, top: '50%', transform: 'translateY(-50%)' }}>L</span>
                        <span className="absolute text-[7px] text-neutral-600 font-bold" style={{ right: -2, top: '50%', transform: 'translateY(-50%)' }}>R</span>
                        {/* Thumb */}
                        <div
                            className="absolute rounded-full bg-gradient-to-br from-purple-400 to-violet-500 border-2 border-purple-300/60 shadow-[0_0_10px_rgba(168,85,247,0.5)] cursor-grab active:cursor-grabbing transition-shadow"
                            style={{
                                width: thumbRadius * 2,
                                height: thumbRadius * 2,
                                left: joyRadius + thumbRadius / 2 + thumbPos.x - thumbRadius,
                                top: joyRadius + thumbRadius / 2 + thumbPos.y - thumbRadius,
                            }}
                        />
                    </div>
                    <span className="text-[8px] text-neutral-600">Rotate / Tilt</span>
                </div>

                {/* Values + Zoom slider */}
                <div className="flex-1 space-y-1.5 min-w-0">
                    {/* Compact value readout */}
                    <div className="flex items-center justify-between text-[9px] font-mono">
                        <span className="text-neutral-500">R <span className="text-purple-300">{Math.round(rotation)}°</span></span>
                        <span className="text-neutral-500">T <span className="text-purple-300">{tilt}°</span></span>
                        <span className="text-neutral-500">Z <span className="text-purple-300">{zoom}</span></span>
                    </div>
                    {/* Zoom slider */}
                    <div className="flex items-center gap-1.5">
                        <span className="text-[8px] font-semibold text-neutral-500 shrink-0">Zoom</span>
                        <div className="relative flex-1 h-5 flex items-center">
                            <div className="absolute inset-x-0 h-[3px] rounded-full bg-white/[0.06]" />
                            <div
                                className="absolute h-[3px] rounded-full bg-gradient-to-r from-purple-500 to-violet-400"
                                style={{ width: `${zoom}%` }}
                            />
                            <input
                                type="range" min={0} max={100} step={1} value={zoom}
                                onChange={(e) => onChange({ rotation, tilt, zoom: Number(e.target.value) })}
                                className="nodrag absolute inset-0 w-full opacity-0 cursor-pointer"
                            />
                            <div
                                className="absolute w-3 h-3 rounded-full bg-white shadow-[0_0_6px_rgba(168,85,247,0.5)] border-2 border-purple-400 pointer-events-none"
                                style={{ left: `calc(${zoom}% - 6px)` }}
                            />
                        </div>
                    </div>
                    {/* Reset */}
                    <button
                        onClick={() => onChange({ rotation: 0, tilt: 0, zoom: 20 })}
                        className="flex items-center gap-1 text-[8px] text-neutral-500 hover:text-purple-300 transition-colors"
                    >
                        <RotateCcw className="w-2.5 h-2.5" />
                        Reset
                    </button>
                </div>
            </div>
        </div>
    );
}

// ─── Floating Panel wrapper for UnifiedStudio ────────────────

interface FloatingCameraAnglePanelProps {
    rotation: number;
    tilt: number;
    zoom: number;
    onChange: (values: { rotation: number; tilt: number; zoom: number }) => void;
    onClose: () => void;
}

export function FloatingCameraAnglePanel({
    rotation,
    tilt,
    zoom,
    onChange,
    onClose,
}: FloatingCameraAnglePanelProps) {
    const [pos, setPos] = useState({ x: 0, y: 0 });
    const [initialized, setInitialized] = useState(false);
    const [collapsed, setCollapsed] = useState(false);
    const dragOffset = useRef({ x: 0, y: 0 });
    const isDragging = useRef(false);

    useEffect(() => {
        if (initialized) return;
        setPos({ x: window.innerWidth / 2 - 140, y: window.innerHeight - 520 });
        setInitialized(true);
    }, [initialized]);

    const onHeaderPointerDown = useCallback((e: React.PointerEvent) => {
        isDragging.current = true;
        dragOffset.current = { x: e.clientX - pos.x, y: e.clientY - pos.y };
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
    }, [pos]);

    const onHeaderPointerMove = useCallback((e: React.PointerEvent) => {
        if (!isDragging.current) return;
        setPos({ x: e.clientX - dragOffset.current.x, y: e.clientY - dragOffset.current.y });
    }, []);

    const onHeaderPointerUp = useCallback(() => {
        isDragging.current = false;
    }, []);

    const prompt = getCameraAnglePrompt(rotation, tilt, zoom);

    // ── Collapsed pill ──
    if (collapsed) {
        return (
            <div
                className="fixed z-[90] select-none"
                style={{ left: pos.x, top: pos.y, animation: 'camera-panel-in 0.25s cubic-bezier(0.16,1,0.3,1)' }}
            >
                <style>{`
                    @keyframes camera-panel-in {
                        from { opacity: 0; transform: translateY(10px) scale(0.95); }
                        to { opacity: 1; transform: translateY(0) scale(1); }
                    }
                `}</style>
                <div className="absolute -inset-2 bg-purple-500/8 blur-xl rounded-full pointer-events-none" />
                <div
                    className="relative flex items-center gap-2 pl-2 pr-1 py-1 rounded-xl border border-white/[0.12] shadow-xl shadow-purple-900/20 cursor-move"
                    style={{ background: 'linear-gradient(145deg, rgba(20,10,35,0.95), rgba(10,5,20,0.97))' }}
                    onPointerDown={onHeaderPointerDown}
                    onPointerMove={onHeaderPointerMove}
                    onPointerUp={onHeaderPointerUp}
                    onPointerCancel={onHeaderPointerUp}
                >
                    <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-purple-400/30 to-transparent" />
                    <div className="w-5 h-5 rounded-md bg-gradient-to-br from-purple-500 to-violet-600 flex items-center justify-center shadow shadow-purple-500/30 shrink-0">
                        <Camera className="w-3 h-3 text-white" />
                    </div>
                    <div className="flex items-center gap-1.5 text-[10px] font-mono text-purple-300/90">
                        <span>{((rotation % 360) + 360) % 360}°</span>
                        <span className="text-white/20">|</span>
                        <span>{tilt}°</span>
                        <span className="text-white/20">|</span>
                        <span>z{zoom}</span>
                    </div>
                    <button
                        onClick={(e) => { e.stopPropagation(); setCollapsed(false); }}
                        className="p-1 hover:bg-white/10 rounded-md transition-colors"
                        title="Expand"
                    >
                        <Maximize2 className="w-3 h-3 text-neutral-500 hover:text-white" />
                    </button>
                    <button
                        onClick={(e) => { e.stopPropagation(); onClose(); }}
                        className="p-1 hover:bg-white/10 rounded-md transition-colors"
                        title="Close"
                    >
                        <X className="w-3 h-3 text-neutral-500 hover:text-white" />
                    </button>
                </div>
            </div>
        );
    }

    // ── Expanded panel ──
    return (
        <div
            className="fixed z-[90] select-none"
            style={{ left: pos.x, top: pos.y, animation: 'camera-panel-in 0.35s cubic-bezier(0.16,1,0.3,1)' }}
        >
            <style>{`
                @keyframes camera-panel-in {
                    from { opacity: 0; transform: translateY(20px) scale(0.95); }
                    to { opacity: 1; transform: translateY(0) scale(1); }
                }
            `}</style>

            <div className="absolute -inset-4 bg-purple-500/10 blur-2xl rounded-full pointer-events-none" />

            <div className="relative w-[280px] rounded-2xl overflow-hidden border border-white/[0.12] shadow-2xl shadow-purple-900/30"
                 style={{ background: 'linear-gradient(145deg, rgba(20,10,35,0.95), rgba(10,5,20,0.97))' }}>
                <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-purple-400/40 to-transparent" />

                {/* Header — draggable */}
                <div
                    className="flex items-center justify-between px-4 py-2.5 cursor-move border-b border-white/[0.06]"
                    onPointerDown={onHeaderPointerDown}
                    onPointerMove={onHeaderPointerMove}
                    onPointerUp={onHeaderPointerUp}
                    onPointerCancel={onHeaderPointerUp}
                >
                    <div className="flex items-center gap-2">
                        <div className="w-6 h-6 rounded-lg bg-gradient-to-br from-purple-500 to-violet-600 flex items-center justify-center shadow-lg shadow-purple-500/30">
                            <Camera className="w-3.5 h-3.5 text-white" />
                        </div>
                        <div>
                            <span className="text-xs font-bold text-white/90">Camera Angle</span>
                            <span className="text-[9px] text-neutral-500 ml-1.5">drag to move</span>
                        </div>
                    </div>
                    <div className="flex items-center gap-0.5">
                        <button onClick={() => setCollapsed(true)} className="p-1 hover:bg-white/10 rounded-lg transition-colors" title="Minimize">
                            <Minimize2 className="w-3.5 h-3.5 text-neutral-500 hover:text-white" />
                        </button>
                        <button onClick={onClose} className="p-1 hover:bg-white/10 rounded-lg transition-colors" title="Close">
                            <X className="w-3.5 h-3.5 text-neutral-500 hover:text-white" />
                        </button>
                    </div>
                </div>

                {/* Globe */}
                <div className="flex justify-center pt-3 pb-1 px-4">
                    <CameraAngleSphere
                        rotation={rotation}
                        tilt={tilt}
                        zoom={zoom}
                        size={200}
                        onChange={onChange}
                    />
                </div>

                {/* Prompt preview */}
                <div className="mx-4 mb-3 p-2.5 rounded-lg border border-purple-500/20"
                     style={{ background: 'linear-gradient(135deg, rgba(139,92,246,0.08), rgba(88,28,135,0.06))' }}>
                    <span className="text-[8px] font-bold text-purple-400/80 uppercase tracking-widest block mb-1">Injected Prompt</span>
                    <p className="text-[11px] text-purple-200/90 leading-relaxed">{prompt}</p>
                </div>

                <div className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-purple-500/20 to-transparent" />
            </div>
        </div>
    );
}

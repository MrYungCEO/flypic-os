'use client';

import { useEffect, useRef } from 'react';
import * as THREE from 'three';

interface GridScanProps {
  lineThickness?: number;
  linesColor?: string;
  scanColor?: string;
  gridScale?: number;
  scanOpacity?: number;
  noiseIntensity?: number;
  sensitivity?: number;
}

const vert = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }`;

const frag = `
precision highp float;
uniform vec3 iResolution;
uniform float iTime;
uniform vec2 uSkew;
uniform float uLineThickness;
uniform vec3 uLinesColor;
uniform vec3 uScanColor;
uniform float uGridScale;
uniform float uScanOpacity;
uniform float uNoise;
varying vec2 vUv;

void main(){
  vec2 p=(2.0*vUv*iResolution.xy-iResolution.xy)/iResolution.y;
  vec3 ro=vec3(0.0);
  vec3 rd=normalize(vec3(p,2.0));
  rd.xy+=uSkew*rd.z;
  vec3 color=vec3(0.0);
  float minT=1e20;
  float gs=max(1e-5,uGridScale);
  vec2 gridUV=vec2(0.0);
  for(int i=0;i<4;i++){
    float isY=float(i<2);
    float pos=mix(-0.2,0.2,float(i))*isY+mix(-0.5,0.5,float(i-2))*(1.0-isY);
    float num=pos-(isY*ro.y+(1.0-isY)*ro.x);
    float den=isY*rd.y+(1.0-isY)*rd.x;
    float t=num/den;
    vec3 h=ro+rd*t;
    bool use=t>0.0&&t<minT;
    gridUV=use?mix(h.zy,h.xz,isY)/gs:gridUV;
    minT=use?t:minT;
  }
  vec3 hit=ro+rd*minT;
  float dist=length(hit-ro);
  float fx=fract(gridUV.x);float fy=fract(gridUV.y);
  float ax=min(fx,1.0-fx);float ay=min(fy,1.0-fy);
  float wx=fwidth(gridUV.x);float wy=fwidth(gridUV.y);
  float hp=max(0.0,uLineThickness)*0.5;
  float lineX=1.0-smoothstep(hp*wx,hp*wx+wx,ax);
  float lineY=1.0-smoothstep(hp*wy,hp*wy+wy,ay);
  float lineMask=max(lineX,lineY);
  float fade=exp(-dist*2.0);
  float dur=2.0;float del=2.0;float cycle=dur+del;
  float phase=clamp((mod(iTime,cycle)-del)/dur,0.0,1.0);
  float scanZ=phase*2.0;
  float dz=abs(hit.z-scanZ);
  float sigma=0.15;
  float pulse=exp(-0.5*dz*dz/(sigma*sigma));
  float headFade=smoothstep(0.0,0.3,phase);
  float tailFade=1.0-smoothstep(0.7,1.0,phase);
  pulse*=headFade*tailFade*uScanOpacity;
  color=uLinesColor*lineMask*fade+uScanColor*pulse+uScanColor*pulse*0.25;
  float n=fract(sin(dot(gl_FragCoord.xy+vec2(iTime*123.4),vec2(12.9898,78.233)))*43758.5453);
  color+=(n-0.5)*uNoise;
  color=clamp(color,0.0,1.0);
  float alpha=clamp(max(lineMask*fade,pulse),0.0,1.0);
  gl_FragColor=vec4(color,alpha);
}`;

function srgbColor(hex: string) { const c = new THREE.Color(hex); return c.convertSRGBToLinear(); }

export default function GridScan({
  lineThickness = 1, linesColor = '#1a2a5e', scanColor = '#4488ff',
  gridScale = 0.1, scanOpacity = 0.4, noiseIntensity = 0.01, sensitivity = 0.55,
}: GridScanProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(el.clientWidth, el.clientHeight);
    el.appendChild(renderer.domElement);

    const uniforms: Record<string, any> = {
      iResolution: { value: new THREE.Vector3(el.clientWidth, el.clientHeight, 1) },
      iTime: { value: 0 }, uSkew: { value: new THREE.Vector2(0, 0) },
      uLineThickness: { value: lineThickness }, uLinesColor: { value: srgbColor(linesColor) },
      uScanColor: { value: srgbColor(scanColor) }, uGridScale: { value: gridScale },
      uScanOpacity: { value: scanOpacity }, uNoise: { value: noiseIntensity },
    };
    const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: vert, fragmentShader: frag, transparent: true, depthWrite: false });
    const scene = new THREE.Scene();
    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat));

    const target = { x: 0, y: 0 };
    const current = { x: 0, y: 0 };
    const scale = 0.06 + sensitivity * 0.14;

    const onMove = (e: MouseEvent) => {
      const r = el.getBoundingClientRect();
      target.x = ((e.clientX - r.left) / r.width * 2 - 1) * scale;
      target.y = -((e.clientY - r.top) / r.height * 2 - 1) * scale;
    };
    const onLeave = () => { target.x = 0; target.y = 0; };
    el.addEventListener('mousemove', onMove);
    el.addEventListener('mouseleave', onLeave);

    const resize = () => {
      renderer.setSize(el.clientWidth, el.clientHeight);
      uniforms.iResolution.value.set(el.clientWidth, el.clientHeight, 1);
    };
    window.addEventListener('resize', resize);
    const ro = new ResizeObserver(resize); ro.observe(el);

    let id: number;
    const tick = () => {
      id = requestAnimationFrame(tick);
      current.x += (target.x - current.x) * 0.06;
      current.y += (target.y - current.y) * 0.06;
      uniforms.uSkew.value.set(current.x, current.y);
      uniforms.iTime.value = performance.now() / 1000;
      renderer.render(scene, cam);
    };
    id = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener('resize', resize);
      ro.disconnect();
      el.removeEventListener('mousemove', onMove);
      el.removeEventListener('mouseleave', onLeave);
      if (el.contains(renderer.domElement)) el.removeChild(renderer.domElement);
      renderer.dispose(); mat.dispose();
    };
  }, []);

  return <div ref={ref} className="w-full h-full relative overflow-hidden" />;
}

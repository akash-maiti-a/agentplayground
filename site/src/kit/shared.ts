import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

export const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
export const finePointer = () =>
  typeof window !== 'undefined' && window.matchMedia('(pointer: fine)').matches;

export const pointer = { x: 0, y: 0 };
if (typeof window !== 'undefined') {
  window.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType !== 'mouse') return;
      pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
    },
    { passive: true },
  );
}

export type SceneProps = {
  section: HTMLElement;
  variant?: string;
};

/**
 * Scroll progress of a section, driven by GSAP ScrollTrigger (scrubbed via
 * critically damped smoothing in useFrame). Returns a ref whose `.value` is the
 * smoothed 0..1 progress and `.target` the raw one.
 */
export function useSectionProgress(
  section: HTMLElement,
  start = 'top bottom',
  end = 'bottom top',
) {
  const p = useRef({ target: 0, value: 0 });
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    const st = ScrollTrigger.create({
      trigger: section,
      start,
      end,
      onUpdate: (self) => {
        p.current.target = self.progress;
        invalidate();
      },
    });
    p.current.target = st.progress;
    p.current.value = reducedMotion() ? 0.5 : st.progress;
    if (reducedMotion()) p.current.target = 0.5;
    return () => st.kill();
  }, [section, start, end, invalidate]);
  useFrame((_, dt) => {
    if (reducedMotion()) return;
    p.current.value = THREE.MathUtils.damp(p.current.value, p.current.target, 4.5, Math.min(dt, 0.05));
  });
  return p;
}

export const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
export const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
export const range = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));

/**
 * Applies lerped mouse parallax (max ±0.15 rad by default) on top of whatever
 * the scene set as the camera's base orientation this frame. Call AFTER the
 * scene positions the camera (lower priority number runs first).
 */
export function useParallax(max = 0.15) {
  const cur = useRef({ x: 0, y: 0 });
  const enabled = useRef(false);
  useEffect(() => {
    enabled.current = finePointer() && !reducedMotion();
  }, []);
  useFrame(({ camera }, dt) => {
    if (!enabled.current) return;
    const k = 1 - Math.exp(-3 * Math.min(dt, 0.05));
    cur.current.x += (pointer.x - cur.current.x) * k;
    cur.current.y += (pointer.y - cur.current.y) * k;
    camera.rotateY(-cur.current.x * max);
    camera.rotateX(-cur.current.y * max * 0.6);
  }, 1);
}

export function makeLabelTexture(draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void, w = 1024, h = 640) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  draw(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export const COLORS = {
  ink: new THREE.Color('#05070b'),
  ink2: new THREE.Color('#0a0f16'),
  paper: new THREE.Color('#e8eef4'),
  signal: new THREE.Color('#38e1ff'),
  acid: new THREE.Color('#7cff6b'),
  alert: new THREE.Color('#ff4a2d'),
};

import { useEffect, useRef, useState } from 'react';

export const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = () => window.matchMedia('(hover: hover) and (pointer: fine)').matches;

// Tilts an element toward the pointer. The values ease toward the target every
// frame (a light spring), so the card has weight instead of snapping to the mouse.
// Off for touch screens and for people who prefer reduced motion.
export function useTilt(max = 9) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion() || !finePointer()) return;
    const cur = { x: 0, y: 0, mx: 50, my: 30 };
    const target = { ...cur };
    let frame = 0;

    const tick = () => {
      let moving = false;
      for (const k of ['x', 'y', 'mx', 'my']) {
        const d = target[k] - cur[k];
        cur[k] += d * 0.12;
        if (Math.abs(d) > 0.01) moving = true;
      }
      el.style.transform = `perspective(900px) rotateX(${cur.x}deg) rotateY(${cur.y}deg)`;
      el.style.setProperty('--mx', `${cur.mx}%`);
      el.style.setProperty('--my', `${cur.my}%`);
      frame = moving ? requestAnimationFrame(tick) : 0;
    };
    const kick = () => {
      if (!frame) frame = requestAnimationFrame(tick);
    };
    const onMove = (e) => {
      const r = el.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width; // 0..1
      const py = (e.clientY - r.top) / r.height;
      target.y = (px - 0.5) * 2 * max;
      target.x = -(py - 0.5) * 2 * max * 0.8;
      target.mx = px * 100;
      target.my = py * 100;
      kick();
    };
    const onLeave = () => {
      Object.assign(target, { x: 0, y: 0, mx: 50, my: 30 });
      kick();
    };
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerleave', onLeave);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerleave', onLeave);
    };
  }, [max]);
  return ref;
}

// Animates a number from its previous value to the new one (ease-out), so a new
// member visibly ticks the counters up during the live demo.
export function useCountUp(value, duration = 700) {
  const [shown, setShown] = useState(value ?? 0);
  const from = useRef(value ?? 0);
  useEffect(() => {
    if (value == null) return;
    if (prefersReducedMotion() || from.current === value) {
      from.current = value;
      setShown(value);
      return;
    }
    const start = performance.now();
    const a = from.current;
    let frame;
    const step = (now) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 4);
      setShown(a + (value - a) * eased);
      if (p < 1) frame = requestAnimationFrame(step);
      else from.current = value;
    };
    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
      from.current = value;
    };
  }, [value, duration]);
  return shown;
}

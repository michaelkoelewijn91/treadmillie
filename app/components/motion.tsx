import { useEffect, useRef, useState } from "react";

// Small motion helpers. Everything here stands still when the system asks for
// reduced motion, and only the tiny component that moves re-renders.

export const reducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

/**
 * A number that counts to its new value instead of jumping. `format` turns the
 * in-between values into text, so "9.24" km or "1:12:48" count the same way.
 * `from` starts the first count somewhere else (0 on the recap), `delay` waits first.
 */
export function CountUp({
  value,
  format,
  ms = 600,
  from,
  delay = 0,
}: {
  value: number;
  format: (n: number) => string;
  ms?: number;
  from?: number;
  delay?: number;
}) {
  const [shown, setShown] = useState(from ?? value);
  const at = useRef(from ?? value);
  useEffect(() => {
    const start = at.current;
    if (start === value || reducedMotion()) {
      at.current = value;
      setShown(value);
      return;
    }
    let raf = 0;
    let t0 = 0;
    const frame = (now: number) => {
      if (!t0) t0 = now;
      const t = Math.min((now - t0) / ms, 1);
      at.current = start + (value - start) * easeOut(t);
      setShown(at.current);
      if (t < 1) raf = requestAnimationFrame(frame);
    };
    const timer = setTimeout(() => (raf = requestAnimationFrame(frame)), delay);
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(raf);
    };
  }, [value, ms, delay]);
  return <>{format(shown)}</>;
}

/** Stays true for `ms` after `on` goes false, so a closing dialog keeps its content while it fades. */
export function useLinger(on: boolean, ms = 200) {
  const [shown, setShown] = useState(on);
  useEffect(() => {
    if (on) return setShown(true);
    const t = setTimeout(() => setShown(false), ms);
    return () => clearTimeout(t);
  }, [on, ms]);
  return on || shown;
}

const CONFETTI = ["#c6f432", "#ff8a3d", "#ff6fa8", "#ffd34d", "#ffe7a3", "#8d93e0"];

/** One burst of confetti over its (relative) parent, then it removes itself. */
export function Confetti({ pieces = 140, ms = 2800 }: { pieces?: number; ms?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [done, setDone] = useState(false);
  useEffect(() => {
    const c = canvas.current;
    if (!c || reducedMotion()) return setDone(true);
    const dpr = window.devicePixelRatio || 1;
    const w = c.offsetWidth;
    const h = c.offsetHeight;
    c.width = w * dpr;
    c.height = h * dpr;
    const ctx = c.getContext("2d")!;
    ctx.scale(dpr, dpr);
    // two cannons, bottom left and bottom right, aiming up and inwards
    const bits = Array.from({ length: pieces }, (_, i) => {
      const left = i % 2 === 0;
      const angle = (left ? -60 : -120) + (Math.random() - 0.5) * 50;
      const speed = 9 + Math.random() * 9;
      return {
        x: left ? w * 0.08 : w * 0.92,
        y: h,
        vx: Math.cos((angle * Math.PI) / 180) * speed,
        vy: Math.sin((angle * Math.PI) / 180) * speed,
        spin: Math.random() * Math.PI,
        vspin: (Math.random() - 0.5) * 0.3,
        size: 6 + Math.random() * 6,
        color: CONFETTI[i % CONFETTI.length],
      };
    });
    let raf = 0;
    let t0 = 0;
    const frame = (now: number) => {
      if (!t0) t0 = now;
      const t = (now - t0) / ms;
      ctx.clearRect(0, 0, w, h);
      ctx.globalAlpha = Math.max(0, Math.min(1, (1 - t) * 3));
      for (const b of bits) {
        b.vy += 0.28;
        b.vx *= 0.99;
        b.x += b.vx;
        b.y += b.vy;
        b.spin += b.vspin;
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(b.spin);
        ctx.scale(1, Math.cos(b.spin * 2));
        ctx.fillStyle = b.color;
        ctx.fillRect(-b.size / 2, -b.size / 4, b.size, b.size / 2);
        ctx.restore();
      }
      if (t < 1) raf = requestAnimationFrame(frame);
      else setDone(true);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [pieces, ms]);
  if (done) return null;
  return <canvas ref={canvas} aria-hidden="true" className="pointer-events-none absolute inset-0 z-[5] size-full" />;
}

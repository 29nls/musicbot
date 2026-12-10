'use client';
import { useEffect, useRef } from 'react';

// Nilai gambar canvas, bukan warna UI: pengecualian terdokumentasi di DESIGN.md.
// Latar dibaca dari token agar tetap satu sumber dengan :root.
export function HeroCanvas() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    let raf = 0;
    let w = 0, h = 0;
    const stage = getComputedStyle(document.documentElement).getPropertyValue('--stage').trim() || '#1d1d1d';

    const resize = () => {
      const r = canvas.getBoundingClientRect();
      w = r.width; h = r.height;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const draw = (t: number) => {
      const time = reduced ? 0 : t / 1000;
      ctx.fillStyle = stage;
      ctx.fillRect(0, 0, w, h);
      const orb = (x: number, y: number, r: number, color: string) => {
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, color);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      };
      orb(w * (0.5 + 0.08 * Math.sin(time * 0.11)), h * 0.42, Math.max(w, h) * 0.55, 'rgba(200,41,36,0.20)');
      orb(w * (0.82 + 0.05 * Math.cos(time * 0.09)), h * 0.8, Math.max(w, h) * 0.4, 'rgba(243,241,233,0.10)');
      if (!reduced && !document.hidden) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    const onVis = () => { if (!document.hidden && !reduced) raf = requestAnimationFrame(draw); };
    document.addEventListener('visibilitychange', onVis);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); document.removeEventListener('visibilitychange', onVis); };
  }, []);

  return <canvas ref={ref} aria-hidden style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }} />;
}

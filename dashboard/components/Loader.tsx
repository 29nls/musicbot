'use client';
import { useEffect, useRef } from 'react';

export function Loader({ onDone, label }: { onDone: () => void; label: string }) {
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) { onDone(); return; }
    const started = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - started) / 900);
      if (barRef.current) barRef.current.style.setProperty('--loader-per', `${Math.round(p * 100)}%`);
      if (p < 1) raf = requestAnimationFrame(tick); else onDone();
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [onDone]);

  return (
    <div role="status" aria-label={label}
      style={{ position: 'fixed', inset: 0, background: 'var(--stage-2)', color: 'var(--paper)',
        display: 'grid', placeItems: 'center', zIndex: 99 }}>
      <div style={{ textAlign: 'center' }}>
        <p style={{ fontFamily: 'var(--font-display)', fontSize: 28, letterSpacing: '0.05em', margin: 0 }}>HARMONY</p>
        <div ref={barRef} style={{ marginTop: 24, height: 6, borderRadius: '2em', overflow: 'hidden',
          background: 'var(--line-on-dark)', width: 'clamp(203px, 26vw, 300px)', marginLeft: 'auto', marginRight: 'auto' }}>
          <div style={{ height: '100%', width: 'var(--loader-per, 0%)', background: 'var(--paper)', borderRadius: '2em' }} />
        </div>
      </div>
    </div>
  );
}

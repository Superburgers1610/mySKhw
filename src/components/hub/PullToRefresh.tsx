'use client';

import { useEffect, useRef } from 'react';
import { RefreshIcon } from '@/components/icons';
import { USE_SUPABASE } from '@/services/supabase';
import { refreshFromServer } from '@/store';

const PULL = 60; // past this, letting go refreshes
const MAX = 110; // the rubber band never stretches further

/**
 * Pull to refresh at the top of the hub: a rubber-band circle spins while the app refreshes, then
 * springs back. Installed app only (a browser tab has its own pull to refresh). The demo waits
 * 400 ms instead; reduced motion skips the stretch and spring.
 */
export function PullToRefresh() {
  const ind = useRef<HTMLDivElement>(null);
  const icon = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    const el = ind.current;
    const ic = icon.current;
    if (!standalone || !el || !ic) return;
    const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let y0: number | null = null;
    let d = 0;
    let busy = false;
    let raf = 0;

    const draw = (dist: number) => {
      const k = Math.min(1, dist / PULL);
      el.style.opacity = dist > 1 ? String(0.4 + 0.6 * k) : '0';
      el.style.transform = `translate(-50%, ${-44 + dist * 0.75}px) scale(${0.6 + 0.4 * k})`;
      ic.style.transform = `rotate(${dist * 3}deg)`;
    };
    // Back to rest on a spring (stiffness 520, damping 24), with a small overshoot.
    const back = (from: number) => {
      if (reduced()) return draw(0);
      let x = from;
      let v = 0;
      let last = performance.now();
      const step = (t: number) => {
        const dt = Math.min(0.032, (t - last) / 1000);
        last = t;
        v += (-520 * x - 24 * v) * dt;
        x += v * dt;
        draw(Math.max(-6, x));
        if (Math.abs(x) > 0.3 || Math.abs(v) > 1) raf = requestAnimationFrame(step);
        else draw(0);
      };
      raf = requestAnimationFrame(step);
    };
    const refresh = async () => {
      busy = true;
      draw(PULL + 2);
      const spin = reduced()
        ? null
        : ic.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }], {
            duration: 700,
            iterations: Infinity,
          });
      const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
      await Promise.all([USE_SUPABASE ? refreshFromServer() : wait(400), wait(700)]);
      spin?.cancel();
      busy = false;
      back(PULL + 2);
    };

    const start = (e: TouchEvent) => {
      if (busy || window.scrollY > 0 || e.touches.length !== 1) return;
      y0 = e.touches[0]!.clientY;
      d = 0;
    };
    const move = (e: TouchEvent) => {
      if (y0 === null) return;
      const raw = e.touches[0]!.clientY - y0;
      if (raw <= 0 || window.scrollY > 0) {
        d = 0;
        draw(0);
        return;
      }
      d = MAX * (1 - Math.exp(-raw / MAX)); // the rubber band
      draw(d);
      if (e.cancelable && raw > 8) e.preventDefault(); // hold the page still while pulling
    };
    const end = () => {
      if (y0 === null) return;
      y0 = null;
      if (d > PULL) void refresh();
      else back(d);
    };
    window.addEventListener('touchstart', start, { passive: true });
    window.addEventListener('touchmove', move, { passive: false });
    window.addEventListener('touchend', end);
    window.addEventListener('touchcancel', end);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('touchstart', start);
      window.removeEventListener('touchmove', move);
      window.removeEventListener('touchend', end);
      window.removeEventListener('touchcancel', end);
    };
  }, []);

  return (
    <div
      ref={ind}
      aria-hidden
      style={{ opacity: 0, transform: 'translate(-50%, -44px) scale(.6)' }}
      className="pointer-events-none fixed top-[calc(env(safe-area-inset-top)+8px)] left-1/2 z-(--z-overlay) flex size-9 items-center justify-center rounded-full bg-surface text-accent shadow-card lg:hidden"
    >
      <span ref={icon} className="flex">
        <RefreshIcon size={20} strokeWidth={2.2} />
      </span>
    </div>
  );
}

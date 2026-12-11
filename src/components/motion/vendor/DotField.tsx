'use client';
/*
 * Dot Field, from React Bits (https://reactbits.dev), registry item DotField-TS-TW.
 * Copyright (c) 2026 David Haz. MIT + Commons Clause License Condition v1.0; the full notice is in
 * ./LICENSE.md and must stay with this file.
 *
 * Used for the front page's background dot grid below the hero. Dots part around the pointer and
 * settle back; touch devices and reduced motion draw the grid once, with no animation.
 */

import { useEffect, useRef } from 'react';
import { prefersReducedMotion } from '@/lib/motion';
import { tokenRgb } from './tokenRgb';

const RADIUS = 1.25; // dot radius, CSS px
const STEP = 22; // grid spacing
const CURSOR = 180; // bulge radius
const BULGE = 26; // max push, px

export function DotField({ className }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const live = !prefersReducedMotion() && window.matchMedia('(hover: hover)').matches;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rgb = (n: string) =>
      tokenRgb(n, canvas)
        .map((v) => Math.round(v * 255))
        .join(',');
    let from = '';
    let to = '';
    let w = 0;
    let h = 0;
    let ax = new Float32Array(0); // anchors
    let ay = new Float32Array(0);
    let sx = new Float32Array(0); // drawn positions
    let sy = new Float32Array(0);
    const m = { x: -1e4, y: -1e4, px: -1e4, py: -1e4, speed: 0 };
    let engage = 0;
    let raf = 0;

    const build = () => {
      const rect = canvas.getBoundingClientRect();
      w = rect.width;
      h = rect.height;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      from = rgb('--border-strong');
      to = rgb('--accent');
      const cols = Math.floor(w / STEP);
      const rows = Math.floor(h / STEP);
      const padX = (w - cols * STEP) / 2 + STEP / 2;
      const padY = (h - rows * STEP) / 2 + STEP / 2;
      ax = new Float32Array(cols * rows);
      ay = new Float32Array(cols * rows);
      for (let r = 0, i = 0; r < rows; r++)
        for (let c = 0; c < cols; c++, i++) {
          ax[i] = padX + c * STEP;
          ay[i] = padY + r * STEP;
        }
      sx = ax.slice();
      sy = ay.slice();
      draw();
    };

    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      const grad = ctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, `rgba(${from},0.9)`);
      grad.addColorStop(1, `rgba(${to},0.6)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      for (let i = 0; i < ax.length; i++) {
        ctx.moveTo(sx[i]! + RADIUS, sy[i]!);
        ctx.arc(sx[i]!, sy[i]!, RADIUS, 0, Math.PI * 2);
      }
      ctx.fill();
    };

    const tick = () => {
      const dx0 = m.x - m.px;
      const dy0 = m.y - m.py;
      m.speed += (Math.hypot(dx0, dy0) - m.speed) * 0.5;
      m.px = m.x;
      m.py = m.y;
      engage += (Math.min(m.speed / 5, 1) - engage) * 0.06;
      if (engage < 0.001) engage = 0;
      let moving = engage > 0;
      for (let i = 0; i < ax.length; i++) {
        const dx = m.x - ax[i]!;
        const dy = m.y - ay[i]!;
        const d2 = dx * dx + dy * dy;
        let tx = ax[i]!;
        let ty = ay[i]!;
        if (engage > 0.01 && d2 < CURSOR * CURSOR) {
          const d = Math.sqrt(d2);
          const t = 1 - d / CURSOR;
          const push = t * t * BULGE * engage;
          tx -= (dx / (d || 1)) * push;
          ty -= (dy / (d || 1)) * push;
        }
        sx[i] = sx[i]! + (tx - sx[i]!) * 0.15;
        sy[i] = sy[i]! + (ty - sy[i]!) * 0.15;
        if (Math.abs(tx - sx[i]!) > 0.05 || Math.abs(ty - sy[i]!) > 0.05) moving = true;
      }
      draw();
      raf = moving ? requestAnimationFrame(tick) : 0;
    };

    const onMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      m.x = e.clientX - rect.left;
      m.y = e.clientY - rect.top;
      if (raf === 0) raf = requestAnimationFrame(tick);
    };

    build();
    const ro = new ResizeObserver(build);
    ro.observe(canvas);
    // Theme or accent changes recolor the dots.
    const mo = new MutationObserver(build);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style'] });
    if (live) window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      mo.disconnect();
      window.removeEventListener('pointermove', onMove);
    };
  }, []);

  return <canvas ref={ref} aria-hidden className={className} />;
}

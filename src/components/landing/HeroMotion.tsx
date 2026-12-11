'use client';

import { useEffect, useRef } from 'react';
import { prefersReducedMotion } from '@/lib/motion';

/** Pointer devices that get the live WebGL background; touch gets the still. */
const LIVE_WAVES = '(hover: hover) and (pointer: fine)';
/** One frame of the waves, alpha only, from `node scripts/waves-still.mts`. */
const STILL = '/landing/waves.webp';

/** After the page has loaded and the main thread is idle: never in front of the LCP. */
function afterLoad(run: () => void): () => void {
  let idle = 0;
  const go = () => {
    idle = window.requestIdleCallback
      ? window.requestIdleCallback(run, { timeout: 1500 })
      : window.setTimeout(run, 200);
  };
  if (document.readyState === 'complete') go();
  else window.addEventListener('load', go, { once: true });
  return () => {
    window.removeEventListener('load', go);
    if (window.cancelIdleCallback) window.cancelIdleCallback(idle);
    else window.clearTimeout(idle);
  };
}

/**
 * WebGL 2 on a real GPU. A software renderer (headless browsers, VMs) would ray-march the waves on
 * the CPU and starve everything else, so it gets the still. Matching is by renderer name: an unknown
 * software renderer still gets the live waves.
 */
const gpuWebgl2 = () => {
  const gl = document.createElement('canvas').getContext('webgl2');
  const info = gl?.getExtension('WEBGL_debug_renderer_info');
  const renderer = info ? String(gl!.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
  return !!gl && !/swiftshader|llvmpipe|softpipe|software|basic render/i.test(renderer);
};

/**
 * The still, drawn into a 2D canvas that covers `layer` (object-fit: cover). A canvas, not an <img>
 * or a CSS background, so it can never become the page's LCP element.
 */
function drawStill(layer: HTMLElement): () => void {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  let bitmap: ImageBitmap | null = null;
  let stopped = false;
  const draw = () => {
    if (!ctx || !bitmap) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const { width, height } = layer.getBoundingClientRect();
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const scale = Math.max(canvas.width / bitmap.width, canvas.height / bitmap.height);
    const w = bitmap.width * scale;
    const h = bitmap.height * scale;
    // Bottom-aligned: the swell sits low in the frame, where the band is lightest.
    ctx.drawImage(bitmap, (canvas.width - w) / 2, canvas.height - h, w, h);
  };
  const ro = new ResizeObserver(draw);
  void fetch(STILL)
    .then((r) => r.blob())
    .then((b) => createImageBitmap(b))
    .then((b) => {
      if (stopped) return;
      bitmap = b;
      layer.appendChild(canvas);
      draw();
      ro.observe(layer);
      requestAnimationFrame(() => layer.setAttribute('data-live', ''));
    })
    .catch(() => {});
  return () => {
    stopped = true;
    ro.disconnect();
    canvas.remove();
  };
}

/**
 * Gradient Waves behind the hero band. Loaded with import() after the page has loaded, on the front
 * page, sign-in and the 404 only, so neither ogl nor the shader can reach an app route or delay the
 * LCP. Pointer devices with full motion and a GPU get the live waves; touch, reduced motion and no
 * GPU get the still. Renders the (empty) layer; the canvas fades in once it has drawn (globals.css).
 */
export function HeroMotion() {
  const layer = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let stop: (() => void) | null = null;
    let cancelled = false;
    const cancel = afterLoad(() => {
      const el = layer.current;
      if (cancelled || !el) return;
      if (prefersReducedMotion() || !window.matchMedia(LIVE_WAVES).matches || !gpuWebgl2()) {
        stop = drawStill(el);
        return;
      }
      void import('@/components/motion/vendor/GradientWaves').then((m) => {
        if (cancelled) return;
        stop = m.startGradientWaves(el) ?? drawStill(el);
        requestAnimationFrame(() => el.setAttribute('data-live', ''));
      });
    });
    return () => {
      cancelled = true;
      cancel();
      stop?.();
    };
  }, []);

  return <div ref={layer} aria-hidden data-motion="waves" className="hero-waves" />;
}

'use client';

import { useEffect } from 'react';
import { prefersReducedMotion } from '@/lib/motion';

/** The first of these means the visitor is about to scroll, the only time GSAP has work to do. */
const INTENT = ['scroll', 'wheel', 'touchstart', 'pointerdown', 'keydown'] as const;

/**
 * Loads the front page's motion (motionScript.ts: GSAP + ScrollTrigger) on `/` only, at the
 * visitor's first scroll, touch, click or key press. Every GSAP effect is scroll-driven, and loading
 * it any earlier would put its parse time in front of the page's first paint (LCP). Renders nothing.
 */
export function LandingMotion() {
  // After 80px of scroll the nav turns solid navy with a hairline (CSS on data-solid). It lives
  // here, not in the GSAP chunk, so it never waits for a download.
  useEffect(() => {
    const bar = document.querySelector('[data-motion="nav"]');
    let frame = 0;
    const update = () => {
      frame = 0;
      bar?.toggleAttribute('data-solid', window.scrollY > 80);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    let stop: (() => void) | undefined;
    let cancelled = false;
    const go = () => {
      INTENT.forEach((e) => window.removeEventListener(e, go));
      void import('./motionScript').then((m) => {
        if (!cancelled) stop = m.start({ reduced: prefersReducedMotion() });
      });
    };
    INTENT.forEach((e) => window.addEventListener(e, go, { once: true, passive: true }));
    // A reload restores a scrolled position without a scroll event reaching us.
    if (window.scrollY > 0) go();
    return () => {
      cancelled = true;
      INTENT.forEach((e) => window.removeEventListener(e, go));
      stop?.();
    };
  }, []);
  return null;
}

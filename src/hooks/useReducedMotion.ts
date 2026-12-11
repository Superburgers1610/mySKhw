import { useSyncExternalStore } from 'react';
import { REDUCED_QUERY, prefersReducedMotion } from '@/lib/motion';

function subscribe(onChange: () => void) {
  const mq = window.matchMedia(REDUCED_QUERY);
  mq.addEventListener('change', onChange);
  // `reduce-motion` on <html> also counts as reduced motion.
  const mo = new MutationObserver(onChange);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  return () => {
    mq.removeEventListener('change', onChange);
    mo.disconnect();
  };
}

/**
 * The reduced-motion check for the app and the front page: the OS setting, or the /dev/motion
 * preview toggle. False on the server and before hydration.
 */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, prefersReducedMotion, () => false);
}

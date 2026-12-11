// Motion tokens: every duration, easing, spring and stagger comes from here. Plain values with no
// library import, so the app (Framer Motion) and the front page (GSAP) share them.

/** Durations in seconds (Framer and GSAP both take seconds). */
export const dur = {
  /** Press states, small fades, the route cross-fade. */
  fast: 0.12,
  /** Most enters: toasts, chips, expand. */
  base: 0.2,
  /** Larger layout moves, strip bars. */
  slow: 0.32,
} as const;

/** Exits run at about 70% of the enter. */
export const exit = (enter: number) => Math.round(enter * 0.7 * 1000) / 1000;

/** Cubic béziers as arrays (Framer) and as CSS strings (GSAP, CSS). */
export const ease = {
  out: [0.2, 0.8, 0.2, 1],
  in: [0.4, 0, 1, 1],
} as const;
export const easeCss = {
  out: 'cubic-bezier(.2,.8,.2,1)',
  in: 'cubic-bezier(.4,0,1,1)',
} as const;

export const spring = {
  /** Selected-day block, tab bar, chip pill. */
  snappy: { type: 'spring', stiffness: 520, damping: 40 },
  /** Sheets, panels, list reflow. */
  soft: { type: 'spring', stiffness: 320, damping: 32 },
  /**
   * The day pickers' block while you press and drag across days: a little overshoot as it lands
   * and as it un-squishes.
   */
  springy: { type: 'spring', stiffness: 520, damping: 26 },
} as const;

/** Per-item stagger for lists (roster names, notices), capped at 8 items. */
const stagger = {
  list: 0.025,
  max: 8,
} as const;
/** The delay for the i-th item of a staggered list. */
export const staggerDelay = (i: number) => Math.min(i, stagger.max - 1) * stagger.list;

/** Reduced motion: fades stay, at 120 ms or less; everything else is instant. */
export const REDUCED_QUERY = '(prefers-reduced-motion: reduce)';

/** Non-React check for the same setting (the front page's motion script, one-off handlers). */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    document.documentElement.classList.contains('reduce-motion') ||
    window.matchMedia(REDUCED_QUERY).matches
  );
}

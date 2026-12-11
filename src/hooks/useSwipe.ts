import { useRef, type TouchEvent } from 'react';

/**
 * A quick sideways swipe: over 60px across, at least twice as far across as down, within 600ms.
 * `onSwipe(1)` for next (swiped left), `onSwipe(-1)` for previous. Vertical scrolling and slow
 * drags never count. Used by the planner's day and the calendar's month.
 */
export function useSwipe(onSwipe: (dir: 1 | -1) => void) {
  const start = useRef<{ x: number; y: number; at: number } | null>(null);
  return {
    onTouchStart: (e: TouchEvent) => {
      const p = e.touches[0]!;
      start.current =
        e.touches.length === 1 ? { x: p.clientX, y: p.clientY, at: e.timeStamp } : null;
    },
    onTouchEnd: (e: TouchEvent) => {
      const s = start.current;
      start.current = null;
      const p = e.changedTouches[0]!;
      if (!s) return;
      const dx = p.clientX - s.x;
      const dy = p.clientY - s.y;
      if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy) && e.timeStamp - s.at < 600)
        onSwipe(dx < 0 ? 1 : -1);
    },
  };
}

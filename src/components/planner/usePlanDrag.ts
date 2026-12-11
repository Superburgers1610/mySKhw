'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import { clampBlock, DAY_MIN, SNAP, snap } from '@/domain/planner';
import type { FeedItem, PlanBlock } from '@/domain/types';

/** The timeline's scale: 64px an hour, with room above 00:00 for its label. */
export const PX = 64 / 60;
export const PAD = 12;

export type DragSpec =
  /** A tray card pulled onto the day. */
  | { kind: 'new'; item: FeedItem; minutes: number }
  /** A block moved, or stretched by its top or bottom edge. */
  | { kind: 'move' | 'top' | 'bottom'; block: PlanBlock };

export type Span = { start: number; minutes: number };

export interface DragState {
  spec: DragSpec;
  /** The pointer, for the card that follows it (tray drags). */
  x: number;
  y: number;
  /** Where it would land; null while outside the timeline. */
  at: Span | null;
}

/** Touch: hold this long without moving to pick something up (moving sooner scrolls). */
const HOLD_MS = 300;
const SLOP = { touch: 8, mouse: 4 };
/** Near the timeline's top or bottom edge, it scrolls. */
const EDGE = 48;

/**
 * Drag and drop for the Planner with pointer events: a mouse drags after a 4px move; a finger or
 * pen holds for 300ms first, so a quick swipe still scrolls the tray or the day. While dragging,
 * the timeline scrolls near its edges and the landing time snaps to 15 minutes. Esc cancels.
 *
 * `root` gets a non-passive touchmove listener for as long as the planner is on screen: Chrome
 * decides at touchstart whether it may cancel a touch's moves, so one added mid-gesture is too late
 * to stop the page scrolling under the finger.
 */
export function usePlanDrag(
  root: RefObject<HTMLElement | null>,
  timeline: RefObject<HTMLElement | null>,
  onDrop: (spec: DragSpec, at: Span) => void,
) {
  const [drag, setDrag] = useState<DragState | null>(null);
  const active = useRef(false);
  /** True for the click that follows a drag's pointerup, so it isn't also a tap. */
  const dragged = useRef(false);
  const drop = useRef(onDrop);
  const stop = useRef<() => void>(() => {});
  useEffect(() => {
    drop.current = onDrop;
  });
  useEffect(() => {
    const el = root.current;
    const hold = (e: TouchEvent) => {
      if (active.current) e.preventDefault();
    };
    el?.addEventListener('touchmove', hold, { passive: false });
    return () => {
      el?.removeEventListener('touchmove', hold);
      stop.current();
    };
  }, [root]);

  /**
   * Starts watching a press on a tray card or a block. `hold`: a finger must hold still first (the
   * element scrolls otherwise); without it the element is `touch-none` (a selected block, a handle).
   */
  const start = useCallback(
    (e: ReactPointerEvent, spec: DragSpec, hold = true) => {
      if (e.button !== 0 || !e.isPrimary) return;
      stop.current();
      const touch = e.pointerType !== 'mouse' && hold;
      const id = e.pointerId;
      const x0 = e.clientX;
      const y0 = e.clientY;
      let x = x0;
      let y = y0;
      let grab = 0;
      let raf = 0;
      // Edge scrolling waits until the pointer has been well inside the timeline: a card pulled
      // down from the strip crosses its top edge on the way in.
      let armed = false;
      let at: Span | null = null;

      /** The minute under the pointer, and whether it's over the timeline. */
      const minuteAt = () => {
        const el = timeline.current!;
        const r = el.getBoundingClientRect();
        return {
          m: (y - r.top + el.scrollTop - PAD) / PX,
          inside: x >= r.left && x <= r.right && y >= r.top && y <= r.bottom,
        };
      };
      const where = (): Span | null => {
        if (!timeline.current) return null;
        const { m, inside } = minuteAt();
        switch (spec.kind) {
          case 'new':
            return inside ? clampBlock(m - SNAP, spec.minutes) : null;
          case 'move':
            return inside ? clampBlock(m - grab, spec.block.minutes) : null;
          case 'top': {
            const end = spec.block.start + spec.block.minutes;
            const s = Math.min(end - SNAP, Math.max(0, snap(m)));
            return { start: s, minutes: end - s };
          }
          case 'bottom': {
            const end = Math.max(spec.block.start + SNAP, Math.min(DAY_MIN, snap(m)));
            return { start: spec.block.start, minutes: end - spec.block.start };
          }
        }
      };
      const update = () => {
        at = where();
        setDrag({ spec, x, y, at });
      };
      const scroll = () => {
        const el = timeline.current;
        if (el) {
          const r = el.getBoundingClientRect();
          const by =
            y < r.top + EDGE ? y - r.top - EDGE : y > r.bottom - EDGE ? y - r.bottom + EDGE : 0;
          const across = x >= r.left && x <= r.right;
          if (across && !by) armed = true;
          if (armed && by && across) {
            el.scrollTop += Math.max(-16, Math.min(16, by / 3));
            update();
          }
        }
        raf = requestAnimationFrame(scroll);
      };
      const activate = () => {
        active.current = true;
        if (touch) navigator.vibrate?.(10);
        update();
        raf = requestAnimationFrame(scroll);
      };
      // Where the block was taken hold of: it keeps that spot under the pointer.
      if (spec.kind === 'move' && timeline.current) grab = minuteAt().m - spec.block.start;
      const timer = touch ? setTimeout(activate, HOLD_MS) : undefined;

      const end = () => {
        clearTimeout(timer);
        cancelAnimationFrame(raf);
        if (active.current) {
          dragged.current = true;
          setTimeout(() => (dragged.current = false));
        }
        active.current = false;
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', cancel);
        window.removeEventListener('keydown', key);
        window.removeEventListener('contextmenu', menu);
        setDrag(null);
        stop.current = () => {};
      };
      const move = (ev: PointerEvent) => {
        if (ev.pointerId !== id) return;
        x = ev.clientX;
        y = ev.clientY;
        if (active.current) return update();
        if (Math.hypot(x - x0, y - y0) > (touch ? SLOP.touch : SLOP.mouse)) {
          if (touch)
            end(); // a swipe: let it scroll
          else activate();
        }
      };
      const up = (ev: PointerEvent) => {
        if (ev.pointerId !== id) return;
        const landed = active.current ? at : null;
        end();
        if (landed) drop.current(spec, landed);
      };
      const cancel = (ev: PointerEvent) => ev.pointerId === id && end();
      const key = (ev: KeyboardEvent) => ev.key === 'Escape' && end();
      // A long press opens the context menu on some phones.
      const menu = (ev: Event) => ev.preventDefault();

      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', cancel);
      window.addEventListener('keydown', key);
      window.addEventListener('contextmenu', menu);
      stop.current = end;
    },
    [timeline],
  );

  return { drag, start, dragged };
}

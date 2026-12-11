'use client';

/*
 * Swipe Toast, from React Bits (https://reactbits.dev), registry item SwipeToast-TS-TW.
 * Copyright (c) 2026 David Haz. MIT + Commons Clause License Condition v1.0; the full notice is in
 * ./LICENSE.md and must stay with this file.
 *
 * Used for app toasts: swipe down to dismiss; the fuse burns down the time left and pauses on hover,
 * focus, a drag or a hidden tab; Esc dismisses. The card is not a live region (the Toaster announces).
 */

import { animate, useMotionValue, useTransform } from 'motion/react';
import * as motion from 'motion/react-m';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { useReducedMotion } from '@/hooks/useReducedMotion';

export type SwipeToastCloseReason = 'timeout' | 'swipe' | 'action' | 'escape';
type Phase = 'open' | 'closing' | 'gone';

export interface SwipeToastProps {
  title?: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  actionLabel?: ReactNode;
  onAction?: () => void;
  onClose?: (reason: SwipeToastCloseReason) => void;
  slideMs?: number;
  swipeDistance?: number;
  duration?: number;
  children?: ReactNode;
}

type Sample = [number, number];
interface Drag {
  id: number;
  startY: number;
  grab: number | null;
  moved: boolean;
  hist: Sample[];
}

const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1];
const FLICK = 0.11;
const DEAD_ZONE = 3;
const RESIST_PX = 24;
const COLLAPSE_MS = 200;
const EXIT = 0.7;
const BURN = [{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }];
const HAS_STARTING_STYLE = typeof window !== 'undefined' && 'CSSStartingStyleRule' in window;

const rubberband = (over: number, dim: number, c = 0.55) =>
  (over * dim * c) / (dim + c * Math.abs(over));
const velocityOf = (hist: Sample[]) => {
  if (hist.length < 2) return 0;
  const [t0, y0] = hist[0]!;
  const [t1, y1] = hist[hist.length - 1]!;
  return performance.now() - t1 > 100 ? 0 : (y1 - y0) / Math.max(1, t1 - t0);
};

export function SwipeToast({
  title,
  description,
  icon,
  actionLabel,
  onAction,
  onClose,
  slideMs = 400,
  swipeDistance = 40,
  duration = 5000,
  children,
}: SwipeToastProps) {
  const reduce = useReducedMotion();
  const [phase, setPhase] = useState<Phase>('open');
  const [instant, setInstant] = useState(false);
  const [mounted, setMounted] = useState(HAS_STARTING_STYLE);
  const cardRef = useRef<HTMLDivElement>(null);
  const fuseRef = useRef<HTMLElement>(null);
  const anim = useRef<Animation | null>(null);
  const drag = useRef<Drag | null>(null);
  const flags = useRef({ hover: false, interacting: false, focus: false, hidden: false });
  const lastInput = useRef<'pointer' | 'keyboard'>('pointer');
  const pendingClose = useRef<SwipeToastCloseReason | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const leaving = useRef(false);
  const phaseRef = useRef(phase);
  const latest = useRef({ onClose, onAction, slideMs });
  useLayoutEffect(() => {
    phaseRef.current = phase;
    latest.current = { onClose, onAction, slideMs };
  });

  const y = useMotionValue(0);
  const fade = useMotionValue(1);
  const transform = useTransform(y, (v) => `translateY(${v}px)`);

  const syncFuse = () => {
    const a = anim.current;
    if (!a) return;
    const f = flags.current;
    if (f.hover || f.interacting || f.focus || f.hidden) a.pause();
    else if (a.playState === 'paused') a.play();
  };
  const finish = (why: SwipeToastCloseReason) => {
    setPhase('gone');
    leaving.current = false;
    closeTimer.current = setTimeout(() => latest.current.onClose?.(why), COLLAPSE_MS);
  };
  const close = (why: SwipeToastCloseReason) => {
    if (phaseRef.current !== 'open' || leaving.current) return;
    if (drag.current) {
      pendingClose.current = why;
      return;
    }
    anim.current?.pause();
    const now = why === 'escape' || (why === 'action' && lastInput.current === 'keyboard');
    setInstant(now);
    setPhase('closing');
    clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(
      () => finish(why),
      now ? 0 : latest.current.slideMs * EXIT + 60,
    );
  };
  const rescue = () => {
    clearTimeout(closeTimer.current);
    setInstant(false);
    y.set(0);
    fade.set(1);
    setPhase('open');
  };

  useEffect(() => {
    if (!HAS_STARTING_STYLE) requestAnimationFrame(() => setMounted(true));
  }, []);
  useEffect(() => {
    if (phase !== 'open' || duration <= 0 || !fuseRef.current) return undefined;
    anim.current?.cancel();
    const a = fuseRef.current.animate(BURN, { duration, easing: 'linear', fill: 'forwards' });
    a.onfinish = () => close('timeout');
    anim.current = a;
    syncFuse();
    return () => {
      a.onfinish = null;
      a.pause();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, duration]);
  useEffect(() => {
    const onVisibility = () => {
      flags.current.hidden = document.hidden;
      syncFuse();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      clearTimeout(closeTimer.current);
      anim.current?.cancel();
    };
  }, []);

  const swipeOut = (dy: number, v: number) => {
    anim.current?.pause();
    leaving.current = true;
    pendingClose.current = null;
    if (!reduce && cardRef.current) {
      void animate(y, dy + cardRef.current.offsetHeight, {
        type: 'spring',
        duration: 0.3,
        bounce: 0,
        velocity: v * 1000,
      });
    }
    void animate(fade, 0, { duration: 0.2, ease: EASE_OUT }).then(() => finish('swipe'));
  };
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    lastInput.current = 'pointer';
    if (
      e.button !== 0 ||
      drag.current ||
      leaving.current ||
      (e.target as HTMLElement).closest('button')
    )
      return;
    if (phaseRef.current === 'closing') rescue();
    try {
      cardRef.current?.setPointerCapture(e.pointerId);
    } catch {}
    y.stop();
    drag.current = {
      id: e.pointerId,
      startY: e.clientY,
      grab: null,
      moved: false,
      hist: [[performance.now(), y.get()]],
    };
    flags.current.interacting = true;
    syncFuse();
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    if (d.grab === null) {
      if (Math.abs(e.clientY - d.startY) < DEAD_ZONE) return;
      d.grab = e.clientY - y.get();
      if (cardRef.current) cardRef.current.dataset.swiping = '';
    }
    const raw = e.clientY - d.grab;
    const next = raw >= 0 ? raw : rubberband(raw, RESIST_PX);
    y.set(next);
    d.moved = true;
    d.hist.push([performance.now(), next]);
    if (d.hist.length > 4) d.hist.shift();
  };
  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    if (cardRef.current) delete cardRef.current.dataset.swiping;
    try {
      cardRef.current?.releasePointerCapture(e.pointerId);
    } catch {}
    flags.current.interacting = false;
    const dy = y.get();
    const v = velocityOf(d.hist);
    if (dy > 0 && (v > FLICK || (dy >= swipeDistance && v >= 0))) {
      swipeOut(dy, v);
      return;
    }
    if (d.moved) {
      void animate(
        y,
        0,
        reduce
          ? { duration: 0.2, ease: EASE_OUT }
          : { type: 'spring', duration: 0.5, bounce: 0.2, velocity: v * 1000 },
      );
    }
    const queued = pendingClose.current;
    pendingClose.current = null;
    if (queued) close(queued);
    else syncFuse();
  };

  return (
    <div
      className="group pointer-events-auto grid w-full [grid-template-rows:1fr] [transition:grid-template-rows_var(--st-slide)_cubic-bezier(0.23,1,0.32,1)] starting:[grid-template-rows:0fr] data-[mounted=false]:[grid-template-rows:0fr] data-[phase=closing]:[grid-template-rows:0fr] data-[phase=closing]:[transition-duration:calc(var(--st-slide)*0.7)] data-[phase=gone]:[grid-template-rows:0fr] data-[phase=gone]:[transition-duration:200ms]"
      data-phase={phase}
      data-instant={instant ? '' : undefined}
      data-mounted={mounted ? 'true' : 'false'}
      style={{ '--st-slide': `${slideMs}ms` } as CSSProperties}
    >
      <div className="min-h-0">
        <div className="mt-2 [transform:translateY(0)] opacity-100 [transition:transform_var(--st-slide)_cubic-bezier(0.23,1,0.32,1),opacity_calc(var(--st-slide)*0.6)_ease] group-data-[instant]:[transition-duration:0s] group-data-[mounted=false]:[transform:translateY(100%)] group-data-[mounted=false]:opacity-0 group-data-[phase=closing]:[transform:translateY(100%)] group-data-[phase=closing]:opacity-0 group-data-[phase=closing]:[transition:transform_calc(var(--st-slide)*0.7)_cubic-bezier(0.23,1,0.32,1),opacity_calc(var(--st-slide)*0.5)_ease] group-data-[phase=gone]:invisible group-data-[phase=gone]:[transform:translateY(100%)] group-data-[phase=gone]:opacity-0 starting:[transform:translateY(100%)] starting:opacity-0 motion-reduce:[transform:none]! motion-reduce:[transition:opacity_200ms_ease]">
          <motion.div
            ref={cardRef}
            className="relative flex min-h-14 cursor-grab touch-none items-center gap-3 overflow-hidden rounded-card bg-surface py-2.5 pr-2 pl-4 text-body text-ink dark:bg-toast-bg dark:text-toast-fg shadow-float select-none [-webkit-tap-highlight-color:transparent] [-webkit-touch-callout:none] data-[swiping]:cursor-grabbing"
            style={{ transform, opacity: fade }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onPointerEnter={(e) => {
              if (e.pointerType !== 'mouse') return;
              flags.current.hover = true;
              syncFuse();
            }}
            onPointerLeave={(e) => {
              if (e.pointerType !== 'mouse') return;
              flags.current.hover = false;
              syncFuse();
            }}
            onFocus={() => {
              flags.current.focus = true;
              syncFuse();
            }}
            onBlur={(e) => {
              if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
              flags.current.focus = false;
              syncFuse();
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') lastInput.current = 'keyboard';
              if (e.key === 'Escape') {
                e.stopPropagation();
                close('escape');
              }
            }}
          >
            {icon}
            <span className="flex min-w-0 flex-auto flex-col gap-0.5 py-1">
              {title && <span className="leading-snug font-semibold">{title}</span>}
              {description && (
                <span className={title ? 'text-small leading-snug opacity-80' : 'leading-snug'}>
                  {description}
                </span>
              )}
              {children}
            </span>
            {actionLabel && (
              <button
                type="button"
                className="h-11 shrink-0 cursor-pointer rounded-full px-4 font-semibold transition-transform duration-150 active:scale-[.97] motion-reduce:active:scale-100"
                onClick={() => {
                  latest.current.onAction?.();
                  close('action');
                }}
              >
                {actionLabel}
              </button>
            )}
            {/* The fuse: the time left, burning down (paused on hover, focus or a drag). */}
            <i
              ref={fuseRef}
              aria-hidden
              className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 origin-left bg-[linear-gradient(90deg,transparent,var(--color-neon)_30%,var(--color-neon)_70%,transparent)]"
            />
          </motion.div>
        </div>
      </div>
    </div>
  );
}

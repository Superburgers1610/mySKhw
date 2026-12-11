'use client';

/*
 * Rubber Segment, from React Bits (https://reactbits.dev), registry item RubberSegment-TS-TW.
 * Copyright (c) 2026 David Haz. MIT + Commons Clause License Condition v1.0; the full notice is in
 * ./LICENSE.md and must stay with this file.
 *
 * Used for segmented controls: the selected pill stretches toward the new segment and lands on a spring.
 */

import { animate, useMotionValue, useTransform, type MotionValue } from 'motion/react';
import * as motion from 'motion/react-m';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { dur, ease, spring } from '@/lib/motion';
import { cx } from '@/components/ui/cx';

export interface RubberSegmentItem {
  value: string;
  label: ReactNode;
}

export interface RubberSegmentProps {
  items: readonly RubberSegmentItem[];
  value: string;
  onChange: (value: string, index: number) => void;
  /** Accessible name of the radio group. */
  label: string;
  variant?: 'surface' | 'band';
  /** How far (%) the pill stretches toward its target before it lands. */
  stretch?: number;
  /** px the trailing edge overshoots before it settles. */
  squash?: number;
  /** How far a flick carries (0–100). */
  glide?: number;
  draggable?: boolean;
  className?: string;
}

type Slot = { l: number; r: number };
type Sample = [number, number];
type Drag = {
  id: number;
  x0: number;
  slot: number;
  onThumb: boolean;
  live: boolean;
  offset: number;
  w: number;
  hist: Sample[];
};

const INSET = 3;
const SPRING_MOMENTUM = { type: 'spring' as const, duration: 0.4, bounce: 0.2 };
const SPRING_RELAX = { type: 'spring' as const, duration: 0.16, bounce: 0 };
const HANDOFF = 0.15;
const FLICK = 110;
const MAX_VELOCITY = 2000;
const DEADZONE = 4;
const SLOP = 10;
const RUBBER = 0.55;

const STYLES = {
  surface: {
    track: 'bg-segment-track',
    off: 'text-text-2',
    pill: 'bg-surface font-semibold text-ink',
    shadow: 'drop-shadow(0 1px 2px rgb(15 23 41 / 0.12))',
  },
  band: {
    track: 'border border-band-control-border bg-band-control',
    off: 'text-band-text-2',
    pill: 'bg-accent-fill font-medium text-accent-fg',
    shadow: 'drop-shadow(0 4px 9px rgb(var(--glow-rgb) / 0.55))',
  },
} as const;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const rubber = (over: number, dim: number) =>
  (over * dim * RUBBER) / (dim + RUBBER * Math.abs(over));
const project = (v: number, glide: number) => {
  const d = 1 - 0.1 * Math.pow(0.05, glide / 100);
  return ((v / 1000) * d) / (1 - d);
};
const velocityOf = (hist: Sample[], now: number) => {
  const recent = hist.filter(([t]) => now - t <= 100);
  if (recent.length < 2) return 0;
  const [t0, x0] = recent[0]!;
  const [t1, x1] = recent[recent.length - 1]!;
  return t1 - t0 >= 8 ? ((x1 - x0) / (t1 - t0)) * 1000 : 0;
};
const nearestSlot = (slots: Slot[], x: number) => {
  let best = 0;
  for (let i = 1; i < slots.length; i++) {
    const mid = (s: Slot) => (s.l + s.r) / 2;
    if (Math.abs(mid(slots[i]!) - x) < Math.abs(mid(slots[best]!) - x)) best = i;
  }
  return best;
};

export function RubberSegment({
  items,
  value,
  onChange,
  label,
  variant = 'surface',
  stretch = 100,
  squash = 3,
  glide = 75,
  draggable = true,
  className,
}: RubberSegmentProps) {
  const index = Math.max(
    0,
    items.findIndex((item) => item.value === value),
  );
  const reduce = useReducedMotion();
  const s = STYLES[variant];

  const trackRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const slots = useRef<Slot[]>([]);
  const box = useRef<DOMRect | null>(null);
  const committed = useRef(index);
  const handoff = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const drag = useRef<Drag | null>(null);
  const gen = useRef(0);
  const [measured, setMeasured] = useState(false);

  const edgeL = useMotionValue(0);
  const edgeR = useMotionValue(0);
  const innerW = useMotionValue(0);
  const clipPath = useTransform(
    () =>
      `inset(0 ${Math.max(0, innerW.get() - edgeR.get())}px 0 ${Math.max(0, edgeL.get())}px round calc(var(--radius-field) - 3px))`,
  );

  const jumpTo = (i: number) => {
    const slot = slots.current[i];
    if (!slot) return;
    clearTimeout(handoff.current);
    gen.current += 1;
    edgeL.jump(slot.l);
    edgeR.jump(slot.r);
  };

  const measure = () => {
    const track = trackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    box.current = rect;
    slots.current = items.map((_, i) => {
      const el = itemRefs.current[i];
      if (!el) return { l: 0, r: 0 };
      const r = el.getBoundingClientRect();
      return { l: r.left - rect.left - INSET, r: r.right - rect.left - INSET };
    });
    innerW.set(rect.width - INSET * 2);
    jumpTo(committed.current);
    if (rect.width > 0) setMeasured(true);
  };

  const listKey = items.map((item) => item.value).join('|');
  useLayoutEffect(() => {
    measure();
    const observer = new ResizeObserver(measure);
    if (trackRef.current) observer.observe(trackRef.current);
    void document.fonts?.ready.then(measure);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listKey]);

  // A value changed from outside (URL, another control): move without the stretch.
  useEffect(() => {
    if (!drag.current && committed.current !== index) {
      committed.current = index;
      jumpTo(index);
    }
  });

  useEffect(
    () => () => {
      clearTimeout(handoff.current);
      edgeL.stop();
      edgeR.stop();
    },
    [edgeL, edgeR],
  );

  const commit = (i: number) => {
    committed.current = i;
    if (i === index) return;
    onChange(items[i]!.value, i);
  };

  const land = (to: number, v: number | null, flick: boolean, withSquash: boolean) => {
    const b = slots.current[to];
    if (!b) return;
    const g = ++gen.current;
    const dir = Math.sign((b.l + b.r) / 2 - (edgeL.get() + edgeR.get()) / 2) || 1;
    const [lead, leadTo, trail, trailTo] =
      dir > 0 ? [edgeR, b.r, edgeL, b.l] : [edgeL, b.l, edgeR, b.r];
    const velocityFor = (mv: MotionValue<number>) =>
      clamp(v === null ? mv.getVelocity() : v, -MAX_VELOCITY, MAX_VELOCITY);
    animate(lead, leadTo, {
      ...(flick ? SPRING_MOMENTUM : spring.snappy),
      velocity: velocityFor(lead),
    });
    const trailVelocity = velocityFor(trail);
    if (!withSquash || squash <= 0) {
      animate(trail, trailTo, { ...spring.snappy, velocity: trailVelocity });
      return;
    }
    void animate(trail, trailTo + dir * squash, { ...spring.snappy, velocity: trailVelocity }).then(
      () => {
        if (gen.current === g) animate(trail, trailTo, SPRING_RELAX);
      },
    );
  };

  const travel = (from: number, to: number) => {
    const a = slots.current[from];
    const b = slots.current[to];
    if (!a || !b) return;
    clearTimeout(handoff.current);
    gen.current += 1;
    if (reduce) {
      edgeL.jump(b.l);
      edgeR.jump(b.r);
      return;
    }
    const u = stretch / 100;
    const tween = { duration: dur.base, ease: ease.out };
    animate(edgeL, b.l + (Math.min(a.l, b.l) - b.l) * u, tween);
    animate(edgeR, b.r + (Math.max(a.r, b.r) - b.r) * u, tween);
    handoff.current = setTimeout(() => land(to, null, false, true), HANDOFF * 1000);
  };

  const select = (i: number) => {
    if (i === committed.current) return;
    const from = committed.current;
    commit(i);
    travel(from, i);
  };

  const localX = (e: { clientX: number }) =>
    e.clientX - (box.current ? box.current.left : 0) - INSET;

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>, i: number) => {
    if (drag.current || e.button !== 0) return;
    box.current = trackRef.current?.getBoundingClientRect() ?? null;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    const x = localX(e);
    const onThumb = draggable && x >= edgeL.get() && x <= edgeR.get();
    drag.current = {
      id: e.pointerId,
      x0: x,
      slot: i,
      onThumb,
      live: false,
      offset: 0,
      w: 0,
      hist: [[e.timeStamp, x]],
    };
    if (onThumb) {
      clearTimeout(handoff.current);
      gen.current += 1;
      edgeL.stop();
      edgeR.stop();
    } else if (!reduce) {
      e.currentTarget.dataset.pressed = '';
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.id || !d.onThumb) return;
    const x = localX(e);
    d.hist.push([e.timeStamp, x]);
    if (d.hist.length > 8) d.hist.shift();
    if (!d.live) {
      if (Math.abs(x - d.x0) < DEADZONE) return;
      d.live = true;
      d.offset = x - edgeL.get();
      d.w = edgeR.get() - edgeL.get();
      if (trackRef.current) trackRef.current.dataset.held = '';
    }
    const width = innerW.get();
    const l = x - d.offset;
    const maxL = width - d.w;
    if (reduce) {
      const c = clamp(l, 0, maxL);
      edgeL.set(c);
      edgeR.set(c + d.w);
    } else if (l < 0) {
      edgeL.set(0);
      edgeR.set(d.w - rubber(-l, d.w));
    } else if (l > maxL) {
      edgeR.set(width);
      edgeL.set(maxL + rubber(l - maxL, d.w));
    } else {
      edgeL.set(l);
      edgeR.set(l + d.w);
    }
  };

  const release = () => {
    const d = drag.current as Drag;
    drag.current = null;
    if (trackRef.current) delete trackRef.current.dataset.held;
    const el = itemRefs.current[d.slot];
    if (el) delete el.dataset.pressed;
    return d;
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    release();
    const x = localX(e);
    if (!d.live) {
      if (Math.abs(x - d.x0) <= SLOP) select(d.slot);
      return;
    }
    const v = velocityOf(d.hist, e.timeStamp);
    const flick = Math.abs(v) > FLICK;
    let to = nearestSlot(slots.current, (edgeL.get() + edgeR.get()) / 2 + project(v, glide));
    if (flick && to === committed.current) to = clamp(to + Math.sign(v), 0, items.length - 1);
    commit(to);
    if (reduce) jumpTo(to);
    else land(to, v, flick, flick);
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    release();
    if (!d.live) return;
    if (reduce) jumpTo(committed.current);
    else land(committed.current, null, false, false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    const last = items.length - 1;
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    let next: number | null = null;
    // Arrows wrap, as in a native radio group; Home and End jump to the ends.
    if (step) next = (index + step + items.length) % items.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = last;
    if (next === null) return;
    e.preventDefault();
    if (next === index) return;
    commit(next);
    jumpTo(next);
    itemRefs.current[next]?.focus();
  };

  const cell =
    'flex h-full min-w-0 items-center justify-center truncate rounded-[calc(var(--radius-field)-3px)] px-3 text-small whitespace-nowrap';

  return (
    <div
      ref={trackRef}
      role="radiogroup"
      aria-label={label}
      data-draggable={draggable ? '' : undefined}
      className={cx(
        'group relative grid h-11 auto-cols-[minmax(0,1fr)] grid-flow-col rounded-field p-[3px] select-none touch-pan-y [-webkit-tap-highlight-color:transparent] data-held:cursor-grabbing',
        s.track,
        className,
      )}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onLostPointerCapture={handlePointerCancel}
    >
      {items.map((item, i) => (
        <button
          key={item.value}
          ref={(el) => {
            itemRefs.current[i] = el;
          }}
          type="button"
          role="radio"
          aria-checked={i === index}
          tabIndex={i === index ? 0 : -1}
          className={cx(
            cell,
            s.off,
            'cursor-pointer transition-transform duration-120 ease-enter data-pressed:scale-[.96] aria-checked:cursor-default group-data-draggable:aria-checked:cursor-grab group-data-held:cursor-grabbing',
            // Before the first measure (server render, no JS), the selected cell draws its own pill.
            !measured && i === index && s.pill,
          )}
          onPointerDown={(e) => handlePointerDown(e, i)}
          // A click with no pointer behind it: the keyboard (Space) or a screen reader.
          onClick={(e) => e.detail === 0 && select(i)}
          onKeyDown={handleKeyDown}
        >
          {item.label}
        </button>
      ))}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-[3px]"
        style={{ filter: s.shadow, visibility: measured ? undefined : 'hidden' }}
      >
        <motion.div
          className={cx('grid size-full auto-cols-[minmax(0,1fr)] grid-flow-col', s.pill)}
          style={{ clipPath }}
        >
          {items.map((item) => (
            <span key={item.value} className={cell}>
              {item.label}
            </span>
          ))}
        </motion.div>
      </div>
    </div>
  );
}

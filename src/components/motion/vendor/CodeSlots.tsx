'use client';

/*
 * Code Slots, from React Bits (https://reactbits.dev), registry item CodeSlots-TS-TW.
 * Copyright (c) 2026 David Haz. MIT + Commons Clause License Condition v1.0; the full notice is in
 * ./LICENSE.md and must stay with this file.
 *
 * Used for class-code entry: an aria-hidden drawing over the one real, controlled input, which keeps
 * autofill, IME and screen readers working.
 */

import { animate, motionValue, useMotionValue, useTransform, type MotionValue } from 'motion/react';
import * as motion from 'motion/react-m';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { spring } from '@/lib/motion';
import { cx } from '@/components/ui/cx';

export type CodeSlotsStatus = 'idle' | 'success' | 'error';

export interface CodeSlotsProps {
  value: string;
  length?: number;
  /** A gap after this many cells (class codes read "K7Q 4MX"). */
  groupAt?: number;
  focused: boolean;
  status?: CodeSlotsStatus;
  /** Shown faintly in empty cells (the front page's example code). */
  ghost?: string;
  /** Front page: smaller cells on phones. */
  size?: 'join' | 'cta';
  className?: string;
}

/** The found-code sweep: each cell turns blue this long after the one before it. */
export const SWEEP_MS = 30;
const CASCADE_MS = 20;
const RISE = 8;

export function CodeSlots({
  value,
  length = 6,
  groupAt = 3,
  focused,
  status = 'idle',
  ghost = '',
  size = 'join',
  className,
}: CodeSlotsProps) {
  const reduce = useReducedMotion();
  const rowRef = useRef<HTMLSpanElement>(null);
  const cellRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const prev = useRef(value);
  const mvs = useMemo(
    () => Array.from({ length }, (_, i) => motionValue(value[i] ? 1 : 0)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [length],
  );
  const active = Math.min(value.length, length - 1);
  const caretX = useMotionValue(0);
  const [measured, setMeasured] = useState(false);

  // New characters land (a paste cascades); removed ones sink back.
  useEffect(() => {
    const before = prev.current;
    prev.current = value;
    let k = 0;
    for (let i = 0; i < length; i++) {
      const had = !!before[i];
      const has = !!value[i];
      if (had === has && before[i] === value[i]) continue;
      const mv = mvs[i]!;
      if (reduce) {
        mv.jump(has ? 1 : 0);
        continue;
      }
      if (has) {
        mv.jump(0);
        animate(mv, 1, { ...spring.snappy, delay: (k++ * CASCADE_MS) / 1000 });
      } else animate(mv, 0, spring.snappy);
    }
  }, [value, length, mvs, reduce]);

  // The caret glides to the next empty cell.
  useLayoutEffect(() => {
    const place = () => {
      const cell = cellRefs.current[active];
      if (!cell) return;
      const x = cell.offsetLeft + cell.offsetWidth / 2;
      if (reduce || !measured) caretX.jump(x);
      else animate(caretX, x, spring.snappy);
      setMeasured(true);
    };
    place();
    const ro = new ResizeObserver(place);
    if (rowRef.current) ro.observe(rowRef.current);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, reduce]);

  const caretOn = focused && status === 'idle';
  return (
    <span
      ref={rowRef}
      aria-hidden
      data-status={status}
      className={cx(
        'relative flex items-center gap-1.5',
        size === 'cta' && 'sm:gap-2',
        status === 'error' && 'animate-shake',
        className,
      )}
    >
      {Array.from({ length }, (_, i) => (
        <Slot
          key={i}
          ref={(el) => {
            cellRefs.current[i] = el;
          }}
          mv={mvs[i]!}
          char={value[i] ?? ''}
          ghost={value ? '' : (ghost[i] ?? '')}
          caret={caretOn && i === active}
          index={i}
          status={status}
          size={size}
          gap={i === groupAt - 1}
        />
      ))}
      <motion.span
        className={cx(
          'pointer-events-none absolute top-1/2 left-0 z-2 h-7 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-band-focus transition-opacity duration-150',
          caretOn && measured && !value[active] ? 'opacity-100' : 'opacity-0',
        )}
        style={{ x: caretX }}
      />
    </span>
  );
}

function Slot({
  ref,
  mv,
  char,
  ghost,
  caret,
  index,
  status,
  size,
  gap,
}: {
  ref: (el: HTMLSpanElement | null) => void;
  mv: MotionValue<number>;
  char: string;
  ghost: string;
  caret: boolean;
  index: number;
  status: CodeSlotsStatus;
  size: 'join' | 'cta';
  gap: boolean;
}) {
  // Keep the last character while it sinks away.
  const [shown, setShown] = useState(char);
  if (char && char !== shown) setShown(char);
  const fill = useTransform(mv, (t) => `scale(${Math.max(t, 0)})`);
  const lift = useTransform(mv, (t) => `translateY(${(1 - t) * RISE}px)`);
  const ink = useTransform(mv, (t) => Math.min(1, Math.max(0, t)));
  return (
    <span
      ref={ref}
      style={status === 'success' ? { transitionDelay: `${index * SWEEP_MS}ms` } : undefined}
      className={cx(
        'relative flex items-center justify-center border-[1.5px] bg-band-control font-semibold transition-[border-color,box-shadow] duration-200 ease-enter',
        size === 'join'
          ? 'h-15 min-w-0 flex-1 rounded-row text-h2'
          : 'size-11 rounded-field text-h3 sm:size-15 sm:text-h2',
        gap && (size === 'join' ? 'mr-2.5' : 'mr-2'),
        status === 'error'
          ? 'border-band-danger'
          : caret
            ? 'border-band-focus'
            : status === 'success'
              ? 'border-band-focus/70 shadow-glow-cell-soft'
              : 'border-band-control-border',
      )}
    >
      <motion.span
        className="absolute inset-0 origin-center rounded-[inherit] bg-band-control-strong"
        style={{ transform: fill }}
      />
      {caret && (
        <span className="caret-glow pointer-events-none absolute inset-0 rounded-[inherit] shadow-glow-cell" />
      )}
      {shown ? (
        <motion.span className="relative" style={{ transform: lift, opacity: ink }}>
          {shown}
        </motion.span>
      ) : (
        ghost && <span className="relative opacity-35">{ghost}</span>
      )}
    </span>
  );
}

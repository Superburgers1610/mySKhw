'use client';

/*
 * Spring Check, from React Bits (https://reactbits.dev), registry item SpringCheck-TS-TW.
 * Copyright (c) 2026 David Haz. MIT + Commons Clause License Condition v1.0; the full notice is in
 * ./LICENSE.md and must stay with this file.
 *
 * The task checkbox: a real <input type="checkbox">; the fill springs in and the tick draws.
 */

import { animate, useMotionValue, useMotionValueEvent } from 'motion/react';
import { useEffect, useLayoutEffect, useRef, type InputHTMLAttributes } from 'react';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { dur } from '@/lib/motion';
import { cx } from '@/components/ui/cx';

/** The icon set's CheckIcon path, drawn with pathLength 1. */
const TICK_PATH = 'm5 12.5 4.5 4.5L19 7.5';
const SWELL = 0.35;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const zetaOf = (bounce: number) =>
  bounce <= 0 ? 1 : -Math.log(bounce) / Math.sqrt(Math.PI ** 2 + Math.log(bounce) ** 2);
const readings = (t: number) => ({
  fill: `scale(${Math.max(t, 0)})`,
  box: `scale(${1 + SWELL * Math.max(0, t - 1)})`,
  tick: 1 - clamp01(t),
});

export interface SpringCheckProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'type' | 'size'
> {
  checked: boolean;
  /** Spring bounce, 0–1. */
  bounce?: number;
}

/** A 22px checkbox whose fill and tick ride one spring. Put it inside a 44px hit area. */
export function SpringCheck({ checked, bounce = 0.2, className, ...input }: SpringCheckProps) {
  const reduce = useReducedMotion();
  const t = useMotionValue(checked ? 1 : 0);
  const boxRef = useRef<HTMLSpanElement>(null);
  const fillRef = useRef<HTMLSpanElement>(null);
  const tickRef = useRef<SVGPathElement>(null);

  const write = (value: number) => {
    const r = readings(value);
    if (fillRef.current) fillRef.current.style.transform = r.fill;
    if (boxRef.current) boxRef.current.style.transform = r.box;
    if (tickRef.current) tickRef.current.style.strokeDashoffset = String(r.tick);
  };
  useMotionValueEvent(t, 'change', write);
  useLayoutEffect(() => write(t.get()));

  useEffect(() => {
    const target = checked ? 1 : 0;
    if (reduce) {
      t.jump(target);
      return;
    }
    if (t.get() === target && t.getVelocity() === 0) return;
    const controls = animate(t, target, {
      type: 'spring',
      visualDuration: dur.base,
      bounce: 1 - zetaOf(bounce),
    });
    return () => controls.stop();
  }, [checked, reduce, bounce, t]);

  const r = readings(t.get());
  return (
    <span
      ref={boxRef}
      style={{ transform: r.box }}
      className={cx('relative flex size-[22px] shrink-0 items-center justify-center', className)}
    >
      <input
        type="checkbox"
        checked={checked}
        className="absolute inset-0 m-0 size-full cursor-pointer appearance-none rounded-check border-2 border-control-border bg-surface checked:border-transparent disabled:cursor-not-allowed"
        {...input}
      />
      <span
        ref={fillRef}
        aria-hidden
        style={{ transform: r.fill }}
        className="pointer-events-none absolute inset-0 rounded-check bg-accent-fill shadow-glow-check"
      />
      <svg
        aria-hidden
        viewBox="0 0 24 24"
        className="pointer-events-none relative size-3.5 fill-none stroke-accent-fg"
        strokeWidth={3.4}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path
          ref={tickRef}
          d={TICK_PATH}
          pathLength={1}
          strokeDasharray={1}
          style={{ strokeDashoffset: r.tick }}
        />
      </svg>
    </span>
  );
}

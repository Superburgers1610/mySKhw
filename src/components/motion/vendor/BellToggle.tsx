'use client';

/*
 * Bell Toggle, from React Bits (https://reactbits.dev), registry item BellToggle-TS-TW.
 * Copyright (c) 2026 David Haz. MIT + Commons Clause License Condition v1.0; the full notice is in
 * ./LICENSE.md and must stay with this file.
 *
 * Used for the notification toggle: a settings switch, or a button on the dark toast card.
 */

import { useLayoutEffect, useRef } from 'react';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { cx } from '@/components/ui/cx';

export interface BellToggleProps {
  pressed: boolean;
  onChange: (pressed: boolean) => void;
  offLabel: string;
  onLabel: string;
  /** Accessible name when it isn't the visible label (e.g. "Allow notifications"). */
  label?: string;
  /** switch: role="switch" + aria-checked (a settings row); button: aria-pressed. */
  role?: 'switch' | 'button';
  variant?: 'surface' | 'toast';
  disabled?: boolean;
  className?: string;
}

const SEG_EASE = 'cubic-bezier(0.77, 0, 0.175, 1)';
const WARP = 0.6;
const RING = { amplitude: 17, passes: 5, decay: 1, duration: 820 };
/** The icon set's BellIcon, split so the clapper can swing on its own. */
const BELL_BODY = 'M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15L6 16z';
const BELL_CLAPPER = 'M10 20.5a2 2 0 0 0 4 0';

const passOffset = (k: number, passes: number) =>
  1 - Math.pow(1 - (k + 2 / 3) / (passes + 1), WARP);
const ringKeyframes = (
  from: number,
  amplitude: number,
  passes: number,
  decay: number,
): Keyframe[] => {
  const frames: Keyframe[] = [{ transform: `rotate(${from}deg)`, offset: 0, easing: SEG_EASE }];
  for (let k = 0; k < passes; k++) {
    const angle = amplitude * Math.pow(1 - k / passes, decay) * (k % 2 ? 1 : -1);
    frames.push({
      transform: `rotate(${angle.toFixed(2)}deg)`,
      offset: passOffset(k, passes),
      easing: SEG_EASE,
    });
  }
  frames.push({ transform: 'rotate(0deg)', offset: 1 });
  return frames;
};
const liveAngle = (el: Element) => {
  const tf = getComputedStyle(el).transform;
  if (!tf || tf === 'none') return 0;
  const m = new DOMMatrix(tf);
  return (Math.atan2(m.b, m.a) * 180) / Math.PI;
};

const STYLES = {
  surface: {
    off: 'border border-control-border bg-surface text-ink',
    on: 'border border-transparent bg-accent-fill text-accent-fg shadow-glow-chip',
  },
  toast: {
    off: 'bg-band-control text-toast-fg',
    on: 'bg-accent-fill text-accent-fg shadow-glow-chip',
  },
} as const;

export function BellToggle({
  pressed: on,
  onChange,
  offLabel,
  onLabel,
  label,
  role = 'button',
  variant = 'surface',
  disabled,
  className,
}: BellToggleProps) {
  const reduce = useReducedMotion();
  const rootRef = useRef<HTMLSpanElement>(null);
  const glyphRef = useRef<HTMLSpanElement>(null);
  const clapperRef = useRef<HTMLSpanElement>(null);
  const waveLeft = useRef<SVGSVGElement>(null);
  const waveRight = useRef<SVGSVGElement>(null);
  const lastInput = useRef<'pointer' | 'keyboard'>('pointer');
  const pending = useRef<'pointer' | 'keyboard' | null>(null);

  const swing = () => {
    const el = glyphRef.current;
    if (!el?.animate) return;
    const { amplitude, passes, decay, duration } = RING;
    el.getAnimations().forEach((a) => a.cancel());
    el.animate(ringKeyframes(liveAngle(el), amplitude, passes, decay), {
      duration,
      easing: 'linear',
    });
    const c = clapperRef.current;
    if (c) {
      c.getAnimations().forEach((a) => a.cancel());
      c.animate(ringKeyframes(liveAngle(c), amplitude * 1.6, passes, decay), {
        duration,
        delay: 70,
        easing: 'linear',
      });
    }
    for (let k = 0; k < passes; k++) {
      const side = k % 2 ? waveRight.current : waveLeft.current;
      if (!side) continue;
      const strength = Math.pow(1 - k / passes, decay);
      side.animate(
        [
          { opacity: 0, transform: 'scale(0.55)' },
          { opacity: 0.9 * strength, offset: 0.3 },
          { opacity: 0, transform: 'scale(1.25)' },
        ],
        { duration: 380, delay: passOffset(k, passes) * duration, easing: 'ease-out' },
      );
    }
  };

  useLayoutEffect(() => {
    const pointer = pending.current === 'pointer' && !reduce;
    pending.current = null;
    if (on && pointer) swing();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on]);

  const toggle = () => {
    pending.current = lastInput.current;
    onChange(!on);
  };
  const press = (e: React.PointerEvent<HTMLButtonElement>) => {
    lastInput.current = 'pointer';
    if (e.button === 0 && !disabled && rootRef.current && !reduce)
      rootRef.current.dataset.pressed = '';
  };
  const release = () => {
    if (rootRef.current) delete rootRef.current.dataset.pressed;
  };
  const key = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'Enter' || e.key === ' ') lastInput.current = 'keyboard';
  };
  const s = STYLES[variant];
  const state = role === 'switch' ? { 'aria-checked': on } : { 'aria-pressed': on };

  return (
    <span
      ref={rootRef}
      data-on={on ? 'true' : 'false'}
      className={cx(
        'group relative inline-grid shrink-0 grid-cols-[max-content] transition-transform duration-120 ease-enter select-none data-pressed:scale-[.97]',
        className,
      )}
    >
      <button
        type="button"
        role={role === 'switch' ? 'switch' : undefined}
        {...state}
        aria-label={label}
        disabled={disabled}
        onPointerDown={press}
        onPointerUp={release}
        onPointerCancel={release}
        onPointerLeave={release}
        onKeyDown={key}
        onClick={toggle}
        className={cx(
          'inline-flex h-11 cursor-pointer items-center gap-2 rounded-chip px-4 text-body leading-none font-semibold whitespace-nowrap [grid-area:1/1] transition-[background-color,color,box-shadow] duration-200 disabled:cursor-not-allowed disabled:opacity-50',
          on ? s.on : s.off,
        )}
      >
        <span aria-hidden className="relative inline-grid size-[18px] flex-none">
          <span
            ref={glyphRef}
            className="inline-grid place-items-center [grid-area:1/1] [transform-origin:50%_16%]"
          >
            <svg
              viewBox="0 0 24 24"
              className="size-[18px] fill-none stroke-current"
              strokeWidth={1.8}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d={BELL_BODY} />
            </svg>
          </span>
          <span
            ref={clapperRef}
            className="pointer-events-none absolute inset-0 [transform-origin:50%_16%]"
          >
            <svg
              viewBox="0 0 24 24"
              className="size-[18px] fill-none stroke-current"
              strokeWidth={1.8}
              strokeLinecap="round"
            >
              <path d={BELL_CLAPPER} />
            </svg>
          </span>
          <svg
            ref={waveLeft}
            className="pointer-events-none absolute -top-[3px] right-[calc(100%-2px)] size-3 origin-bottom-right fill-none stroke-current opacity-0 [stroke-linecap:round] [stroke-width:1.6]"
            viewBox="0 0 14 14"
          >
            <path d="M14 8a6 6 0 0 0-6 6" />
            <path d="M14 4A10 10 0 0 0 4 14" />
          </svg>
          <svg
            ref={waveRight}
            className="pointer-events-none absolute -top-[3px] left-[calc(100%-2px)] size-3 origin-bottom-left fill-none stroke-current opacity-0 [stroke-linecap:round] [stroke-width:1.6]"
            viewBox="0 0 14 14"
          >
            <path d="M0 8a6 6 0 0 1 6 6" />
            <path d="M0 4a10 10 0 0 1 10 10" />
          </svg>
        </span>
        <span className="inline-grid grid-cols-[max-content]">
          <span
            aria-hidden={on}
            className="justify-self-center opacity-0 transition-opacity duration-200 [grid-area:1/1] group-data-[on=false]:opacity-100"
          >
            {offLabel}
          </span>
          <span
            aria-hidden={!on}
            className="justify-self-center opacity-0 transition-opacity duration-200 [grid-area:1/1] group-data-[on=true]:opacity-100"
          >
            {onLabel}
          </span>
        </span>
      </button>
    </span>
  );
}

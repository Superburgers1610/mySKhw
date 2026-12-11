'use client';

/*
 * Peek Rating, from React Bits (https://reactbits.dev), registry item PeekRating-TS-TW.
 * Copyright (c) 2026 David Haz. MIT + Commons Clause License Condition v1.0; the full notice is in
 * ./LICENSE.md and must stay with this file.
 *
 * Used for the 1–5 workload picker in the item form.
 */

import { useEffect, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { dur, easeCss } from '@/lib/motion';
import { cx } from '@/components/ui/cx';

export interface PeekRatingProps {
  value: number;
  onChange: (value: number) => void;
  count?: number;
  /** The glyph for option i (0-based); colored through currentColor. */
  glyph: (i: number) => ReactNode;
  /** The tip text while previewing option i ("Solid"). */
  labels: string[];
  /** Each radio's accessible name ("3, Solid"). */
  optionLabel: (i: number) => string;
  /** id of the visible group label. */
  labelledBy: string;
  className?: string;
}

interface GestureState {
  hover: number | null;
  pressing: boolean;
  pointerId: number | null;
  settled: boolean;
  rect: DOMRect | null;
}

const LIFT = 6;
const MAGNIFY = 1.15;
const POP = 1.3;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function PeekRating({
  value,
  onChange,
  count = 5,
  glyph,
  labels,
  optionLabel,
  labelledBy,
  className,
}: PeekRatingProps) {
  const reduce = useReducedMotion();
  const rootRef = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const tipEl = useRef<HTMLSpanElement>(null);
  const starEls = useRef<(HTMLButtonElement | null)[]>([]);
  const liftEls = useRef<(HTMLSpanElement | null)[]>([]);
  const glyphEls = useRef<(HTMLSpanElement | null)[]>([]);
  const st = useRef<GestureState>({
    hover: null,
    pressing: false,
    pointerId: null,
    settled: false,
    rect: null,
  });

  const paint = () => {
    const { hover, settled } = st.current;
    const previewing = hover !== null && !settled;
    const shown = previewing ? hover + 1 : value;
    for (let i = 0; i < count; i++) {
      const liftEl = liftEls.current[i];
      const glyphEl = glyphEls.current[i];
      if (!liftEl || !glyphEl) continue;
      const lifted = previewing && !reduce && i <= hover;
      liftEl.style.transform = lifted
        ? `translateY(${-LIFT}px) scale(${i === hover ? MAGNIFY : 1})`
        : 'translateY(0px) scale(1)';
      glyphEl.dataset.lit = String(i < shown);
    }
    const tip = tipEl.current;
    if (!tip) return;
    if (previewing) {
      const row = rowRef.current;
      const slot = row ? row.clientWidth / count : 44;
      const wasHidden = tip.dataset.show !== 'true';
      if (wasHidden) tip.style.transition = 'none';
      tip.textContent = labels[hover] ?? String(hover + 1);
      tip.style.transform = `translate(calc(${slot * (hover + 0.5)}px - 50%), 0)`;
      if (wasHidden) {
        void tip.offsetWidth;
        tip.style.transition = '';
      }
      tip.dataset.show = 'true';
    } else {
      tip.dataset.show = 'false';
    }
  };
  useLayoutEffect(paint);

  const setHover = (index: number | null) => {
    if (index === st.current.hover) return;
    st.current.hover = index;
    if (index !== null) st.current.settled = false;
    paint();
  };
  const setHoverRef = useRef(setHover);
  useLayoutEffect(() => {
    setHoverRef.current = setHover;
  });

  const measure = () => {
    if (rowRef.current) st.current.rect = rowRef.current.getBoundingClientRect();
  };

  const indexAt = (x: number, y: number): number | null => {
    const { rect, pressing } = st.current;
    if (!rect || !rect.width) return null;
    if (pressing && (y < rect.top - 44 || y > rect.bottom + 44)) return null;
    return clamp(Math.floor(((x - rect.left) / rect.width) * count), 0, count - 1);
  };

  const commit = (next: number, pop = true) => {
    onChange(next);
    st.current.settled = true;
    paint();
    const g = glyphEls.current[next - 1];
    if (pop && g?.animate && !reduce) {
      g.getAnimations().forEach((a) => a.cancel());
      g.animate(
        [
          { transform: 'scale(1)', easing: easeCss.out },
          { transform: `scale(${POP})`, offset: 0.35, easing: easeCss.out },
          { transform: 'scale(1)' },
        ],
        { duration: 300 },
      );
    }
  };

  const handlePointerEnter = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return;
    rootRef.current?.removeAttribute('data-instant');
    measure();
  };
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || st.current.pointerId !== null) return;
    rootRef.current?.removeAttribute('data-instant');
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    st.current.pointerId = e.pointerId;
    st.current.pressing = true;
    measure();
    setHover(indexAt(e.clientX, e.clientY));
  };
  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const { pressing, pointerId } = st.current;
    if (e.pointerType !== 'mouse' && !pressing) return;
    if (pressing && e.pointerId !== pointerId) return;
    if (!pressing && !st.current.rect) measure();
    setHover(indexAt(e.clientX, e.clientY));
  };
  const endPress = (e: React.PointerEvent<HTMLDivElement>) => {
    const { pressing, pointerId, hover } = st.current;
    if (!pressing || e.pointerId !== pointerId) return;
    st.current.pressing = false;
    st.current.pointerId = null;
    if (e.type === 'pointerup' && hover !== null) commit(hover + 1);
    if (e.pointerType !== 'mouse') setHover(null);
  };
  const handlePointerLeave = () => {
    if (!st.current.pressing) setHover(null);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    let next: number;
    switch (e.key) {
      case 'ArrowRight':
      case 'ArrowUp':
        next = clamp(value + 1, 1, count);
        break;
      case 'ArrowLeft':
      case 'ArrowDown':
        next = clamp(value - 1, 1, count);
        break;
      case 'Home':
        next = 1;
        break;
      case 'End':
        next = count;
        break;
      case ' ':
      case 'Enter': {
        const index = starEls.current.indexOf(e.target as HTMLButtonElement);
        if (index === -1) return;
        next = index + 1;
        break;
      }
      default:
        return;
    }
    e.preventDefault();
    rootRef.current?.setAttribute('data-instant', 'true');
    st.current.hover = null;
    commit(next, false);
    starEls.current[next - 1]?.focus();
  };

  useEffect(() => {
    const reset = () => {
      st.current.pressing = false;
      st.current.pointerId = null;
      setHoverRef.current(null);
    };
    const onVisibility = () => document.hidden && reset();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', reset);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', reset);
    };
  }, []);

  const rise = `transform ${dur.slow * 1000}ms ${easeCss.out}`;
  return (
    <div
      ref={rootRef}
      role="radiogroup"
      aria-labelledby={labelledBy}
      className={cx('group flex', className)}
      style={{ '--pr-rise': rise } as CSSProperties}
      onKeyDown={handleKeyDown}
    >
      <div
        ref={rowRef}
        className="relative grid w-full touch-pan-y grid-cols-5 pt-9 select-none [-webkit-tap-highlight-color:transparent]"
        onPointerEnter={handlePointerEnter}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endPress}
        onPointerCancel={endPress}
        onLostPointerCapture={endPress}
        onPointerLeave={handlePointerLeave}
      >
        <span
          ref={tipEl}
          aria-hidden
          className="pointer-events-none absolute top-0 left-0 inline-flex h-7 items-center rounded-full bg-toast-bg px-3 text-small font-semibold whitespace-nowrap text-toast-fg opacity-0 shadow-card-sm [transition:var(--pr-rise),opacity_180ms_ease] group-data-[instant=true]:[transition-duration:0ms] data-[show=true]:opacity-100"
        />
        {Array.from({ length: count }, (_, i) => {
          const checked = value === i + 1;
          return (
            <button
              key={i}
              ref={(el) => {
                starEls.current[i] = el;
              }}
              type="button"
              role="radio"
              aria-checked={checked}
              aria-label={optionLabel(i)}
              tabIndex={checked ? 0 : -1}
              // Keyboard and screen-reader activation (a click with no pointer behind it).
              onClick={(e) => e.detail === 0 && commit(i + 1, false)}
              className="flex min-h-14 cursor-pointer flex-col items-center justify-end gap-1 rounded-chip pb-1"
            >
              <span
                ref={(el) => {
                  liftEls.current[i] = el;
                }}
                className="block self-stretch px-px origin-bottom [transition:var(--pr-rise)] group-data-[instant=true]:[transition-duration:0ms] motion-reduce:transition-none"
              >
                <span
                  ref={(el) => {
                    glyphEls.current[i] = el;
                  }}
                  className="block text-control-border transition-colors duration-150 group-data-[instant=true]:[transition-duration:0ms] data-[lit=true]:text-accent"
                >
                  {glyph(i)}
                </span>
              </span>
              <span
                aria-hidden
                className={cx(
                  'text-small tabular-nums',
                  checked ? 'font-semibold text-ink' : 'text-text-2',
                )}
              >
                {i + 1}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

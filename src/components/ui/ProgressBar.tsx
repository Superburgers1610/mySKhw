'use client';

import * as motion from 'motion/react-m';
import { useEffect, useRef } from 'react';
import { shine } from '@/lib/effects';
import { spring } from '@/lib/motion';
import { cx } from './cx';

interface ProgressBarProps {
  /** 0–1. */
  value: number;
  /** Accessible name, e.g. "12 of 28 done". */
  label: string;
  size?: 'sm' | 'md';
  className?: string;
}

/**
 * Progress bar: 8–10px, surface-2 track, neutral fill. Progress is data, so never the accent or an
 * alarm color (overdue is said in text). The fill moves with scaleX on spring.soft and starts at its
 * value without animating. Reaching 100% while on screen sweeps one shine across it.
 */
export function ProgressBar({ value, label, size = 'md', className }: ProgressBarProps) {
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100);
  const track = useRef<HTMLDivElement>(null);
  const prev = useRef(pct);
  useEffect(() => {
    if (pct === 100 && prev.current < 100 && track.current) shine(track.current, 300); // after the fill lands
    prev.current = pct;
  }, [pct]);
  return (
    <div
      ref={track}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      className={cx(
        'relative w-full overflow-hidden rounded-full bg-surface-2',
        size === 'sm' ? 'h-2' : 'h-2.5',
        className,
      )}
    >
      <motion.div
        className="h-full w-full origin-left rounded-full bg-text-2"
        initial={false}
        animate={{ scaleX: pct / 100 }}
        transition={spring.soft}
      />
    </div>
  );
}

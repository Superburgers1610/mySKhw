'use client';

import { useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { SpringCheck } from '@/components/motion/vendor/SpringCheck';
import { cx } from './cx';

interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'size'> {
  checked: boolean;
  /** Accessible name when there is no visible text (e.g. the row title). */
  label?: string;
  /** Visible label text, rendered to the right inside the same 44px-tall <label>. */
  children?: ReactNode;
}

/**
 * A 22px box, radius 7, a 2px border at 3:1 contrast, inside a 44px hit area. Checked: accent fill,
 * glow and white tick. Ticking springs the fill in (with a small swell) and draws the tick, then the
 * glow blooms out once. Reduced motion: fill and tick appear at once; the glow is static.
 */
export function Checkbox({
  checked,
  label,
  children,
  onChange,
  className,
  disabled,
  ...rest
}: CheckboxProps) {
  const [bloom, setBloom] = useState(0);
  const box = (
    <span className="relative flex size-11 shrink-0 items-center justify-center">
      <SpringCheck
        checked={checked}
        disabled={disabled}
        aria-label={label}
        onChange={(e) => {
          if (e.target.checked) setBloom((n) => n + 1);
          onChange?.(e);
        }}
        {...rest}
      />
      {bloom > 0 && (
        <span
          key={bloom}
          aria-hidden
          className="checkoff-pulse pointer-events-none absolute size-[22px] rounded-check border-2 border-neon opacity-0"
        />
      )}
    </span>
  );
  return (
    <label
      className={cx(
        'flex min-h-11 cursor-pointer items-center has-disabled:cursor-not-allowed has-disabled:opacity-50',
        children ? 'gap-1 pr-2 text-body' : 'size-11 shrink-0 justify-center',
        className,
      )}
    >
      {box}
      {children}
    </label>
  );
}

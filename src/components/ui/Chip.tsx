'use client';

import * as motion from 'motion/react-m';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { spring } from '@/lib/motion';
import { cx } from './cx';

interface ChipProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  pressed: boolean;
  children: ReactNode;
  /** `role="radio"` chips (single choice) use aria-checked instead of aria-pressed. */
  radio?: boolean;
  /**
   * A single-choice group passes one id to all its chips: the selected fill is then one shared
   * pill that slides between chips. Leave it off while several can be selected.
   */
  layoutId?: string;
}

const FILL = 'absolute -inset-px rounded-chip bg-accent-fill shadow-glow-chip';

/**
 * Filter chip: 36px visual, radius 11, inside a 44px hit area, ink text. Selected = accent fill and
 * glow. Pressing scales it to .98.
 */
export function Chip({
  pressed,
  children,
  radio = false,
  layoutId,
  className,
  type = 'button',
  ...rest
}: ChipProps) {
  return (
    <button
      type={type}
      {...(radio ? { role: 'radio', 'aria-checked': pressed } : { 'aria-pressed': pressed })}
      className={cx(
        'group flex h-11 shrink-0 cursor-pointer items-center disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...rest}
    >
      <span
        className={cx(
          'relative flex h-9 items-center rounded-chip border px-3.5 text-small whitespace-nowrap transition-[transform,border-color,color] duration-200 ease-enter group-hover:border-control-border group-active:scale-[.96]',
          pressed
            ? 'border-transparent font-semibold text-accent-fg'
            : // Chip text is always ink; subject colors live on the subject name in rows.
              'border-card-border bg-surface font-medium text-ink shadow-card-sm',
        )}
      >
        {pressed &&
          (layoutId ? (
            <motion.span layoutId={layoutId} transition={spring.snappy} className={FILL} />
          ) : (
            <span className={FILL} />
          ))}
        <span className="relative flex items-center gap-1.5">{children}</span>
      </span>
    </button>
  );
}

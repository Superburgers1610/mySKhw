import type { HTMLAttributes } from 'react';
import { cx } from './cx';

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  /** 14–16px inner padding. Off for cards that hold full-bleed rows. */
  padded?: boolean;
}

/**
 * Card: white on the cool ground, radius 16, a faint edge and a tinted shadow (dark: an inner top
 * highlight and a deep shadow).
 */
export function Card({ padded = true, className, ...rest }: CardProps) {
  return (
    <div
      className={cx(
        'rounded-card border border-card-border bg-surface shadow-card',
        padded && 'p-4',
        className,
      )}
      {...rest}
    />
  );
}

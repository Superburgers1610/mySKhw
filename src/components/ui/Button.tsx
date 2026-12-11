import type { ButtonHTMLAttributes } from 'react';
import { cx } from './cx';

export type ButtonVariant = 'primary' | 'secondary' | 'card' | 'danger' | 'ghost';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  /** md = 44px (default), lg = 52px (the sticky action in sheets). */
  size?: 'md' | 'lg';
  block?: boolean;
}

// Hover (mouse only; Tailwind gates it on `hover: hover`) changes instantly: only transform animates.
const VARIANTS: Record<ButtonVariant, string> = {
  // Primary action: the accent fill and glow (glow marks the primary action).
  primary:
    'bg-accent-fill font-semibold text-accent-fg shadow-glow-chip enabled:hover:brightness-110',
  secondary: 'bg-surface-2 font-medium text-ink enabled:hover:brightness-[.97]',
  // A white button on the ground, styled like a card.
  card: 'border border-card-border bg-surface font-semibold text-ink enabled:hover:border-field-border',
  // Destructive: danger text on its soft tint. Never pink.
  danger: 'bg-danger-soft font-semibold text-danger enabled:hover:brightness-[.97]',
  ghost: 'font-medium text-accent enabled:hover:bg-surface-2 active:bg-surface-2',
};

/** Buttons: radius 14, 44px or 52px tall, disabled at 50% opacity; pressed = scale .98. */
export function Button({
  variant = 'primary',
  size = 'md',
  block = false,
  type = 'button',
  className,
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cx(
        'relative inline-flex cursor-pointer items-center justify-center gap-2 rounded-row px-5 text-body transition-transform duration-120 ease-enter active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none disabled:active:scale-100',
        size === 'lg' ? 'h-13' : 'h-11',
        block && 'w-full',
        VARIANTS[variant],
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

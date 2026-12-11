import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cx } from './cx';

interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  /** Accessible name; icon buttons have no visible text. */
  label: string;
  icon: ReactNode;
  /** surface = 44×36 white tile (search, filters); plain = no tile; band = glass tile on the band. */
  tone?: 'surface' | 'plain' | 'band';
  /** Optional count dot (e.g. active filters). */
  badge?: number;
}

const TONES = {
  surface: 'h-9 w-11 rounded-chip border border-card-border bg-surface text-ink',
  plain: 'size-11 rounded-full text-text-2 group-active:bg-surface-2',
  band: 'h-9 w-11 rounded-chip border border-band-control-border bg-band-control text-band-ink',
} as const;

/** A 44px hit target around a smaller tile (e.g. the 44×36 search button, radius 11). */
export function IconButton({
  label,
  icon,
  tone = 'surface',
  badge,
  className,
  type = 'button',
  ...rest
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      className={cx(
        'group relative flex size-11 shrink-0 cursor-pointer items-center justify-center disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...rest}
    >
      <span className={cx('flex items-center justify-center', TONES[tone])}>{icon}</span>
      {!!badge && (
        <span
          aria-hidden
          className="absolute top-0.5 right-0 flex min-w-5 items-center justify-center rounded-full bg-accent-fill px-1 text-caption leading-5 font-semibold text-accent-fg"
        >
          {badge}
        </span>
      )}
    </button>
  );
}

import type { ReactNode } from 'react';
import { cx } from './cx';

const COUNT_TONES = {
  today: 'bg-accent-soft text-accent',
  overdue: 'bg-surface-2 text-danger',
  neutral: 'bg-surface-2 text-text-2',
} as const;

/** Group-header count badge: a pill; Today = accent, Overdue = danger, else neutral. */
export function CountBadge({
  tone = 'neutral',
  children,
  className,
}: {
  tone?: keyof typeof COUNT_TONES;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cx(
        'inline-flex h-6 min-w-6 items-center justify-center rounded-full px-2 text-caption font-semibold tabular-nums',
        COUNT_TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

/** "Big task" tag: a filled warm tag on items rated 4–5. Data, so never the accent. */
export function BigTaskTag({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cx(
        'inline-flex h-6 shrink-0 items-center rounded-full bg-big-bg px-2 text-caption font-semibold text-big-fg',
        className,
      )}
    >
      {children}
    </span>
  );
}

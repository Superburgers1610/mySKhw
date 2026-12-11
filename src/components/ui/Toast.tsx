import type { HTMLAttributes } from 'react';
import { cx } from './cx';

/** Toast card look: an ink card, radius 16, strong shadow. */
const TOAST_CARD =
  'flex w-full max-w-sm items-center gap-2 rounded-card bg-surface py-1 pr-1 pl-4 text-body text-ink dark:bg-toast-bg dark:text-toast-fg shadow-float';

/** Static toast card; <Toaster> uses TOAST_CARD on its animated element and owns positioning. */
export function ToastCard({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cx(TOAST_CARD, className)} {...rest} />;
}

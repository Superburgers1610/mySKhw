'use client';

import { useTranslations } from 'next-intl';
import { CheckIcon } from '@/components/icons';
import { SwipeToast } from '@/components/motion/vendor/SwipeToast';
import { emitUndo } from '@/store';
import { useToasts, type Toast } from '@/store/toasts';

const DURATION_MS = 5000;

/**
 * Toasts: on phones just above the nav, or above the FAB where there is one; bottom-right on
 * desktop. A polite live region. Each is a Swipe Toast: swipe it down to dismiss; the fuse along
 * its bottom burns down the 5 s and pauses on hover or focus.
 */
export function Toaster() {
  const t = useTranslations('toast');
  const toasts = useToasts((s) => s.toasts);
  return (
    <section
      aria-label={t('region')}
      aria-live="polite"
      // 384px wide at most, centred on phones and tablets. Where there's a + button they sit in its
      // row, to its left, not above it over the list. With an item docked on the right (BandPage
      // panel) they sit left of it, so they never cover its footer.
      className="pointer-events-none fixed inset-x-4 bottom-[calc(var(--nav-h)+16px)] z-(--z-toast) max-lg:[body:has([data-fab])_&]:right-22 flex flex-col items-center *:max-w-sm lg:inset-x-auto lg:right-6 lg:bottom-6 lg:w-96 lg:[body:has([data-docked-panel])_&]:right-119"
    >
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} />
      ))}
    </section>
  );
}

function ToastItem({ toast }: { toast: Toast }) {
  const t = useTranslations();
  const dismiss = useToasts((s) => s.dismiss);
  const undo = toast.undo;
  const action = undo
    ? { label: t('common.undo'), run: () => emitUndo(undo) }
    : toast.retry
      ? { label: t('toast.retry'), run: toast.retry }
      : toast.update
        ? { label: t('toast.refresh'), run: () => location.reload() }
        : null;
  const message = toast.error
    ? t(toast.load ? 'toast.loadFailed' : 'toast.failed')
    : toast.update
      ? t('toast.update')
      : toast.message;
  return (
    <SwipeToast
      // Long enough to read and reach; it comes back at the next check if missed.
      duration={toast.update ? 3 * DURATION_MS : DURATION_MS}
      onClose={() => dismiss(toast.id)}
      icon={
        toast.success && (
          <span
            aria-hidden
            className="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent-fill text-accent-fg"
          >
            <CheckIcon size={16} strokeWidth={2.2} />
          </span>
        )
      }
      title={toast.title}
      description={
        message && <span aria-hidden={toast.srMessage ? true : undefined}>{message}</span>
      }
      actionLabel={action?.label}
      onAction={action?.run}
    >
      {toast.srMessage && <span className="sr-only">{toast.srMessage}</span>}
    </SwipeToast>
  );
}

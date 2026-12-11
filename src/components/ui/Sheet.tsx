'use client';

import { animate, useDragControls, useMotionValue, type PanInfo } from 'motion/react';
import * as motion from 'motion/react-m';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, type PointerEvent, type ReactNode } from 'react';
import { CloseIcon } from '@/components/icons';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { dur, ease, exit, spring } from '@/lib/motion';

interface SheetProps {
  open: boolean;
  onClose: () => void;
  /** Heading text (and the dialog's accessible name). */
  title: string;
  /** Replaces the default title row; it must render an element with `titleId` as its id. */
  header?: (titleId: string) => ReactNode;
  /** md = 480px dialog from 768px; lg = 576px (the item form); dev = the Dev Tool: full height on
   * phones, a 360px panel at the top right from 1024px. */
  size?: 'md' | 'lg' | 'dev';
  children: ReactNode;
  /** Sticky bottom bar with the primary action, kept above the safe-area inset. */
  footer?: ReactNode;
}

/**
 * Bottom sheet on phones, centered dialog from 768 px: scrim, 24px top corners, a 28px grab handle
 * that is also a close button, a scrolling body and a sticky bottom bar. Native <dialog> gives the
 * focus trap, Esc, the top layer and focus return for free.
 *
 * Motion: on phones the sheet springs up (spring.soft) over a fading scrim; a drag on the handle or
 * title row follows the finger and closes it past 40% of its height or above 500 px/s. Dialogs
 * (≥ 768) scale .96 → 1 with a fade. Closing is faster (dur.base, ease.in). Reduced motion: a
 * 120 ms fade only.
 */
export function Sheet({ open, onClose, title, header, size = 'md', children, footer }: SheetProps) {
  const t = useTranslations('common');
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const phone = useMediaQuery('(max-width: 767px)');
  const reduced = useReducedMotion();
  const drag = useDragControls();
  const y = useMotionValue(0);
  const opacity = useMotionValue(1);
  const scale = useMotionValue(1);

  const openRef = useRef(open);
  useEffect(() => {
    openRef.current = open;
    const dialog = ref.current;
    if (!dialog) return;
    const bottom = !window.matchMedia('(min-width: 768px)').matches;
    const still = reduced || !bottom;
    if (open && !dialog.open) {
      delete dialog.dataset.closing;
      opener.current = document.activeElement as HTMLElement | null;
      dialog.showModal();
      // showModal focuses the first control, which drew a focus ring on the close button when a sheet
      // opened without a tap (e.g. from a notification link). The sheet takes focus itself so Tab
      // reaches the controls; a field marked data-autofocus (the form title) wins.
      (dialog.querySelector<HTMLElement>('[data-autofocus]') ?? dialog).focus();
      if (reduced) {
        y.set(0);
        scale.set(1);
        void animate(opacity, [0, 1], { duration: dur.fast });
      } else if (bottom) {
        opacity.set(1);
        void animate(y, [dialog.offsetHeight, 0], spring.soft);
      } else {
        y.set(0);
        void animate(opacity, [0, 1], { duration: 0.16, ease: ease.out });
        void animate(scale, [0.96, 1], { duration: 0.16, ease: ease.out });
      }
    }
    if (!open && dialog.open) {
      dialog.dataset.closing = '';
      const leave = still
        ? animate(opacity, 0, { duration: reduced ? exit(dur.fast) : 0.11, ease: ease.in })
        : animate(y, dialog.offsetHeight, { duration: dur.base, ease: ease.in });
      void leave.then(() => {
        // Reopened while it was leaving: keep it.
        if (openRef.current) return;
        dialog.close();
        delete dialog.dataset.closing;
        y.set(0);
        opacity.set(1);
      });
    }
  }, [open, reduced, y, opacity, scale]);

  // Phones: the handle and the title row start a drag (a tap still clicks: 3px threshold).
  const startDrag = (e: PointerEvent) => {
    if (phone && !reduced) drag.start(e);
  };
  const endDrag = (_: unknown, info: PanInfo) => {
    const height = ref.current?.offsetHeight ?? 0;
    if (info.velocity.y > 500 || info.offset.y > height * 0.4) onClose();
    else void animate(y, 0, spring.soft);
  };
  // <dialog> returns focus only when closed; a sheet unmounted while open (the URL-driven item
  // sheet) does it here.
  const opener = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const dialog = ref.current; // React clears the ref before this cleanup runs
    return () => {
      if (dialog?.open && opener.current?.isConnected) opener.current.focus();
    };
  }, []);

  return (
    <motion.dialog
      ref={ref}
      style={{ y, opacity, scale }}
      drag={phone && !reduced ? 'y' : false}
      dragControls={drag}
      dragListener={false}
      dragConstraints={{ top: 0, bottom: 0 }}
      dragElastic={{ top: 0, bottom: 1 }}
      dragMomentum={false}
      onDragEnd={endDrag}
      className={size === 'md' ? 'sheet' : `sheet sheet-${size}`}
      tabIndex={-1}
      aria-labelledby={titleId}
      // Esc calls onClose, so the parent can guard unsaved changes, instead of closing on its own.
      // React bubbles a nested sheet's cancel/close (the discard confirm inside the item form) up
      // to this one, so each handler only answers for its own <dialog>.
      onCancel={(e) => {
        if (e.target !== ref.current) return;
        e.preventDefault();
        onClose();
      }}
      // Only a close the browser started reports back to onClose.
      onClose={(e) => e.target === ref.current && openRef.current && onClose()}
      // A click on the backdrop lands on the <dialog> itself.
      onClick={(e) => e.target === ref.current && onClose()}
    >
      <div onPointerDown={startDrag} className="max-md:touch-none">
        {header ? (
          header(titleId)
        ) : (
          <div className="flex items-center gap-2 px-4 py-1.5 md:px-5 md:pt-4">
            <h2 id={titleId} className="min-w-0 flex-1 truncate text-h3 font-semibold">
              {title}
            </h2>
            <CloseButton onClick={onClose} label={t('close')} />
          </div>
        )}
      </div>
      {/* flex-auto, not flex-1: Safari sized a 0%-basis body as empty, squashing it to one row. */}
      <div className="min-h-0 flex-auto overflow-y-auto px-4 pb-6 md:px-5">{children}</div>
      {footer && (
        <div className="border-t border-card-border bg-surface px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] shadow-nav md:px-5">
          {footer}
        </div>
      )}
      {/* Grab handle: a real button (44px hit), phones only; the close button stays for everyone.
          Last in the DOM (shown first via order) so opening focuses the close button, not the handle. */}
      <button
        type="button"
        onClick={onClose}
        aria-label={t('close')}
        tabIndex={-1}
        onPointerDown={startDrag}
        // 44px tall and 96px wide for touch; overlaps the title row's top padding so it adds 24px.
        className="relative z-1 order-first mx-auto -mb-5 flex h-11 w-24 shrink-0 cursor-pointer touch-none items-start justify-center pt-2 md:hidden"
      >
        <span aria-hidden className="h-[5px] w-7 rounded-full bg-control-border opacity-60" />
      </button>
    </motion.dialog>
  );
}

/** The sheet's 44px close button: a plain X in text-2. */
export function CloseButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="-mr-2 flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-text-2 active:bg-surface-2"
    >
      <CloseIcon size={18} strokeWidth={1.8} />
    </button>
  );
}

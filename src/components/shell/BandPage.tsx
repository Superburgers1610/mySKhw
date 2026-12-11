'use client';

import * as motion from 'motion/react-m';
import type { ReactNode } from 'react';
import { cx } from '@/components/ui/cx';
import { dur, ease, spring } from '@/lib/motion';
import { BandCorner } from './BandCorner';

interface BandPageProps {
  /** Small line above the title ("Today"). */
  eyebrow?: string;
  /** One line, always; it truncates rather than wraps. */
  title: ReactNode;
  /** Before the title (the Me tab's avatar). */
  leading?: ReactNode;
  /** Right side of the title row. Without it: the Role Simulator chip and the Dev Tool wrench (BandCorner). */
  actions?: ReactNode;
  /** Desktop-only (lg+) action at the right of the title row, e.g. the hub's "+ New" (phones use the FAB). */
  desktopAction?: ReactNode;
  /** Content inside the band under the title row, such as the week strip. */
  band?: ReactNode;
  /** Desktop right column (This week, Notices, Coming up), shown only from 1280 px; the main column takes whatever the column (340–480px) leaves. */
  aside?: ReactNode;
  /**
   * A docked detail panel (lg+), full height on the right beside the band and content (ItemDesktop).
   * It replaces `aside`: never a third column.
   */
  panel?: ReactNode;
  /** The page has a FAB, so the content clears nav + FAB + 16px. */
  fab?: boolean;
  children: ReactNode;
}

/**
 * Every tab page: the navy band header, and the content sheet overlapping it by 16px with 24px
 * corners and the "sheet over band" shadow. On desktop the band becomes a card at the top of main,
 * with the content (and an optional right column or docked panel) below it.
 *
 * Motion: the content under the band fades in on a route change, never the band or nav; the docked
 * panel slides in 24px from the right.
 */
export function BandPage({
  eyebrow,
  title,
  leading,
  actions,
  desktopAction,
  band,
  aside,
  panel,
  fab,
  children,
}: BandPageProps) {
  return (
    <div className={cx('lg:px-8 lg:pt-6', !!panel && 'lg:pr-119')}>
      {/* Desktop: band and content share one block that scales with the window. */}
      <div>
        {/* Phones taller than the iPhone SE get more room above, below and inside (`tall`); the SE
            keeps its budget (the hub's first row at ≤ 300px), so there the title row tightens
            when content follows it. */}
        <header className="bg-band px-4 pt-[calc(12px+env(safe-area-inset-top))] pb-8 text-band-ink tall:pt-[calc(16px+env(safe-area-inset-top))] tall:pb-10 lg:rounded-panel lg:px-7 lg:pt-6 lg:pb-5">
          <div className="mx-auto w-full max-w-[720px] lg:max-w-none">
            <div
              className={cx(
                'flex items-center gap-3 lg:items-end',
                band ? 'min-h-12 tall:min-h-14' : 'min-h-14',
              )}
            >
              {leading}
              <div className="flex min-w-0 flex-1 flex-col">
                {eyebrow && <p className="truncate text-caption text-band-text-2">{eyebrow}</p>}
                {/* Two lines before an ellipsis: a cut class name hides the part that tells
                    classes apart ("Grade 10, Sectio…"). A title that is a control (the class
                    switcher) clamps itself, so its 44px hit area isn't clipped here. */}
                <h1
                  className={cx(
                    'text-h3 font-medium text-balance break-words lg:text-h1',
                    typeof title === 'string' && 'line-clamp-2',
                  )}
                >
                  {title}
                </h1>
              </div>
              {desktopAction && <div className="hidden shrink-0 lg:flex">{desktopAction}</div>}
              {actions ?? <BandCorner />}
            </div>
            {band}
          </div>
        </header>

        <div className="relative -mt-4 rounded-t-sheet bg-ground shadow-sheet lg:mt-0 lg:rounded-none lg:bg-transparent lg:shadow-none">
          <div className="route-in mx-auto flex w-full max-w-[720px] justify-between gap-6 lg:max-w-none">
            <main
              className={cx(
                'min-w-0 flex-1 px-4 pt-3 lg:px-0 lg:pt-5 lg:pb-10',
                fab ? 'pb-22' : 'pb-8',
                // With the right column: the feed fills the width the column leaves.
                !!aside && !panel && 'xl:basis-200',
              )}
            >
              {children}
            </main>
            {!panel && aside && (
              <div className="hidden max-w-120 min-w-85 flex-1 basis-85 pt-7 xl:block">{aside}</div>
            )}
          </div>
        </div>
      </div>
      {panel && (
        // 420px, 20px from the top and bottom, 32px from the right; the page pads 476px for it.
        <motion.div
          initial={{ x: 24, opacity: 0 }}
          animate={{
            x: 0,
            opacity: 1,
            transition: { ...spring.soft, opacity: { duration: dur.base, ease: ease.out } },
          }}
          data-docked-panel
          className="fixed top-5 right-8 bottom-5 z-(--z-sticky) hidden w-105 lg:block"
        >
          {panel}
        </motion.div>
      )}
    </div>
  );
}

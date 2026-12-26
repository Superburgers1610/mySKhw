'use client';

import { AnimatePresence } from 'motion/react';
import * as motion from 'motion/react-m';
import { useTranslations } from 'next-intl';
import { useEffect, useRef } from 'react';
import { cx } from '@/components/ui/cx';
import { RollingNumber } from '@/components/ui/RollingNumber';
import { flash, ring } from '@/lib/effects';
import { ease, spring } from '@/lib/motion';
import { isHeavy, typeCounts } from '@/domain/workload';
import type { DayLoad, FeedItem } from '@/domain/types';
import { useFormat } from '@/hooks/useFormat';
import { useScrub } from '@/hooks/useScrub';

// Order of types in "Thursday looks heavy: 2 tests and a project."
const SUMMARY_TYPES = ['TEST', 'QUIZ', 'PROJECT', 'HOMEWORK', 'PERSONAL'] as const;

interface WorkloadStripProps {
  days: DayLoad[];
  startsNextWeek: boolean;
  items: FeedItem[];
  /** The selected block: the tapped day, else today. */
  selected: string | null;
  /** The user tapped a day, so phones show its sentence under the strip. */
  picked: boolean;
  onSelect: (date: string) => void;
}

/**
 * The hub's one emphasized element, inside the navy band: per school day, the number of items due;
 * at load levels 4–5 the number is amber with an amber dot at its top corner. Points are never
 * shown as numbers.
 */
export function WorkloadStrip({
  days,
  startsNextWeek,
  items,
  selected,
  picked,
  onSelect,
}: WorkloadStripProps) {
  const t = useTranslations('strip');
  const { date, locale } = useFormat();
  const tDue = useTranslations('due');
  // The first strip day is today unless the strip starts next week.
  const today = startsNextWeek ? null : days[0]?.date;
  const noon = (d: DayLoad) => `${d.date}T12:00:00`;

  const sentence = (d: DayLoad) => {
    const counts = typeCounts(items, d.itemIds);
    const parts = SUMMARY_TYPES.filter((type) => counts[type]).map((type) =>
      t(`types.${type}`, { count: counts[type]! }),
    );
    return t('heavySentence', {
      day: date(noon(d), 'weekdayLong'),
      summary: new Intl.ListFormat(locale, { type: 'conjunction' }).format(parts),
    });
  };
  const dayName = (d: DayLoad) =>
    t('day', { date: date(noon(d), 'fullDate'), count: d.itemIds.length });

  // Press, drag and release across the days; the block follows the pointer.
  const { preview, rowProps } = useScrub(days.length, (i) => onSelect(days[i]!.date));
  const shown = preview !== null ? days[preview]?.date : selected;

  const firstHeavy = days.find((d) => isHeavy(d.level));
  // Once per visit, the heaviest day's dot sends out one amber ring.
  const strip = useRef<HTMLDivElement>(null);
  const rang = useRef(false);
  const heaviest = days.reduce<DayLoad | undefined>(
    (best, d) => (isHeavy(d.level) && (!best || d.level > best.level) ? d : best),
    undefined,
  )?.date;
  useEffect(() => {
    if (!heaviest || rang.current) return;
    rang.current = true;
    const dot = strip.current?.querySelector<HTMLElement>(`[data-day="${heaviest}"] [data-heavy]`);
    if (dot) ring(dot, 700);
  }, [heaviest]);
  // A day whose count changes brightens once, so a check-off far below shows where it landed.
  const counts = useRef<Map<string, number>>(null);
  useEffect(() => {
    const before = counts.current;
    counts.current = new Map(days.map((d) => [d.date, d.itemIds.length]));
    for (const d of days) {
      const was = before?.get(d.date);
      if (was === undefined || was === d.itemIds.length) continue;
      const cell = strip.current?.querySelector<HTMLElement>(`[data-day="${d.date}"]`);
      if (cell) flash(cell);
    }
  }, [days]);
  const selectedDay = picked ? days.find((d) => d.date === selected) : undefined;
  // From 768 px: the heavy-day sentence is always shown; on phones only after tapping a day.

  return (
    <section aria-label={t('label')} className="mt-2 tall:mt-4 lg:mt-0">
      {/* A weekend: why Monday comes first, and which dates these are. */}
      {startsNextWeek && days.length > 0 && (
        <p className="flex justify-between gap-3 pb-2 text-caption text-band-text-2 lg:pt-4">
          <span className="font-semibold text-band-ink">{t('nextWeek')}</span>
          <span>
            {t('range', {
              start: date(noon(days[0]!), 'date'),
              end: date(noon(days[days.length - 1]!), 'date'),
            })}
          </span>
        </p>
      )}
      {firstHeavy && (
        <p className="hidden pb-2 text-small text-band-text-2 md:block">{sentence(firstHeavy)}</p>
      )}
      {/* In the band: left-aligned columns with one 8px padding, 4px apart. On phones the strip
          reaches 8px past the band's margin so the dates line up with the title. The selected day
          is the blue fill block with glow, exactly the cell's 64px. */}
      <div
        {...rowProps}
        ref={strip}
        className="-mx-2 grid auto-cols-fr grid-flow-col gap-1 select-none lg:mx-0 lg:mt-1 lg:border-t lg:border-band-line"
      >
        {days.map((d) => {
          const heavy = isHeavy(d.level);
          const count = d.itemIds.length;
          const isToday = d.date === today;
          const isSelected = shown === d.date;
          return (
            <button
              key={d.date}
              type="button"
              data-day={d.date}
              aria-pressed={isSelected}
              aria-label={[isToday && tDue('today'), dayName(d), heavy && sentence(d)]
                .filter(Boolean)
                .join('. ')}
              // Pointer presses commit through useScrub; this is keyboard and screen readers.
              onClick={(e) => e.detail === 0 && onSelect(d.date)}
              className="group relative flex h-16 min-w-0 cursor-pointer flex-col items-start justify-center rounded-field pl-2 [-webkit-tap-highlight-color:transparent] lg:mt-2 lg:h-24 lg:justify-start lg:px-3 lg:pt-3 *:relative"
            >
              {/* The selected block is one element that slides between days; it squishes while
                  pressed and springs back on release. */}
              {isSelected && (
                <motion.span
                  layoutId="day-selected"
                  transition={spring.springy}
                  animate={{ scale: preview !== null ? 0.95 : 1 }}
                  aria-hidden
                  className="absolute! inset-0 rounded-field bg-sel-fill shadow-glow-selected"
                />
              )}
              <span
                className={cx(
                  'flex items-center gap-1.25 text-caption leading-4 font-medium whitespace-nowrap',
                  isSelected ? 'text-sel-fg' : 'text-band-text-2',
                  // Below 360px "Wed 23" and its dot don't fit the column, so the date turns pink.
                  isToday && 'max-[359px]:font-semibold',
                  isToday && !isSelected && 'max-[359px]:text-band-today',
                )}
              >
                {/* Weekday and date, so the big number isn't read as the date. */}
                {date(noon(d), 'stripDay')}
                {/* Today: a pink dot after the date; on the blue block it gets a white ring
                    instead of its halo. */}
                {isToday && (
                  <span
                    aria-hidden
                    className={cx(
                      'size-1.5 shrink-0 rounded-full bg-pink-dot max-[359px]:hidden',
                      isSelected ? 'ring-[1.5px] ring-sel-fg/90' : 'shadow-today',
                    )}
                  />
                )}
              </span>
              {/* The count; desktop adds "due". Phones show the numeral only, and the button's
                  label says "3 items due". */}
              <span className="flex items-baseline gap-2">
                <span
                  className={cx(
                    'text-numeral tabular-nums lg:text-numeral-lg',
                    isSelected
                      ? 'font-medium text-sel-fg'
                      : cx(
                          'font-light',
                          count === 0
                            ? 'text-band-text-2'
                            : heavy
                              ? 'text-band-heavy'
                              : 'text-band-ink',
                        ),
                  )}
                >
                  <RollingNumber value={count} />
                  {/* Heavy: an amber dot at the number's top corner, so it reads as a mark, not a
                      decimal point. It springs in when the day turns heavy and shrinks away when
                      it stops. */}
                  <AnimatePresence initial={false}>
                    {heavy && (
                      <motion.span
                        key="heavy"
                        data-heavy
                        aria-hidden
                        initial={{ scale: 0 }}
                        animate={{ scale: 1 }}
                        exit={{
                          scale: 0,
                          opacity: 0,
                          transition: { duration: 0.14, ease: ease.in },
                        }}
                        transition={spring.springy}
                        className="relative mt-[0.18em] ml-1 inline-block size-1.5 rounded-full bg-band-heavy align-top lg:mt-[0.23em]"
                      />
                    )}
                  </AnimatePresence>
                </span>
                <span
                  aria-hidden
                  className={cx(
                    'hidden text-caption lg:inline',
                    isSelected ? 'text-sel-fg' : 'text-band-text-2',
                  )}
                >
                  {t('due')}
                </span>
              </span>
            </button>
          );
        })}
      </div>
      {selectedDay && (
        <p className="pt-2 text-small text-band-text-2 md:hidden">
          {isHeavy(selectedDay.level) ? sentence(selectedDay) : dayName(selectedDay)}
        </p>
      )}
    </section>
  );
}

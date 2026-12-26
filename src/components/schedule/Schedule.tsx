'use client';

import { AnimatePresence } from 'motion/react';
import * as motion from 'motion/react-m';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { dayKey } from '@/domain/dates';
import { compareItems, idOf, isCompletedItem } from '@/domain/feed';
import { planHref } from '@/domain/planner';
import { bellsOn, dayRows, itemsByDay, monthGrid, monthOf, shiftMonth } from '@/domain/schedule';
import type { FeedItem } from '@/domain/types';
import { computeDayLoads, isHeavy } from '@/domain/workload';
import { useFeedItems } from '@/hooks/useFeed';
import { useFormat } from '@/hooks/useFormat';
import { useSwipe } from '@/hooks/useSwipe';
import { useHydrated } from '@/hooks/useHydrated';
import { useItemParam } from '@/hooks/useItemParam';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useNow } from '@/hooks/useNow';
import { useCan } from '@/hooks/useRole';
import { useToggleItem } from '@/hooks/useToggleItem';
import { BackIcon, ChevronDownIcon, ChevronIcon, ClockIcon } from '@/components/icons';
import { useDuration } from '@/components/planner/useDuration';
import { FeedRow } from '@/components/hub/FeedRow';
import { ItemSheet, type ClassItem } from '@/components/item/ItemDetail';
import { ItemForm, type ItemFormTarget } from '@/components/item/ItemForm';
import { BandCorner } from '@/components/shell/BandCorner';
import { BandPage } from '@/components/shell/BandPage';
import { cx } from '@/components/ui/cx';
import { dur, ease, exit, spring } from '@/lib/motion';
import { useAppStore } from '@/store';
import { useTimetableClass, useTimetableData } from './Timetable';

/**
 * Calendar: the month and the picked day's items. The timetable is its own tab; old `?view=week`
 * links forward to it.
 */
export function Schedule() {
  const hydrated = useHydrated();
  // Before the store loads: the band and an empty sheet, so nothing jumps.
  return hydrated ? (
    <ScheduleBody />
  ) : (
    <BandPage title="" band={<div className="h-72" />}>
      {null}
    </BandPage>
  );
}

function ScheduleBody() {
  const t = useTranslations('schedule');
  const router = useRouter();
  const params = useSearchParams();
  const toTimetable = params.get('view') === 'week';
  useEffect(() => {
    if (toTimetable) router.replace('/dashboard/timetable');
  }, [toTimetable, router]);
  const desktop = useMediaQuery('(min-width: 1024px)');
  const now = useNow();
  const today = dayKey(now);
  // `?day=`: back from that day's planner, the Calendar is still on it.
  const asked = params.get('day');
  const [selected, setSelectedState] = useState(
    asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : today,
  );
  const setSelected = (key: string) => {
    setSelectedState(key);
    window.history.replaceState(null, '', `?day=${key}`);
  };
  const [month, setMonth] = useState(selected);
  // Phones: the month stays open; only its button folds it to the selected week.
  const [expanded, setExpanded] = useState(true);
  const [firstSelected] = useState(selected);

  const items = useFeedItems();
  const byDay = useMemo(() => itemsByDay(items), [items]);
  const weeks = useMemo(() => monthGrid(month), [month]);
  const thresholds = useAppStore((s) => s.dev.thresholds);
  const heavy = useMemo(
    () =>
      new Set(
        computeDayLoads(items, weeks.flat(), thresholds)
          .filter((d) => isHeavy(d.level))
          .map((d) => d.date),
      ),
    [items, weeks, thresholds],
  );
  const detail = useDetail(items, now);

  // Which way the month moved, so the new one slides in from that side.
  const [dir, setDir] = useState(0);
  const pickDay = (key: string) => {
    setSelected(key);
    if (monthOf(key) !== monthOf(month)) {
      setDir(key > month ? 1 : -1);
      setMonth(key);
    }
  };
  const step = (delta: number) => {
    const next = shiftMonth(month, delta);
    setDir(delta);
    setMonth(next);
    setSelected(monthOf(today) === monthOf(next) ? today : next);
  };

  const phoneMonth = !desktop && (
    <PhoneMonth
      month={month}
      weeks={weeks}
      selected={selected}
      today={today}
      byDay={byDay}
      heavy={heavy}
      expanded={expanded}
      dir={dir}
      onPick={pickDay}
      onStep={step}
      onToggle={() => setExpanded((e) => !e)}
    />
  );

  const { date } = useFormat();
  return (
    <BandPage
      eyebrow={desktop ? t('title') : undefined}
      title={desktop ? date(`${month}T12:00:00`, 'monthYear') : t('title')}
      actions={
        <div className="flex min-w-0 items-center gap-2">
          {desktop && (
            <>
              <BandButton label={t('prevMonth')} onClick={() => step(-1)}>
                <BackIcon size={16} />
              </BandButton>
              <BandButton
                label={t('today')}
                onClick={() => {
                  setDir(today > month ? 1 : today < month ? -1 : 0);
                  setMonth(today);
                  setSelected(today);
                }}
              >
                {t('today')}
              </BandButton>
              <BandButton label={t('nextMonth')} onClick={() => step(1)}>
                <ChevronIcon size={16} />
              </BandButton>
            </>
          )}
          <BandCorner />
        </div>
      }
    >
      {desktop ? (
        <DesktopMonth
          weeks={weeks}
          month={month}
          selected={selected}
          today={today}
          byDay={byDay}
          heavy={heavy}
          onPick={setSelected}
          now={now}
          detail={detail}
        />
      ) : (
        <>
          {phoneMonth}
          {/* The picked day's list fades up on enter only, so there is one list and one
              #day-title at a time. */}
          <motion.div
            key={selected}
            initial={selected === firstSelected ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0, transition: { duration: dur.base, ease: ease.out } }}
          >
            <DayList
              day={selected}
              today={today}
              items={byDay.get(selected) ?? []}
              now={now}
              detail={detail}
            />
          </motion.div>
        </>
      )}
      {detail.element}
    </BandPage>
  );
}

/** The item drawer and personal-task form, opened from a day's list. */
export function useDetail(items: FeedItem[], now: Date) {
  const { itemId, openItem, closeItem } = useItemParam();
  const toggle = useToggleItem();
  const [form, setForm] = useState<{ open: boolean; target: ItemFormTarget }>({
    open: false,
    target: { kind: 'new' },
  });
  const open = itemId
    ? (items.find((i): i is ClassItem => i.kind === 'class' && i.assignment.id === itemId) ?? null)
    : null;
  // The sheet stays mounted with the last item while it animates closed.
  const [shown, setShown] = useState(open);
  if (open && open !== shown) setShown(open);
  const onOpen = (item: FeedItem) =>
    item.kind === 'personal'
      ? setForm({ open: true, target: { kind: 'personal', task: item.task } })
      : openItem(item.assignment.id);
  return {
    onOpen,
    toggle,
    element: (
      <>
        {shown && (
          <ItemSheet
            key={shown.assignment.id}
            open={!!open}
            item={shown}
            now={now}
            onClose={closeItem}
            onToggle={toggle}
            onEdit={() =>
              setForm({ open: true, target: { kind: 'class', assignment: shown.assignment } })
            }
          />
        )}
        <ItemForm
          open={form.open}
          target={form.target}
          onClose={() => setForm((f) => ({ ...f, open: false }))}
        />
      </>
    ),
  };
}
type Detail = ReturnType<typeof useDetail>;

/** A control on the navy band (month and day steps, Today). */
export function BandButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="flex h-11 min-w-11 cursor-pointer items-center justify-center rounded-field border border-band-control-border bg-band-control px-3 text-small font-semibold text-band-ink active:opacity-80"
    >
      {children}
    </button>
  );
}

interface MonthProps {
  month: string;
  weeks: string[][];
  selected: string;
  today: string;
  byDay: Map<string, FeedItem[]>;
  heavy: Set<string>;
}

/** Phone month: a card on the page; tapping a day collapses it to that week. */
function PhoneMonth({
  month,
  weeks,
  selected,
  today,
  byDay,
  heavy,
  expanded,
  dir,
  onPick,
  onStep,
  onToggle,
}: MonthProps & {
  expanded: boolean;
  dir: number;
  onPick: (key: string) => void;
  onStep: (delta: number) => void;
  onToggle: () => void;
}) {
  const t = useTranslations('schedule');
  const { date } = useFormat();
  const shown = expanded ? weeks : [weeks.find((w) => w.includes(selected)) ?? weeks[0]!];
  const swipe = useSwipe((d) => onStep(d));
  return (
    <div className="mb-5 rounded-card border border-card-border bg-surface px-3 pb-1 shadow-card">
      <div className="flex h-13 items-center justify-between">
        <h2 className="pl-1 text-lead font-semibold">{date(`${month}T12:00:00`, 'monthYear')}</h2>
        <div className="-mr-1 flex">
          <IconStep label={t('prevMonth')} onClick={() => onStep(-1)}>
            <BackIcon size={16} />
          </IconStep>
          <IconStep label={t('nextMonth')} onClick={() => onStep(1)}>
            <ChevronIcon size={16} />
          </IconStep>
        </div>
      </div>
      <div aria-hidden className="grid h-6 grid-cols-7 text-center text-caption text-text-2">
        {weeks[0]!.map((key) => (
          <span key={key}>{date(`${key}T12:00:00`, 'weekdayCompact')}</span>
        ))}
      </div>
      {/* Collapsing to a week is a FLIP (layout): the chosen week slides into place, the others
          fade out; the selected day's block slides between days. Each month is its own grid
          (keyed), sliding in from the side it came from, with no exit: neighbouring months share
          weeks, and a week asked back while still fading out would stay invisible. A quick
          sideways swipe changes the month. */}
      <motion.div
        key={monthOf(month)}
        {...swipe}
        className="relative"
        initial={dir ? { x: dir * 28, opacity: 0 } : false}
        animate={{ x: 0, opacity: 1 }}
        transition={spring.soft}
      >
        <AnimatePresence initial={false} mode="popLayout">
          {shown.map((week) => (
            <motion.div
              key={week[0]}
              layout="position"
              transition={spring.soft}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, transition: { duration: dur.base, ease: ease.out } }}
              exit={{ opacity: 0, transition: { duration: exit(dur.base), ease: ease.in } }}
              className="grid h-11.5 grid-cols-7"
            >
              {week.map((key) => {
                const inMonth = monthOf(key) === monthOf(month);
                const list = byDay.get(key) ?? [];
                const isSel = key === selected;
                const isToday = key === today;
                const label = [
                  date(`${key}T12:00:00`, 'fullDate'),
                  isToday ? t('todayMark') : null,
                  t('dayCount', { count: list.length }),
                  heavy.has(key) ? t('heavyDay') : null,
                ]
                  .filter(Boolean)
                  .join(', ');
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={isSel}
                    aria-label={label}
                    onClick={() => onPick(key)}
                    className={cx(
                      'relative mx-0.5 my-px flex cursor-pointer flex-col items-center justify-center gap-0.75 rounded-field *:relative',
                      isSel ? 'text-sel-fg' : 'active:bg-surface-2',
                      !inMonth && !isSel && 'text-text-2',
                      inMonth && !isSel && (heavy.has(key) ? 'text-warn' : 'text-ink'),
                    )}
                  >
                    {isSel && (
                      <motion.span
                        layoutId="day-selected"
                        transition={spring.snappy}
                        aria-hidden
                        className="absolute! inset-0 rounded-field bg-sel-fill shadow-glow-selected"
                      />
                    )}
                    <span
                      className={cx(
                        'text-body leading-4.5',
                        isSel || isToday ? 'font-semibold' : 'font-normal',
                      )}
                    >
                      {Number(key.slice(8))}
                    </span>
                    {/* Something due: one neutral dot (data never uses color for decoration). */}
                    <span
                      className={cx(
                        'size-1.25 rounded-full',
                        list.length === 0 ? 'invisible' : isSel ? 'bg-sel-fg' : 'bg-text-2',
                      )}
                    />
                    {isToday && (
                      <span className="absolute! top-1.25 right-1.75 size-1.25 rounded-full bg-pink-dot shadow-today" />
                    )}
                  </button>
                );
              })}
            </motion.div>
          ))}
        </AnimatePresence>
      </motion.div>
      <div className="flex justify-center">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          className="flex h-11 cursor-pointer items-center"
        >
          <span className="flex h-7 items-center gap-1.5 rounded-full bg-surface-2 px-3 text-caption font-medium text-text-2">
            {expanded ? t('showWeek') : t('showMonth')}
            <ChevronDownIcon
              size={14}
              strokeWidth={2}
              className={cx('transition-transform', expanded && 'rotate-180')}
            />
          </span>
        </button>
      </div>
    </div>
  );
}

function IconStep({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="flex size-11 cursor-pointer items-center justify-center"
    >
      <span className="flex size-9 items-center justify-center rounded-chip border border-card-border text-ink">
        {children}
      </span>
    </button>
  );
}

/** A day's items (below the phone grid, and in the desktop side panel), with check-off. */
function DayList({
  day,
  today,
  items,
  now,
  detail,
}: {
  day: string;
  today: string;
  items: FeedItem[];
  now: Date;
  detail: Detail;
}) {
  const t = useTranslations('schedule');
  const { date } = useFormat();
  const duration = useDuration();
  // Short enough for one line next to the count and Plan.
  const title = date(`${day}T12:00:00`, 'weekdayDate');
  // Teachers don't plan (they don't check items off), so no planner for them.
  const teaches = useCan(
    'overview.view',
    useAppStore((s) => s.ui.activeClassId),
  );
  const planned = useAppStore((s) =>
    Object.values(s.planBlocks)
      .filter((b) => b.userId === s.session.userId && b.day === day)
      .reduce((n, b) => n + b.minutes, 0),
  );
  const sorted = [...items].sort((a, b) => compareItems(a, b));
  return (
    <section aria-labelledby="day-title">
      <div className="mx-0.5 mb-2 flex min-h-8 items-center gap-2">
        <h2 id="day-title" className="flex min-w-0 items-center gap-2 text-body font-semibold">
          {day === today ? t('dayToday', { date: title }) : title}
          <span
            aria-hidden
            className="rounded-full bg-surface-2 px-1.75 text-caption leading-5 font-semibold text-text-2"
          >
            {items.length}
          </span>
        </h2>
        {/* The day's planner; once something is planned, how much. */}
        {!teaches && (
          <Link
            href={planHref(day)}
            aria-label={t('planLabel', { date: title })}
            className="-my-1.5 ml-auto flex h-11 shrink-0 items-center"
          >
            <span className="flex h-8 items-center gap-1.5 rounded-full border border-card-border bg-surface px-3 text-small font-semibold text-accent shadow-card-sm">
              <ClockIcon size={16} />
              {planned ? t('planWith', { length: duration(planned) }) : t('plan')}
            </span>
          </Link>
        )}
      </div>
      {sorted.length === 0 ? (
        <p className="rounded-card border border-card-border bg-surface px-4 py-5 text-body text-text-2 shadow-card">
          {t('nothingDue')}
        </p>
      ) : (
        <ul className="overflow-hidden rounded-card border border-card-border bg-surface shadow-card">
          {sorted.map((item) => (
            <li
              key={idOf(item)}
              className="relative not-first:before:absolute not-first:before:top-0 not-first:before:right-4 not-first:before:left-13 not-first:before:h-px not-first:before:bg-line"
            >
              <FeedRow item={item} now={now} onToggle={detail.toggle} onOpen={detail.onOpen} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Desktop month: the month card, and the selected day with its classes beside it. */
function DesktopMonth({
  weeks,
  month,
  selected,
  today,
  byDay,
  heavy,
  onPick,
  now,
  detail,
}: MonthProps & { onPick: (key: string) => void; now: Date; detail: Detail }) {
  const t = useTranslations('schedule');
  const { date } = useFormat();
  return (
    <div className="flex flex-col gap-6 xl:flex-row xl:items-start">
      <div className="min-w-0 flex-1 overflow-hidden rounded-card border border-card-border bg-surface shadow-card">
        <div aria-hidden className="grid grid-cols-7 border-b border-line">
          {weeks[0]!.map((key) => (
            <span key={key} className="px-3.5 py-2.5 text-small text-text-2">
              {date(`${key}T12:00:00`, 'weekday')}
            </span>
          ))}
        </div>
        {weeks.map((week) => (
          <div key={week[0]} className="grid grid-cols-7 border-line not-last:border-b">
            {week.map((key, i) => {
              const inMonth = monthOf(key) === monthOf(month);
              const list = byDay.get(key) ?? [];
              const isSel = key === selected;
              const isToday = key === today;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={isSel}
                  aria-label={[
                    date(`${key}T12:00:00`, 'fullDate'),
                    t('dayCount', { count: list.length }),
                    heavy.has(key) ? t('heavyDay') : null,
                  ]
                    .filter(Boolean)
                    .join(', ')}
                  onClick={() => onPick(key)}
                  className={cx(
                    'flex min-h-34 min-w-0 cursor-pointer flex-col gap-0.5 border-line p-2.5 text-left not-last:border-r',
                    isSel
                      ? 'relative z-1 bg-accent-soft/50 outline-2 -outline-offset-2 outline-accent'
                      : i >= 5 || !inMonth
                        ? 'bg-ground/60'
                        : '',
                  )}
                >
                  <span className="flex items-center gap-1.5">
                    <span
                      className={cx(
                        'text-small',
                        isToday
                          ? 'font-semibold text-accent'
                          : inMonth
                            ? 'text-ink'
                            : 'text-text-2',
                      )}
                    >
                      {Number(key.slice(8))}
                    </span>
                    {isToday && (
                      <span
                        aria-hidden
                        className="size-1.5 rounded-full bg-pink-dot shadow-today"
                      />
                    )}
                    {heavy.has(key) && (
                      <span className="ml-auto rounded-check bg-big-bg px-1.5 text-caption leading-4.5 font-medium text-big-fg">
                        {t('heavy')}
                      </span>
                    )}
                  </span>
                  {list.slice(0, 3).map((item) => (
                    <span
                      key={idOf(item)}
                      className={cx(
                        'truncate text-small',
                        item.kind === 'class' && item.subject
                          ? 'font-medium text-(--subject)'
                          : 'text-text-2',
                        // Done: struck through, not faded (faded subject text fails AA).
                        isCompletedItem(item) && 'line-through',
                      )}
                      style={
                        item.kind === 'class' && item.subject
                          ? ({
                              '--subject': `var(--subject-${item.subject.color})`,
                            } as CSSProperties)
                          : undefined
                      }
                    >
                      {item.kind === 'class' ? item.assignment.title : item.task.title}
                    </span>
                  ))}
                  {list.length > 3 && (
                    <span className="text-caption text-text-2">
                      {t('more', { count: list.length - 3 })}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      <aside className="flex w-full flex-col gap-3 xl:w-90 xl:shrink-0">
        <DayList
          day={selected}
          today={today}
          items={byDay.get(selected) ?? []}
          now={now}
          detail={detail}
        />
        <ClassesThatDay day={selected} />
      </aside>
    </div>
  );
}

/** "Classes that day": the timetable for the selected day. */
function ClassesThatDay({ day }: { day: string }) {
  const t = useTranslations('schedule');
  const { clock } = useFormat();
  const classId = useTimetableClass();
  const { slots, bells, settings, subjects } = useTimetableData(classId);
  const dow = new Date(`${day}T12:00:00`).getDay();
  const rows = dayRows(bellsOn(bells, day, settings), slots, dow).flatMap((r) => {
    const subject = r.kind === 'period' && r.slot ? subjects[r.slot.subjectId] : undefined;
    return r.kind === 'period' && subject
      ? [{ start: r.period.start, subject, room: r.slot?.roomNumber ?? '' }]
      : [];
  });
  return (
    <section aria-labelledby="classes-day" className="mt-1">
      <h3 id="classes-day" className="mx-0.5 mb-2 text-small font-semibold text-text-2">
        {t('classesThatDay')}
      </h3>
      {rows.length === 0 ? (
        <p className="rounded-card border border-card-border bg-surface px-4 py-4 text-small text-text-2 shadow-card">
          {t('noClasses')}
        </p>
      ) : (
        <ul className="overflow-hidden rounded-card border border-card-border bg-surface shadow-card">
          {rows.map((r) => (
            <li
              key={r.start}
              className="flex min-h-13 items-center gap-4 border-line px-4 not-first:border-t"
            >
              <span className="w-17 text-small text-text-2 tabular-nums">{clock(r.start)}</span>
              <span
                className="min-w-0 flex-1 truncate text-body font-medium text-(--subject)"
                style={{ '--subject': `var(--subject-${r.subject.color})` } as CSSProperties}
              >
                {r.subject.name}
              </span>
              <span className="text-small text-text-2">{r.room}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

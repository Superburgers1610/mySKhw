'use client';

import { AnimatePresence } from 'motion/react';
import * as motion from 'motion/react-m';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useState, type Ref } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { dayKey, dayKeyFrom } from '@/domain/dates';
import {
  groupFeed,
  idOf,
  isBigTask,
  isCompletedItem,
  titleOf,
  type FeedGroup,
} from '@/domain/feed';
import { filterFeed, hasActiveFilters } from '@/domain/filter';
import type { FeedItem } from '@/domain/types';
import { computeDayLoads, stripDays } from '@/domain/workload';
import { useFeedItems } from '@/hooks/useFeed';
import { useFormat } from '@/hooks/useFormat';
import { useHydrated } from '@/hooks/useHydrated';
import { useItemParam } from '@/hooks/useItemParam';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useNow } from '@/hooks/useNow';
import { useCanInAnyClass } from '@/hooks/useRole';
import { useUrlFilters } from '@/hooks/useUrlFilters';
import { CheckIcon, ChevronDownIcon, DoneIcon, PlusIcon } from '@/components/icons';
import { TodayPlanButton } from '@/components/planner/TodayPlan';
import { BandCorner } from '@/components/shell/BandCorner';
import { BandPage } from '@/components/shell/BandPage';
import { Button } from '@/components/ui/Button';
import { MotionItem } from '@/components/ui/MotionItem';
import { RollingNumber } from '@/components/ui/RollingNumber';
import { cx } from '@/components/ui/cx';
import { ItemPanel, ItemSheet, type ClassItem } from '@/components/item/ItemDetail';
import { ItemForm, POSTED_EVENT, type ItemFormTarget } from '@/components/item/ItemForm';
import { PullToRefresh } from './PullToRefresh';
import { burst, confetti } from '@/lib/effects';
import { dur, ease, spring } from '@/lib/motion';
import { useAppStore } from '@/store';
import { selectMyClasses, selectMySubjects, selectWeekend } from '@/store/selectors';
import { useToasts } from '@/store/toasts';
import { FeedRow } from './FeedRow';
import { FilterBar } from './FilterBar';
import { HubAside } from './HubAside';
import { Notices } from './Notices';
import { RemindersAsk } from './RemindersAsk';
import { WorkloadStrip } from './WorkloadStrip';

/** How long a just-ticked row stays before it leaves, so the user sees the tick. */
const LINGER_MS = 600;

/** The student hub: strip · notice · filters · grouped feed · FAB. */
export function StudentHub() {
  const hydrated = useHydrated();
  const now = useNow();
  return hydrated ? <Hub now={now} /> : <HubSkeleton />;
}

/** "Today" over the date, on one line in both languages (Thai uses the short date). */
function useBandTitle(now: Date) {
  const t = useTranslations('hub');
  const { date } = useFormat();
  return { eyebrow: t('eyebrow'), title: date(now, 'bandTitle') };
}

function Hub({ now }: { now: Date }) {
  const t = useTranslations();
  const items = useFeedItems();
  // "1 new item": class items someone else posted after the hub opened (a refresh or a live
  // event). They flash as they land; any that land above the screen show a pill instead of
  // shifting what you're reading. Tracking starts once the store has data.
  const me = useAppStore((s) => s.session.userId);
  const hydrated = useHydrated();
  const othersIds = items.flatMap((i) =>
    i.kind === 'class' && i.assignment.createdBy !== me ? [i.assignment.id] : [],
  );
  const [known, setKnown] = useState<ReadonlySet<string> | null>(null);
  const [landed, setLanded] = useState<readonly string[]>([]);
  const [pillGone, setPillGone] = useState<ReadonlySet<string>>(new Set());
  if (hydrated && known === null) setKnown(new Set(othersIds));
  const newcomers = known ? othersIds.filter((id) => !known.has(id)) : [];
  if (newcomers.length) {
    setKnown(new Set([...known!, ...newcomers]));
    setLanded((l) => [...l, ...newcomers]);
  }
  const [above, setAbove] = useState<readonly string[]>([]);
  useEffect(() => {
    const waiting = landed.filter((id) => !pillGone.has(id));
    if (!waiting.length) return;
    // Above = its row ends under the sticky filter row. A row seen on screen leaves the pill.
    const measure = () => {
      const hidden: string[] = [];
      const seen: string[] = [];
      for (const id of waiting) {
        const r = document.querySelector(`[data-item="${id}"]`)?.getBoundingClientRect();
        if (r && r.bottom < 64) hidden.push(id);
        else seen.push(id);
      }
      setAbove(hidden);
      if (seen.length) setPillGone((g) => new Set([...g, ...seen]));
    };
    const raf = requestAnimationFrame(measure);
    window.addEventListener('scroll', measure, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', measure);
    };
  }, [landed, pillGone]);
  const showNew = () => {
    document
      .querySelector(`[data-item="${above[0]}"]`)
      ?.scrollIntoView({
        block: 'center',
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      });
    setPillGone((g) => new Set([...g, ...above]));
    setAbove([]);
  };
  const { filters, setFilters } = useUrlFilters();
  const toggleComplete = useAppStore((s) => s.toggleComplete);
  const togglePersonal = useAppStore((s) => s.togglePersonalTask);
  const toast = useToasts((s) => s.push);
  const [lingering, setLingering] = useState<ReadonlySet<string>>(new Set());
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [form, setForm] = useState<{ open: boolean; target: ItemFormTarget }>({
    open: false,
    target: { kind: 'new' },
  });
  const { itemId, openItem, closeItem } = useItemParam();
  // From 1280px the drawer docks on the right, replacing the right column.
  const docked = useMediaQuery('(min-width: 1280px)');
  const openItemData = itemId
    ? (items.find((i): i is ClassItem => i.kind === 'class' && i.assignment.id === itemId) ?? null)
    : null;
  // A manager deleted the open item (a remote event): say so and close it.
  const removedRemotely = useAppStore((s) =>
    s.dev.log.some(
      (e) =>
        e.origin === 'remote' &&
        e.event.type === 'ASSIGNMENT_DELETED' &&
        e.event.assignmentId === itemId,
    ),
  );
  // The sheet stays mounted with the last item while it animates closed.
  const [sheetItem, setSheetItem] = useState(openItemData);
  if (openItemData && openItemData !== sheetItem) setSheetItem(openItemData);
  // Items a realtime event created after the hub opened flash once as they arrive.
  const log = useAppStore((s) => s.dev.log);
  const [logAtMount] = useState(() => new Set(useAppStore.getState().dev.log.map((e) => e.id)));
  // Items this device just posted land the same way, and the + shows a check for a moment.
  const [posted, setPosted] = useState<string | null>(null);
  useEffect(() => {
    const onPosted = (e: Event) => setPosted((e as CustomEvent<string>).detail);
    window.addEventListener(POSTED_EVENT, onPosted);
    return () => window.removeEventListener(POSTED_EVENT, onPosted);
  }, []);
  useEffect(() => {
    if (!posted) return;
    const id = setTimeout(() => setPosted(null), 1400);
    return () => clearTimeout(id);
  }, [posted]);
  const arrivals = useMemo(
    () =>
      new Set([
        ...log.flatMap((e) =>
          e.origin === 'remote' && e.event.type === 'ASSIGNMENT_CREATED' && !logAtMount.has(e.id)
            ? [e.event.assignment.id]
            : [],
        ),
        ...(posted ? [posted] : []),
        ...landed,
      ]),
    [log, logAtMount, posted, landed],
  );
  useEffect(() => {
    if (!itemId || openItemData || !removedRemotely) return;
    toast({ message: t('item.removed') });
    closeItem();
  }, [itemId, openItemData, removedRemotely, toast, t, closeItem]);
  const onOpen = (item: FeedItem) =>
    item.kind === 'personal'
      ? setForm({ open: true, target: { kind: 'personal', task: item.task } })
      : openItem(item.assignment.id);

  // Strip: the user's own items, unfiltered (it's their week, not the current view).
  const weekend = useAppStore(useShallow(selectWeekend));
  const thresholds = useAppStore((s) => s.dev.thresholds);
  const strip = useMemo(() => {
    const { days, startsNextWeek } = stripDays(now, weekend);
    return { loads: computeDayLoads(items, days, thresholds), startsNextWeek };
  }, [items, now, weekend, thresholds]);

  const filtered = useMemo(() => filterFeed(items, filters), [items, filters]);
  const { groups, completedCount } = useMemo(
    () => groupFeed(filtered, now, filters.completed, lingering),
    [filtered, now, filters.completed, lingering],
  );
  const visibleCount = groups.reduce((n, g) => n + g.items.length, 0);
  // A filter change cross-fades the list (opacity only); the first render doesn't animate.
  const filterKey = JSON.stringify([
    filters.subjects,
    filters.types,
    filters.classId,
    filters.completed,
  ]);
  const [firstFilterKey] = useState(filterKey);

  const subjects = useAppStore(useShallow(selectMySubjects(filters.classId)));
  const classes = useAppStore(useShallow(selectMyClasses));

  /** `from` is the ticked box: big tasks burst from it. */
  const onToggle = (item: FeedItem, from?: Element) => {
    const becomingDone = !isCompletedItem(item);
    // The last open item due today? Read before the toggle changes the list.
    const today = groups.find((g) => g.key === 'today');
    const lastToday =
      becomingDone &&
      !!today?.items.some((x) => idOf(x) === idOf(item)) &&
      today.items.every((x) => idOf(x) === idOf(item) || isCompletedItem(x));
    const undo =
      item.kind === 'class' ? toggleComplete(item.assignment.id) : togglePersonal(item.task.id);
    if (!undo) return;
    const title = titleOf(item);
    if (becomingDone && from && isBigTask(item)) {
      burst(from);
      confetti(from);
    }
    if (lastToday) {
      // Confetti from the Today heading's count badge.
      const heading = document.getElementById(`group-${today!.date ?? today!.key}`);
      const badge = heading?.querySelector('span') ?? heading;
      if (badge) confetti(badge, { count: 18 });
    }
    toast(
      becomingDone
        ? {
            message: lastToday ? t('toast.allDoneToday') : t('toast.checkedOff'),
            srMessage: t('toast.checkedOffSr', { title }),
            undo,
          }
        : { message: t('toast.unchecked'), undo },
    );
    if (becomingDone && !filters.completed) {
      const id = idOf(item);
      setLingering((s) => new Set(s).add(id));
      setTimeout(
        () =>
          setLingering((s) => {
            const next = new Set(s);
            next.delete(id);
            return next;
          }),
        LINGER_MS,
      );
    }
  };

  const selectDay = (day: string) => {
    setSelectedDay(day);
    const group = document.getElementById(`day-${day}`);
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    group?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
  };

  const detailFor = (item: ClassItem) => ({
    item,
    now,
    onClose: closeItem,
    onToggle,
    onEdit: () => setForm({ open: true, target: { kind: 'class', assignment: item.assignment } }),
  });
  const detail = openItemData && detailFor(openItemData);
  const canManage = useCanInAnyClass('item.create');
  const bandTitle = useBandTitle(now);
  const openNewTask = () => setForm({ open: true, target: { kind: 'new' } });
  const activeFilters = hasActiveFilters(filters);

  return (
    <BandPage
      {...bandTitle}
      fab
      desktopAction={
        // Desktop has no FAB: the primary "+ New" sits in the band (DesktopV5).
        <button
          type="button"
          onClick={openNewTask}
          aria-label={t('hub.fab')}
          className="relative flex h-11 cursor-pointer items-center gap-2 rounded-chip bg-accent-fill pr-4 pl-3 text-body font-semibold text-accent-fg shadow-glow-fab transition-transform duration-120 ease-enter active:scale-[.98]"
        >
          <PlusIcon size={18} strokeWidth={1.9} />
          {t('hub.new')}
        </button>
      }
      band={
        <WorkloadStrip
          days={strip.loads}
          startsNextWeek={strip.startsNextWeek}
          items={items}
          // Nothing tapped yet: the first day (today) is the selected block.
          selected={selectedDay ?? strip.loads[0]?.date ?? null}
          picked={selectedDay !== null}
          onSelect={selectDay}
        />
      }
      // Today's plan: in the band, so the feed doesn't move; from 1280px the right column lists it
      // instead.
      // xl:contents: left empty there, the wrapper would still take the row's gap and push "+ New"
      // off the edge.
      actions={
        <div className="flex items-center gap-2 xl:contents">
          <span className="contents xl:hidden">
            <TodayPlanButton items={items} now={now} />
          </span>
          <BandCorner />
        </div>
      }
      aside={<HubAside items={items} now={now} />}
      panel={
        docked && detail ? <ItemPanel key={detail.item.assignment.id} {...detail} /> : undefined
      }
    >
      <RemindersAsk className="mb-2" />
      {/* From 1280px the notices move to the right column. */}
      <Notices now={now} className="xl:hidden" />
      <FilterBar
        filters={filters}
        setFilters={setFilters}
        subjects={subjects}
        classes={classes}
        resultCount={visibleCount}
      />

      <motion.div
        key={filterKey}
        className="relative"
        initial={filterKey === firstFilterKey ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: dur.fast, ease: ease.out }}
      >
        <AnimatePresence initial={false} mode="popLayout">
          {groups.map((g) => (
            <FeedSection
              key={g.date ?? g.key}
              group={g}
              now={now}
              onToggle={onToggle}
              onOpen={onOpen}
              selectedId={docked ? itemId : null}
              arrivals={arrivals}
            />
          ))}
        </AnimatePresence>
      </motion.div>

      {visibleCount === 0 && (
        <EmptyState
          kind={
            activeFilters
              ? 'filtered'
              : items.length === 0
                ? canManage
                  ? 'manager'
                  : 'student'
                : 'allDone'
          }
          onAddTask={openNewTask}
          onClearFilters={() => setFilters({ q: '', subjects: [], types: [], classId: null })}
          onShowCompleted={() => setFilters({ completed: true })}
        />
      )}

      {((completedCount > 0 && visibleCount > 0) || filters.completed) && (
        <button
          type="button"
          onClick={() => setFilters({ completed: !filters.completed })}
          className="mt-3 flex h-11 w-full cursor-pointer items-center justify-center rounded-chip text-body font-medium text-accent active:bg-surface-2"
        >
          {filters.completed
            ? t('hub.hideCompleted')
            : t('hub.showCompleted', { count: completedCount })}
        </button>
      )}

      <PullToRefresh />
      <AnimatePresence>
        {above.length > 0 && (
          <div className="pointer-events-none fixed inset-x-0 top-[calc(var(--header-h)+var(--filter-h)+12px)] z-(--z-sticky) flex justify-center lg:top-6">
            <motion.button
              type="button"
              onClick={showNew}
              initial={{ opacity: 0, y: -12, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8 }}
              transition={spring.springy}
              className="hit-44 pointer-events-auto flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-accent-fill px-4 text-small font-semibold text-accent-fg shadow-card"
            >
              <ChevronDownIcon size={16} strokeWidth={2.2} className="rotate-180" />
              {t('hub.newItems', { count: above.length })}
            </motion.button>
          </div>
        )}
      </AnimatePresence>
      <button
        type="button"
        onClick={openNewTask}
        aria-label={t('hub.fab')}
        data-fab
        className="fixed right-4 bottom-[calc(var(--nav-h)+16px)] z-(--z-fab) flex size-14 cursor-pointer items-center justify-center rounded-full bg-accent-fill text-accent-fg shadow-glow-fab transition-transform duration-120 ease-enter active:scale-[.95] lg:hidden"
      >
        {/* After posting, the + turns into a check for a moment. */}
        <AnimatePresence initial={false} mode="popLayout">
          <motion.span
            key={posted ? 'check' : 'plus'}
            className="flex"
            initial={{ scale: 0.4, rotate: posted ? -30 : 90, opacity: 0 }}
            animate={{ scale: 1, rotate: 0, opacity: 1 }}
            exit={{ scale: 0.4, opacity: 0 }}
            transition={spring.springy}
          >
            {posted ? (
              <CheckIcon size={24} strokeWidth={2.2} />
            ) : (
              <PlusIcon size={24} strokeWidth={1.9} />
            )}
          </motion.span>
        </AnimatePresence>
      </button>

      {sheetItem && (
        <ItemSheet
          key={sheetItem.assignment.id}
          {...detailFor(sheetItem)}
          open={!!openItemData && !docked}
        />
      )}
      <ItemForm
        open={form.open}
        target={form.target}
        onClose={() => setForm((f) => ({ ...f, open: false }))}
      />
    </BandPage>
  );
}

function FeedSection({
  ref,
  group,
  now,
  onToggle,
  onOpen,
  selectedId,
  arrivals,
}: {
  /** From AnimatePresence (popLayout measures the leaving section). */
  ref?: Ref<HTMLElement>;
  group: FeedGroup;
  now: Date;
  onToggle: (item: FeedItem) => void;
  onOpen: (item: FeedItem) => void;
  /** The item open in the docked panel: its row gets the focus ring. */
  selectedId: string | null;
  arrivals: ReadonlySet<string>;
}) {
  const t = useTranslations('hub.groups');
  const { date } = useFormat();
  const day =
    group.key === 'today'
      ? dayKey(now)
      : group.key === 'tomorrow'
        ? dayKeyFrom(now, 1)
        : group.date;
  const label =
    group.key === 'weekday' ? date(`${group.date}T12:00:00`, 'weekdayLong') : t(group.key);
  const count = group.items.length;
  const headingId = `group-${group.date ?? group.key}`;
  // More than 3 overdue items collapse to one row until opened, so Today stays near the top.
  const [open, setOpen] = useState(false);
  const collapsed = group.key === 'overdue' && count > 3 && !open;

  return (
    // A day group that empties fades out and the groups below slide up.
    <motion.section
      ref={ref}
      aria-labelledby={headingId}
      id={day ? `day-${day}` : undefined}
      layout="position"
      transition={spring.soft}
      exit={{ opacity: 0, transition: { duration: dur.base, ease: ease.in } }}
    >
      <h2
        id={headingId}
        className={cx(
          'mt-2 mb-1 flex min-h-6 items-center gap-2 px-0.5 text-body font-semibold lg:mt-5 lg:mb-1.5',
          group.key === 'overdue' ? 'text-danger' : 'text-ink',
        )}
      >
        {label}
        {/* Count badge: Today uses the accent on accent-soft; Overdue uses danger on surface-2. */}
        <span
          aria-hidden
          className={cx(
            'rounded-full px-1.75 text-caption leading-5 font-semibold',
            group.key === 'today' ? 'bg-accent-soft text-accent' : 'bg-surface-2',
            group.key === 'overdue' ? 'text-danger' : group.key !== 'today' && 'text-text-2',
          )}
        >
          <RollingNumber value={count} />
        </span>
        <span className="sr-only">{t('count', { count })}</span>
      </h2>
      {collapsed ? (
        <button
          type="button"
          aria-expanded={false}
          onClick={() => setOpen(true)}
          className="flex min-h-12 w-full cursor-pointer items-center justify-between rounded-card border border-card-border bg-surface px-4 text-body font-medium text-danger shadow-card"
        >
          {t('showOverdue', { count })}
          <ChevronDownIcon size={18} />
        </button>
      ) : (
        <ul className="relative overflow-hidden rounded-card border border-card-border bg-surface shadow-card">
          {/* A checked row lingers (LINGER_MS), then leaves while the rest slide up; undo brings
            it back; a realtime arrival flashes once. */}
          <AnimatePresence initial={false} mode="popLayout">
            {group.items.map((item) => (
              <MotionItem
                key={idOf(item)}
                data-item={idOf(item)}
                flash={arrivals.has(idOf(item))}
                aria-current={idOf(item) === selectedId || undefined}
                // Hairline divider inset past the checkbox (starts under the title); the item open
                // in the docked panel gets the soft accent tint.
                className="relative not-first:before:absolute not-first:before:top-0 not-first:before:right-4 not-first:before:left-13 not-first:before:h-px not-first:before:bg-line aria-current:bg-accent-soft/60"
              >
                <FeedRow item={item} now={now} onToggle={onToggle} onOpen={onOpen} />
              </MotionItem>
            ))}
          </AnimatePresence>
        </ul>
      )}
    </motion.section>
  );
}

function EmptyState({
  kind,
  onAddTask,
  onClearFilters,
  onShowCompleted,
}: {
  kind: 'student' | 'manager' | 'allDone' | 'filtered';
  onAddTask: () => void;
  onClearFilters: () => void;
  onShowCompleted: () => void;
}) {
  const t = useTranslations('hub.empty');
  const action = {
    student: { label: t('studentAction'), onClick: onAddTask },
    // The form opens on "Class item" for anyone who can post.
    manager: { label: t('managerAction'), onClick: onAddTask },
    allDone: { label: t('showCompleted'), onClick: onShowCompleted },
    filtered: { label: t('clearFilters'), onClick: onClearFilters },
  }[kind];
  const text = {
    student: t('student'),
    manager: t('manager'),
    allDone: t('allDone'),
    filtered: t('filtered'),
  }[kind];

  return (
    <div className="mt-8 flex flex-col items-center gap-3 text-center">
      {kind === 'allDone' && <DoneIcon size={32} className="text-text-2" />}
      <p className="max-w-sm text-body text-text-2">{text}</p>
      {action && <Button onClick={action.onClick}>{action.label}</Button>}
    </div>
  );
}

/** Same heights as the real strip and rows, so nothing shifts when data arrives. */
function HubSkeleton() {
  const t = useTranslations('hub');
  // No date before hydration: the server's clock and time zone may not match the device's.
  return (
    <BandPage
      eyebrow={t('eyebrow')}
      title={
        <span className="shimmer inline-block h-6 w-56 max-w-full rounded-chip bg-band-control align-middle" />
      }
      band={
        <div className="shimmer -mx-1 mt-2 h-16 rounded-field bg-band-control tall:mt-4 lg:mt-5 lg:h-26" />
      }
    >
      <div aria-busy="true" aria-label={t('loading')}>
        <div className="shimmer h-11 rounded-row bg-surface" />
        <div className="shimmer mt-2 h-11 rounded-chip bg-surface" />
        <div className="shimmer mt-9 flex flex-col gap-px overflow-hidden rounded-card bg-line">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-14 bg-surface" />
          ))}
        </div>
      </div>
    </BandPage>
  );
}

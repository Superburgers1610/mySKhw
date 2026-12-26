'use client';

import { addDays, format } from 'date-fns';
import Link from 'next/link';
import { redirect, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import * as motion from 'motion/react-m';
import { createPortal } from 'react-dom';
import { useShallow } from 'zustand/react/shallow';
import { dayKey } from '@/domain/dates';
import { dueLabel, idOf, isOverdue, titleOf } from '@/domain/feed';
import { can } from '@/domain/permissions';
import {
  clampBlock,
  defaultMinutes,
  eventsOn,
  nextFree,
  planFrom,
  trayFor,
  type TrayEntry,
} from '@/domain/planner';
import { bellsOn, clockOf, dowOf, schoolSpan } from '@/domain/schedule';
import type { FeedItem } from '@/domain/types';
import { useFeedItems } from '@/hooks/useFeed';
import { useFormat } from '@/hooks/useFormat';
import { useHydrated } from '@/hooks/useHydrated';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useNow } from '@/hooks/useNow';
import { useCan } from '@/hooks/useRole';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { BackIcon, CalendarIcon, ChevronIcon } from '@/components/icons';
import { BandButton, useDetail } from '@/components/schedule/Schedule';
import { useTimetableClass, useTimetableData } from '@/components/schedule/Timetable';
import { BandCorner } from '@/components/shell/BandCorner';
import { BandPage } from '@/components/shell/BandPage';
import { cx } from '@/components/ui/cx';
import { Sheet } from '@/components/ui/Sheet';
import { dur, ease } from '@/lib/motion';
import { roomBelow } from '@/lib/layout';
import { useAppStore } from '@/store';
import { roleInClass } from '@/store/selectors';
import { useToasts } from '@/store/toasts';
import { PlanSheet } from './PlanSheet';
import { Timeline, type Planned } from './Timeline';
import { useDayPlan } from './TodayPlan';
import { PAD, PX, usePlanDrag, type DragSpec } from './usePlanDrag';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Planner: one day's timeline, and the work still to plan beside it (a strip on top on
 * phones, a column on the right from 1024px). Hold a card and drag it onto a time, or tap it for
 * the next free time; move a block, or stretch it by its top or bottom edge. Opened from a day on
 * the Calendar (`?day=`); the arrows change the day in place, so Back returns to the Calendar.
 */
export function Planner() {
  const hydrated = useHydrated();
  const teaches = useCan(
    'overview.view',
    useAppStore((s) => s.ui.activeClassId),
  );
  if (hydrated && teaches) redirect('/dashboard/schedule');
  return hydrated ? <PlannerBody /> : null;
}

function PlannerBody() {
  const t = useTranslations('planner');
  const ts = useTranslations('schedule');
  const desktop = useMediaQuery('(min-width: 1024px)');
  const reduced = useReducedMotion();
  const { date, clock } = useFormat();
  const now = useNow();
  const today = dayKey(now);
  const asked = useSearchParams().get('day');
  const day = asked && DAY.test(asked) ? asked : today;
  const [selected, setSelected] = useState<string | null>(null);
  // Which way the day changed, so the new one slides in from that side.
  const [dir, setDir] = useState(0);
  const go = (key: string, by = 0) => {
    setSelected(null);
    setDir(by);
    window.history.replaceState(null, '', `?day=${key}`);
  };
  const shift = (by: number) => format(addDays(new Date(`${day}T12:00:00`), by), 'yyyy-MM-dd');

  // The work: personal tasks, and class tasks the user can check off (not teachers).
  const items = useFeedItems();
  const userId = useAppStore((s) => s.session.userId);
  const checksOff = useAppStore(
    useShallow((s) =>
      Object.values(s.memberships)
        .filter((m) => m.userId === userId && can(roleInClass(s, m.classId), 'item.complete'))
        .map((m) => m.classId),
    ),
  );
  const mine = useMemo(
    () => items.filter((i) => i.kind === 'personal' || checksOff.includes(i.assignment.classId)),
    [items, checksOff],
  );
  const planBlocks = useAppStore((s) => s.planBlocks);
  const blocks = useMemo(
    () => Object.values(planBlocks).filter((b) => b.userId === userId),
    [planBlocks, userId],
  );
  const planned = useDayPlan(mine, day);
  const tray = useMemo(() => trayFor(mine, blocks, day, today), [mine, blocks, day, today]);
  const events = useMemo(() => eventsOn(items, day), [items, day]);

  const classId = useTimetableClass();
  const { bells, settings } = useTimetableData(classId);
  const school = schoolSpan(bellsOn(bells, day, settings), dowOf(day), settings);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const from = planFrom(day, today, nowMin, school);

  const root = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  // Desktop: the day fills the window below the band. Phones lay it out with flex instead.
  const [height, setHeight] = useState<number>();
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !desktop) return setHeight(undefined);
    const fit = () => setHeight(Math.max(320, Math.floor(roomBelow(el))));
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [desktop, day]);

  const [sheet, setSheet] = useState<string | null>(null);
  // The sheet keeps its block while it animates closed.
  const [shown, setShown] = useState<Planned | null>(null);
  const open = planned.find((p) => p.block.id === sheet) ?? null;
  if (open && open !== shown) setShown(open);
  const detail = useDetail(items, now);

  const planItem = useAppStore((s) => s.planItem);
  const updatePlan = useAppStore((s) => s.updatePlan);
  const toast = useToasts((s) => s.push);
  const refOf = (i: FeedItem) =>
    i.kind === 'class' ? { assignmentId: i.assignment.id } : { taskId: i.task.id };
  const reveal = (start: number) => {
    const el = box.current;
    const y = PAD + start * PX;
    if (el && (y < el.scrollTop || y > el.scrollTop + el.clientHeight - 64))
      el.scrollTo({ top: Math.max(0, y - 48), behavior: reduced ? 'auto' : 'smooth' });
  };

  const { drag, start, dragged } = usePlanDrag(root, box, (spec, at) => {
    if (spec.kind === 'new') {
      const undo = planItem(refOf(spec.item), day, at.start, at.minutes);
      if (undo?.type === 'PLAN_REMOVED') setSelected(undo.blockId);
    } else {
      updatePlan(spec.block.id, at);
      setSelected(spec.block.id);
    }
  });

  /** A tap on a tray card: the next free time after school (or now), at its usual length. */
  const addNext = (item: FeedItem) => {
    if (dragged.current) return;
    const minutes = defaultMinutes(item);
    const at =
      // Around the plan and the day's timed events (a trip on a Saturday).
      nextFree([...planned.map((p) => p.block), ...events.timed], from, minutes) ??
      clampBlock(from, minutes).start;
    const undo = planItem(refOf(item), day, at, minutes);
    if (!undo) return;
    if (undo.type === 'PLAN_REMOVED') setSelected(undo.blockId);
    reveal(at);
    toast({ message: t('planned', { time: clock(clockOf(at)) }), undo });
  };

  // A tap on an empty time (nothing selected): pick work to plan there.
  const [pick, setPick] = useState<number | null>(null);
  const [pickShown, setPickShown] = useState(0);
  if (pick !== null && pick !== pickShown) setPickShown(pick);
  const planAt = (item: FeedItem, at: number) => {
    setPick(null);
    const undo = planItem(refOf(item), day, at, defaultMinutes(item));
    if (undo?.type === 'PLAN_REMOVED') setSelected(undo.blockId);
  };

  // Touch: the first tap selects a block (its handles show), the next opens it. A mouse (handles on
  // hover) and the keyboard open it at once.
  const pointer = useRef('mouse');
  const tapBlock = (e: MouseEvent, p: Planned) => {
    if (dragged.current) return;
    const touch = e.detail > 0 && pointer.current !== 'mouse';
    if (touch && selected !== p.block.id) return setSelected(p.block.id);
    setSelected(p.block.id);
    setSheet(p.block.id);
  };
  const grab = (e: PointerEvent, spec: DragSpec, hold = true) => {
    pointer.current = e.pointerType;
    start(e, spec, hold);
  };

  const timeline = (
    <Timeline
      key={day}
      box={box}
      height={height}
      day={day}
      nowMin={day === today ? nowMin : null}
      scrollTo={
        day === today ? Math.max(0, nowMin - 60) : Math.max(0, (school?.end ?? 9 * 60) - 60)
      }
      school={school}
      planned={planned}
      selected={selected}
      drag={drag}
      onGrab={grab}
      onTap={tapBlock}
      onEmpty={(m) => {
        if (dragged.current) return;
        if (selected) setSelected(null);
        else setPick(m);
      }}
      events={events.timed}
      onEvent={detail.onOpen}
      pick={pick}
      onSwipe={(by) => !dragged.current && go(shift(by), by)}
    />
  );
  // The day: its all-day events, then the timeline, sliding in from the side it came from.
  const dayView = (
    <motion.div
      key={day}
      className="flex h-full flex-col"
      initial={dir && !reduced ? { opacity: 0, x: dir * 24 } : false}
      animate={{ opacity: 1, x: 0, transition: { duration: dur.base, ease: ease.out } }}
    >
      <AllDay items={events.allDay} onOpen={detail.onOpen} />
      <div className="min-h-0 flex-1">{timeline}</div>
    </motion.div>
  );
  const trayProps = {
    entries: tray,
    now,
    hint: planned.length === 0,
    onAdd: addNext,
    onGrab: grab,
  };

  const back = `/dashboard/schedule?day=${day}`;
  const overlays = (
    <>
      {drag?.spec.kind === 'new' &&
        createPortal(
          <Floating item={drag.spec.item} x={drag.x} y={drag.y} over={!!drag.at} />,
          document.body,
        )}
      {shown && (
        <PlanSheet
          planned={shown}
          now={now}
          open={!!open}
          onClose={() => setSheet(null)}
          onOpenItem={() => {
            setSheet(null);
            detail.onOpen(shown.item);
          }}
        />
      )}
      <Sheet
        open={pick !== null}
        onClose={() => setPick(null)}
        title={t('pickTitle', { time: clock(clockOf(pickShown)) })}
      >
        {tray.length === 0 ? (
          <p className="text-body text-text-2">{t('nothing')}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {tray.map((e) => (
              <li key={idOf(e.item)}>
                <TrayCard entry={e} now={now} onAdd={(item) => planAt(item, pickShown)} />
              </li>
            ))}
          </ul>
        )}
      </Sheet>
      {detail.element}
    </>
  );

  // Desktop: the band card like every tab. Phones: a plain header with Back, like a Settings
  // section, so the day gets the height.
  return (
    <div ref={root}>
      {desktop ? (
        <BandPage
          leading={
            <Link
              href={back}
              replace
              aria-label={t('back')}
              className="-ml-2 flex size-11 shrink-0 items-center justify-center rounded-full text-band-ink hover:bg-band-control"
            >
              <BackIcon size={22} />
            </Link>
          }
          eyebrow={day === today ? t('todayTitle') : t('title')}
          title={date(`${day}T12:00:00`, 'fullDate')}
          actions={
            <div className="flex items-center gap-2">
              <BandButton label={t('prevDay')} onClick={() => go(shift(-1), -1)}>
                <BackIcon size={16} />
              </BandButton>
              {day !== today && (
                <BandButton label={ts('today')} onClick={() => go(today)}>
                  {ts('today')}
                </BandButton>
              )}
              <BandButton label={t('nextDay')} onClick={() => go(shift(1), 1)}>
                <ChevronIcon size={16} />
              </BandButton>
              <BandCorner />
            </div>
          }
        >
          <div className="flex items-start gap-6">
            <div className="min-w-0 flex-1">{dayView}</div>
            <Tray {...trayProps} layout="column" height={height} />
          </div>
        </BandPage>
      ) : (
        <div className="flex h-[calc(100dvh-var(--nav-h))] flex-col">
          <header className="flex h-14 shrink-0 items-center gap-1 pr-3 pl-2 pt-[env(safe-area-inset-top)]">
            <Link
              href={back}
              replace
              aria-label={t('back')}
              className="flex size-11 shrink-0 items-center justify-center rounded-full active:bg-surface-2"
            >
              <BackIcon size={22} />
            </Link>
            <div className="flex min-w-0 flex-1 flex-col">
              <p className="truncate text-caption text-text-2">
                {day === today ? t('todayTitle') : t('title')}
              </p>
              <h1 className="truncate text-lead leading-6 font-semibold">
                {date(`${day}T12:00:00`, 'weekdayDate')}
              </h1>
            </div>
            <DayStep label={t('prevDay')} onClick={() => go(shift(-1), -1)}>
              <BackIcon size={16} />
            </DayStep>
            <DayStep label={t('nextDay')} onClick={() => go(shift(1), 1)}>
              <ChevronIcon size={16} />
            </DayStep>
          </header>
          <main className="flex min-h-0 flex-1 flex-col px-4 pt-1">
            <Tray {...trayProps} layout="strip" />
            <div className="min-h-0 flex-1">{dayView}</div>
          </main>
        </div>
      )}
      {overlays}
    </div>
  );
}

function DayStep({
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
      <span className="flex size-9 items-center justify-center rounded-chip border border-card-border bg-surface text-ink">
        {children}
      </span>
    </button>
  );
}

interface TrayProps {
  entries: TrayEntry[];
  now: Date;
  layout: 'strip' | 'column';
  /** How to plan, until the day has something on it. */
  hint: boolean;
  height?: number;
  onAdd: (item: FeedItem) => void;
  onGrab: (e: PointerEvent, spec: DragSpec) => void;
}

/** The work still to plan for the day: soonest due first, what's planned on other days last. */
function Tray({ entries, now, layout, hint, height, onAdd, onGrab }: TrayProps) {
  const t = useTranslations('planner');
  const coarse = useMediaQuery('(pointer: coarse)');
  const strip = layout === 'strip';
  return (
    <section
      aria-labelledby="tray-title"
      // Desktop: as tall as the day, its list scrolling inside.
      style={strip ? undefined : { maxHeight: height }}
      className={cx(strip ? 'pb-3' : 'flex w-90 shrink-0 flex-col xl:w-100')}
    >
      <div className="mb-2 flex items-baseline gap-2">
        <h2 id="tray-title" className="text-body font-semibold">
          {t('toPlan')}
        </h2>
        <span className="rounded-full bg-surface-2 px-1.75 text-caption leading-5 font-semibold text-text-2">
          {entries.length}
        </span>
      </div>
      {entries.length === 0 ? (
        <p className="rounded-card border border-card-border bg-surface px-4 py-3 text-small text-text-2 shadow-card-sm">
          {t('nothing')}
        </p>
      ) : (
        <ul
          className={cx(
            strip
              ? '-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]'
              : '-mx-1 flex min-h-0 flex-col gap-2 overflow-y-auto px-1 pb-1',
          )}
        >
          {entries.map((e) => (
            <li key={idOf(e.item)} className={strip ? 'w-44 shrink-0' : undefined}>
              <TrayCard entry={e} now={now} onAdd={onAdd} onGrab={onGrab} />
            </li>
          ))}
        </ul>
      )}
      {hint && entries.length > 0 && (
        <p className="mt-1.5 text-caption text-text-2">{t(coarse ? 'hintTouch' : 'hintMouse')}</p>
      )}
    </section>
  );
}

function TrayCard({
  entry: { item, plannedOn },
  now,
  onAdd,
  onGrab,
}: {
  entry: TrayEntry;
  now: Date;
  onAdd: TrayProps['onAdd'];
  /** Drag it out (the tray); without it, a plain choice (the empty-time picker). */
  onGrab?: TrayProps['onGrab'];
}) {
  const t = useTranslations('planner');
  const tt = useTranslations('types');
  const { date } = useFormat();
  const td = useTranslations('due');
  // The day only: a card has room for "Tomorrow" or "Mon", not the time.
  const label = dueLabel(item.effectiveDue, item.allDay, now);
  const overdue = isOverdue(item, now);
  const due = overdue
    ? td('overdue')
    : label.kind === 'today' || label.kind === 'time'
      ? td('today')
      : label.kind === 'tomorrow'
        ? td('tomorrow')
        : label.kind === 'none'
          ? ''
          : date(label.at, label.kind === 'weekday' ? 'weekday' : 'date');
  const subject = item.kind === 'class' ? item.subject : null;
  const where = subject?.name ?? tt('PERSONAL');
  const planned =
    plannedOn && t('plannedOn', { day: date(`${plannedOn}T12:00:00`, 'weekdayDate') });
  return (
    <button
      type="button"
      onClick={() => onAdd(item)}
      onPointerDown={
        onGrab && ((e) => onGrab(e, { kind: 'new', item, minutes: defaultMinutes(item) }))
      }
      onContextMenu={(e) => e.preventDefault()}
      aria-label={t('addLabel', {
        title: titleOf(item),
        details: [where, due, planned].filter(Boolean).join(', '),
      })}
      className="flex w-full cursor-pointer flex-col pointer-fine:cursor-grab gap-0.5 rounded-card border border-card-border bg-surface px-3 py-2 text-left shadow-card-sm select-none [-webkit-touch-callout:none] active:bg-surface-2"
    >
      <span
        className="flex min-w-0 items-center gap-1.5 text-caption leading-5 text-text-2"
        style={
          subject
            ? ({ '--subject': `var(--subject-${subject.color})` } as CSSProperties)
            : undefined
        }
      >
        <span className={cx('min-w-0 truncate', subject && 'font-medium text-(--subject)')}>
          {where}
        </span>
        {due && (
          <span className={cx('ml-auto shrink-0', overdue && 'font-medium text-danger')}>
            {due}
          </span>
        )}
      </span>
      <span className="block truncate text-small font-medium text-ink">{titleOf(item)}</span>
      {planned && <span className="text-caption text-text-2">{planned}</span>}
    </button>
  );
}

/** All-day and multi-day events (a camp, sports day): not planned, but planned around. */
function AllDay({ items, onOpen }: { items: FeedItem[]; onOpen: (item: FeedItem) => void }) {
  const t = useTranslations('planner');
  if (!items.length) return null;
  return (
    <ul
      aria-label={t('events')}
      className="-mx-4 flex shrink-0 gap-2 overflow-x-auto px-4 [scrollbar-width:none] lg:mx-0 lg:px-0"
    >
      {items.map((item) => (
        <li key={idOf(item)} className="shrink-0">
          <button
            type="button"
            onClick={() => onOpen(item)}
            aria-haspopup="dialog"
            className="flex h-11 cursor-pointer items-center"
          >
            <span className="flex h-8 max-w-60 items-center gap-1.5 rounded-full border border-dashed border-field-border px-3 text-small font-medium text-text-2">
              <CalendarIcon size={14} className="shrink-0" />
              <span className="truncate">{titleOf(item)}</span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** The card under the finger while it's pulled out of the tray. */
function Floating({ item, x, y, over }: { item: FeedItem; x: number; y: number; over: boolean }) {
  return (
    <div
      aria-hidden
      className={cx(
        'pointer-events-none fixed top-0 left-0 z-(--z-overlay) w-44 rounded-card border border-accent bg-surface px-3 py-2 shadow-float transition-opacity duration-120',
        over && 'opacity-60',
      )}
      style={{ transform: `translate(${x - 24}px, ${y - 28}px)` }}
    >
      <span className="block truncate text-small font-medium text-ink">{titleOf(item)}</span>
    </div>
  );
}

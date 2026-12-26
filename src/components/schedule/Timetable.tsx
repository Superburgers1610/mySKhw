'use client';

import * as motion from 'motion/react-m';
import { useTranslations } from 'next-intl';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { dayKey } from '@/domain/dates';
import { idOf, isCompletedItem } from '@/domain/feed';
import {
  bellsOn,
  canShorten,
  type ClassTimetable,
  currentPeriod,
  dayRows,
  dowOf,
  type DayRow,
  isShortDay,
  MAX_PERIOD,
  MAX_SHORT_DAYS,
  nextBell,
  schoolDays,
  schoolWeek,
  SHORT_SLOT,
  SLOT,
  validateBells,
  withBells,
  withSlot,
} from '@/domain/schedule';
import type {
  BellPeriod,
  DayOfWeek,
  FeedItem,
  RealtimeEvent,
  Subject,
  TimetableSettings,
  TimetableSlot,
} from '@/domain/types';
import { useFeedItems } from '@/hooks/useFeed';
import { useFormat } from '@/hooks/useFormat';
import { useScrub } from '@/hooks/useScrub';
import { useActiveClass } from '@/hooks/useActiveClass';
import { useNow } from '@/hooks/useNow';
import { useCan } from '@/hooks/useRole';
import { useToggleItem } from '@/hooks/useToggleItem';
import { FeedRow } from '@/components/hub/FeedRow';
import { DateInput } from '@/components/item/DateInput';
import { CloseIcon, PlusIcon } from '@/components/icons';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { cx } from '@/components/ui/cx';
import { Input } from '@/components/ui/Input';
import { Sheet } from '@/components/ui/Sheet';
import { Switch } from '@/components/ui/Switch';
import { newId } from '@/lib/id';
import { spring } from '@/lib/motion';
import { roomBelow } from '@/lib/layout';
import { useAppStore } from '@/store';
import { selectMyClasses } from '@/store/selectors';
import { useToasts } from '@/store/toasts';

/** The class whose timetable is shown: the active class, or the user's first. */
export const useTimetableClass = useActiveClass;

/** One class's slots, bells and weekend settings (memoized over the store tables). */
export function useTimetableData(classId: string | null) {
  const { timetable, bellSchedule, timetableSettings, subjects } = useAppStore(
    useShallow((s) => ({
      timetable: s.timetable,
      bellSchedule: s.bellSchedule,
      timetableSettings: s.timetableSettings,
      subjects: s.subjects,
    })),
  );
  return useMemo(
    () => ({
      slots: Object.values(timetable).filter((x) => x.classId === classId),
      bells: bellSchedule.filter((b) => b.classId === classId),
      settings: classId ? timetableSettings[classId] : undefined,
      subjects,
    }),
    [timetable, bellSchedule, timetableSettings, subjects, classId],
  );
}

/** Items due per (day, subject), for the "N due" badges; the user's own open items. */
function useDueBySubject() {
  const items = useFeedItems();
  return useMemo(() => {
    const due = new Map<string, FeedItem[]>();
    for (const i of items) {
      if (i.kind !== 'class' || !i.effectiveDue || !i.subject || isCompletedItem(i)) continue;
      if (i.assignment.type === 'EVENT') continue;
      const key = `${dayKey(i.effectiveDue)}|${i.subject.id}`;
      due.set(key, [...(due.get(key) ?? []), i]);
    }
    return due;
  }, [items]);
}

/**
 * Phones: the weekday picker in the band. Weekdays only, no dates: the timetable is the same every
 * week. Today has the pink dot in its corner, as on the Calendar.
 */
export function TimetableDays({
  classId,
  today,
  selected,
  onPick,
}: {
  classId: string;
  today: string;
  selected: string;
  onPick: (key: string) => void;
}) {
  const t = useTranslations('schedule');
  const { date } = useFormat();
  const settings = useAppStore((s) => s.timetableSettings[classId]);
  const week = schoolWeek(today, schoolDays(settings));
  // Press, drag and release across the days, like the hub's strip.
  const { preview, rowProps } = useScrub(week.length, (i) => onPick(week[i]!));
  const shown = preview !== null ? week[preview] : week.includes(selected) ? selected : week[0];
  return (
    <div
      role="group"
      aria-label={t('dayCol')}
      {...rowProps}
      className="mt-3 grid gap-1.5 select-none tall:mt-4"
      style={{ ...rowProps.style, gridTemplateColumns: `repeat(${week.length}, minmax(0, 1fr))` }}
    >
      {week.map((key) => {
        const isSel = key === shown;
        const name = date(`${key}T12:00:00`, 'weekdayLong');
        return (
          <button
            key={key}
            type="button"
            aria-pressed={isSel}
            aria-label={key === today ? t('titleToday', { date: name }) : name}
            onClick={(e) => e.detail === 0 && onPick(key)}
            className={cx(
              'relative flex h-12 cursor-pointer items-center justify-center rounded-field text-small font-medium [-webkit-tap-highlight-color:transparent]',
              isSel ? 'text-sel-fg' : 'bg-band-control text-band-ink',
            )}
          >
            {/* The selected block slides between days and squishes while pressed, like the hub's
                strip. */}
            {isSel && (
              <motion.span
                layoutId="timetable-day"
                transition={spring.springy}
                animate={{ scale: preview !== null ? 0.95 : 1 }}
                aria-hidden
                className="absolute inset-0 rounded-field bg-sel-fill shadow-glow-selected"
              />
            )}
            <span className="relative">{date(`${key}T12:00:00`, 'weekday')}</span>
            {key === today && (
              <span
                aria-hidden
                className="absolute top-2 right-2 size-1.5 rounded-full bg-pink-dot shadow-today"
              />
            )}
          </button>
        );
      })}
    </div>
  );
}

type Editing =
  | { kind: 'slot'; dow: DayOfWeek; key: string; period: number }
  | { kind: 'bells' }
  | { kind: 'short' }
  /** A period's due work, when there's more than one item. */
  | { kind: 'due'; key: string; period: number; subjectId: string }
  | null;

/**
 * The class's timetable, the same every week, so it names weekdays, not dates. `day` set (phones)
 * lists that weekday's periods; null (768px and up) shows the week as a grid. Today and the current
 * period are marked; a period with work due opens its item or a list. Editors can change periods.
 */
export function Timetable({
  today,
  now,
  day,
  onOpen,
}: {
  today: string;
  now: Date;
  day: string | null;
  /** Opens an item's drawer (the screen owns it, as on the Calendar). */
  onOpen: (item: FeedItem) => void;
}) {
  const t = useTranslations('schedule');
  const { date, locale } = useFormat();
  const classId = useTimetableClass();
  const classes = useAppStore(useShallow(selectMyClasses));
  const setActiveClass = useAppStore((s) => s.setActiveClass);
  const { slots, bells, settings, subjects } = useTimetableData(classId);
  const canEdit = useCan('timetable.edit', classId);
  const classSubjects = useMemo(() => subjectsOf(subjects, classId), [subjects, classId]);
  const saveSlot = useAppStore((s) => s.saveSlot);
  const saveBells = useAppStore((s) => s.saveBells);
  const saveShortDays = useAppStore((s) => s.saveShortDays);
  const toast = useToasts((s) => s.push);
  const saved = (undo: RealtimeEvent | null) => undo && toast({ message: t('saved'), undo });
  const [editMode, setEditMode] = useState(false);
  const [editing, setEditing] = useState<Editing>(null);
  const due = useDueBySubject();
  const toggle = useToggleItem();
  const dueAt = (key: string, subjectId: string) => due.get(`${key}|${subjectId}`) ?? [];
  const openDue = (key: string, period: number, subjectId: string) => {
    const items = dueAt(key, subjectId);
    if (items.length === 1) onOpen(items[0]!);
    else setEditing({ kind: 'due', key, period, subjectId });
  };
  const nowPeriod = currentPeriod(bellsOn(bells, today, settings), now);
  // This week's dates: only to find today and this week's due work.
  const week = schoolWeek(today, schoolDays(settings));
  // Weekends that aren't school days (or another class's week) fall back to its first day.
  const shown = day && (week.includes(day) ? day : week[0]!);

  if (!classId) return null;
  const shortDays = (shown ? [shown] : week).filter((key) => isShortDay(bells, key, settings));
  // Narrower padding on phones, so the three buttons share one row at 375px.
  const tight = 'max-sm:px-3.5';
  const header = canEdit && (
    <div className="mb-2 flex min-h-11 flex-wrap items-center justify-end gap-2">
      {editMode && canShorten(bells) && (
        <Button variant="card" className={tight} onClick={() => setEditing({ kind: 'short' })}>
          {t('short.open')}
        </Button>
      )}
      {editMode && (
        <Button variant="card" className={tight} onClick={() => setEditing({ kind: 'bells' })}>
          {t('bells.open')}
        </Button>
      )}
      <Button
        variant={editMode ? 'primary' : 'card'}
        className={tight}
        onClick={() => setEditMode((e) => !e)}
      >
        {editMode ? t('doneEditing') : t('edit')}
      </Button>
    </div>
  );

  return (
    <div>
      {classes.length > 1 && (
        <div
          role="radiogroup"
          aria-label={t('class')}
          className="-mt-1 mb-2 flex flex-wrap gap-x-2"
        >
          {classes.map((c) => (
            <Chip key={c.id} radio pressed={c.id === classId} onClick={() => setActiveClass(c.id)}>
              {c.name}
            </Chip>
          ))}
        </div>
      )}
      {header}
      {editMode && <p className="mx-0.5 mb-2 text-small text-text-2">{t('editHint')}</p>}
      {shortDays.length > 0 && (
        <p className="mx-0.5 mb-2 text-small font-medium">
          {t('short.note', {
            n: SHORT_SLOT,
            dates: new Intl.ListFormat(locale, { type: 'conjunction' }).format(
              shortDays.map((key) => date(`${key}T12:00:00`, 'weekdayDate')),
            ),
          })}
        </p>
      )}
      {bells.length === 0 ? (
        <p className="rounded-card border border-card-border bg-surface px-4 py-5 text-body text-text-2 shadow-card">
          {t('noTimetable')}
        </p>
      ) : shown ? (
        <DayList
          key={shown}
          rows={dayRows(
            bellsOn(bells, shown, settings),
            slots,
            dowOf(shown),
            settings?.lunch?.[dowOf(shown)],
          )}
          subjects={subjects}
          due={(subjectId) => dueAt(shown, subjectId)}
          nowPeriod={shown === today ? nowPeriod : null}
          dayName={date(`${shown}T12:00:00`, 'weekdayLong')}
          onEdit={
            editMode
              ? (period) => setEditing({ kind: 'slot', dow: dowOf(shown), key: shown, period })
              : undefined
          }
          onDue={(period, subjectId) => openDue(shown, period, subjectId)}
        />
      ) : (
        <WeekTable
          week={week}
          today={today}
          bells={bells}
          slots={slots}
          subjects={subjects}
          due={dueAt}
          nowPeriod={nowPeriod}
          lunch={settings?.lunch}
          startOn={(key, period) =>
            shortDays.includes(key)
              ? bellsOn(bells, key, settings).find((b) => b.periodNumber === period)?.start
              : undefined
          }
          editMode={editMode}
          onEdit={(key, period) => setEditing({ kind: 'slot', dow: dowOf(key), key, period })}
          onDue={openDue}
        />
      )}
      {editing?.kind === 'due' && (
        <Sheet
          open
          onClose={() => setEditing(null)}
          title={t('slot.title', {
            n: editing.period,
            day: date(`${editing.key}T12:00:00`, 'weekdayLong'),
          })}
        >
          {/* Checking one off here drops it from the list, as it drops from the count. */}
          {dueAt(editing.key, editing.subjectId).length === 0 ? (
            <p className="text-body text-text-2">{t('nothingDue')}</p>
          ) : (
            <ul className="-mx-4 lg:-mx-6">
              {dueAt(editing.key, editing.subjectId).map((item) => (
                <li
                  key={idOf(item)}
                  className="relative not-first:before:absolute not-first:before:top-0 not-first:before:right-4 not-first:before:left-13 not-first:before:h-px not-first:before:bg-line"
                >
                  <FeedRow
                    item={item}
                    now={now}
                    onToggle={toggle}
                    onOpen={(i) => {
                      setEditing(null);
                      onOpen(i);
                    }}
                  />
                </li>
              ))}
            </ul>
          )}
        </Sheet>
      )}
      {editing?.kind === 'slot' && (
        <SlotSheet
          subjects={classSubjects}
          dayLabel={date(`${editing.key}T12:00:00`, 'weekdayLong')}
          period={editing.period}
          isLunch={settings?.lunch?.[editing.dow] === editing.period}
          slot={slotAt(slots, editing.dow, editing.period)}
          onSave={(v) => saved(saveSlot(classId, editing.dow, editing.period, v))}
          onClose={() => setEditing(null)}
        />
      )}
      {editing?.kind === 'bells' && (
        <BellSheet
          classId={classId}
          bells={bells}
          weekend={weekendOf(settings)}
          onSave={(b, w) => saved(saveBells(classId, b, w))}
          onClose={() => setEditing(null)}
        />
      )}
      {editing?.kind === 'short' && (
        <ShortDaysSheet
          today={today}
          settings={settings}
          onSave={(days) => saved(saveShortDays(classId, days))}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

/**
 * /admin/class: a class's week as the grid, always editable, for a school admin who isn't in the
 * class. No today, period now or due work: admins see no items or completions. Each change is the
 * whole next timetable (the store's rules, domain/schedule), saved by `onSave`.
 */
export function TimetableEditor({
  timetable,
  subjects,
  onSave,
}: {
  timetable: ClassTimetable;
  /** The class's subjects, in order. */
  subjects: Subject[];
  onSave: (next: ClassTimetable) => void;
}) {
  const t = useTranslations('schedule');
  const { date } = useFormat();
  const [editing, setEditing] = useState<Editing>(null);
  const { slots, bells, settings } = timetable;
  // Any week will do: the grid names weekdays, not dates.
  const week = schoolWeek(dayKey(useNow(3_600_000)), schoolDays(settings));
  const byId = useMemo(() => Object.fromEntries(subjects.map((x) => [x.id, x])), [subjects]);
  return (
    <section aria-labelledby="timetable-h">
      <div className="mb-1.5 flex min-h-11 items-center justify-between">
        <h2 id="timetable-h" className="mx-0.5 text-body font-semibold lg:text-lead">
          {t('timetableTitle')}
        </h2>
        <Button
          variant="card"
          onClick={() => setEditing({ kind: 'bells' })}
          className="hit-44 h-9 rounded-chip px-3 text-small"
        >
          {t('bells.open')}
        </Button>
      </div>
      {bells.length === 0 ? (
        <p className="rounded-card border border-card-border bg-surface px-4 py-5 text-body text-text-2 shadow-card">
          {t('noTimetable')}
        </p>
      ) : (
        <>
          <p className="mx-0.5 mb-2 text-small text-text-2">{t('editHint')}</p>
          <WeekTable
            week={week}
            today=""
            bells={bells}
            slots={slots}
            subjects={byId}
            due={() => []}
            nowPeriod={null}
            lunch={settings.lunch}
            editMode
            onEdit={(key, period) => setEditing({ kind: 'slot', dow: dowOf(key), key, period })}
            onDue={() => {}}
          />
        </>
      )}
      {editing?.kind === 'slot' && (
        <SlotSheet
          subjects={subjects}
          dayLabel={date(`${editing.key}T12:00:00`, 'weekdayLong')}
          period={editing.period}
          isLunch={settings.lunch?.[editing.dow] === editing.period}
          slot={slotAt(slots, editing.dow, editing.period)}
          onSave={(v) => onSave(withSlot(timetable, editing.dow, editing.period, v, newId()))}
          onClose={() => setEditing(null)}
        />
      )}
      {editing?.kind === 'bells' && (
        <BellSheet
          classId={settings.classId}
          bells={bells}
          weekend={weekendOf(settings)}
          onSave={(b, w) => onSave(withBells(timetable, b, w))}
          onClose={() => setEditing(null)}
        />
      )}
    </section>
  );
}

/** One class's subjects, in the class's order. */
const subjectsOf = (all: Record<string, Subject>, classId: string | null) =>
  Object.values(all)
    .filter((x) => x.classId === classId)
    .sort((a, b) => a.sortOrder - b.sortOrder);

const slotAt = (slots: TimetableSlot[], dow: DayOfWeek, period: number) =>
  slots.find((s) => s.dayOfWeek === dow && s.periodNumber === period) ?? null;

type Weekend = Pick<TimetableSettings, 'includeSaturday' | 'includeSunday'>;

const weekendOf = (settings?: TimetableSettings): Weekend => ({
  includeSaturday: !!settings?.includeSaturday,
  includeSunday: !!settings?.includeSunday,
});

/** The tallest a day row grows to fill the window (a 1080p screen fills; taller ones stop). */
const ROW_MAX = 180;

const subjectStyle = (subject?: Subject): CSSProperties | undefined =>
  subject ? ({ '--subject': `var(--subject-${subject.color})` } as CSSProperties) : undefined;

type PeriodOf = Extract<DayRow, { kind: 'period' }>;

/**
 * Phones: one weekday's periods. The periods between breaks share a card, so the morning and the
 * afternoon are two cards with the lunch between them. It fades in on a day change.
 */
function DayList({
  rows,
  subjects,
  due,
  nowPeriod,
  dayName,
  onEdit,
  onDue,
}: {
  rows: DayRow[];
  subjects: Record<string, Subject>;
  due: (subjectId: string) => FeedItem[];
  nowPeriod: number | null;
  /** For the edit buttons' names ("Period 5, Tuesday"). */
  dayName: string;
  onEdit?: (period: number) => void;
  onDue: (period: number, subjectId: string) => void;
}) {
  const t = useTranslations('schedule');
  const { range } = useFormat();
  const parts: (PeriodOf[] | DayRow)[] = [];
  for (const row of rows) {
    const last = parts[parts.length - 1];
    if (row.kind === 'break' || row.lunch) parts.push(row);
    else if (Array.isArray(last)) last.push(row);
    else parts.push([row]);
  }
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={spring.soft}
      className="flex flex-col"
    >
      {parts.map((part) => {
        if (Array.isArray(part))
          return (
            <ol
              key={part[0]!.period.periodNumber}
              className="overflow-hidden rounded-card border border-card-border bg-surface shadow-card"
            >
              {part.map((row) => (
                <PeriodRow
                  key={row.period.periodNumber}
                  row={row}
                  subject={row.slot ? subjects[row.slot.subjectId] : undefined}
                  dueCount={row.slot ? due(row.slot.subjectId).length : 0}
                  isNow={row.period.periodNumber === nowPeriod}
                  dayName={dayName}
                  onEdit={onEdit && (() => onEdit(row.period.periodNumber))}
                  onDue={() => row.slot && onDue(row.period.periodNumber, row.slot.subjectId)}
                />
              ))}
            </ol>
          );
        // A break between bells, or the day's lunch period (which can be edited).
        const [lunch, start, end] =
          part.kind === 'period'
            ? [part.period, part.period.start, part.period.end]
            : [null, part.start, part.end];
        const label = (
          <>
            <span className="h-px flex-1 bg-line" />
            <span>
              <span className="font-semibold">
                {lunch
                  ? t('periodRoom', { n: lunch.periodNumber, room: t('lunch') })
                  : part.lunch
                    ? t('lunch')
                    : t('break')}
              </span>{' '}
              <span className="tabular-nums">
                {range(`2000-01-03T${start}:00`, `2000-01-03T${end}:00`)}
              </span>
            </span>
            <span className="h-px flex-1 bg-line" />
          </>
        );
        const line = 'flex w-full items-center gap-3 px-1 py-3 text-caption text-text-2';
        return lunch && onEdit ? (
          <button
            key={`b${start}`}
            type="button"
            onClick={() => onEdit(lunch.periodNumber)}
            aria-label={t('slot.title', { n: lunch.periodNumber, day: dayName })}
            aria-haspopup="dialog"
            className={cx(line, 'min-h-11 cursor-pointer rounded-field active:bg-surface-2')}
          >
            {label}
          </button>
        ) : (
          <p key={`b${start}`} className={line}>
            {label}
          </p>
        );
      })}
    </motion.div>
  );
}

/** One period on a phone: start and end, the subject, "Period n, room", Now and the due count. */
function PeriodRow({
  row,
  subject,
  dueCount,
  isNow,
  dayName,
  onEdit,
  onDue,
}: {
  row: PeriodOf;
  subject?: Subject;
  dueCount: number;
  isNow: boolean;
  dayName: string;
  onEdit?: () => void;
  onDue: () => void;
}) {
  const t = useTranslations('schedule');
  const { clock } = useFormat();
  const n = row.period.periodNumber;
  const content = (
    <>
      <span className="flex w-16 shrink-0 flex-col text-caption whitespace-nowrap text-text-2 tabular-nums">
        <span className="font-medium text-ink">{clock(row.period.start)}</span>
        {clock(row.period.end)}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span
          className={cx(
            'truncate text-body font-medium',
            subject ? 'text-(--subject)' : 'text-text-2',
          )}
        >
          {subject?.name ?? t('free')}
        </span>
        <span className="truncate text-small text-text-2">
          {row.slot?.roomNumber
            ? t('periodRoom', { n, room: row.slot.roomNumber })
            : t('period', { n })}
        </span>
      </span>
      {isNow && (
        <span className="shrink-0 rounded-full bg-accent-fill px-2.25 py-0.5 text-caption font-semibold text-accent-fg">
          {t('now')}
        </span>
      )}
      {dueCount > 0 && (
        <span className="shrink-0 rounded-full bg-accent-soft px-2.25 py-0.5 text-caption font-semibold text-accent">
          {t('due', { count: dueCount })}
        </span>
      )}
    </>
  );
  const line = 'flex min-h-16 w-full items-center gap-3 px-4 py-2.5 text-left';
  return (
    <li
      style={subjectStyle(subject)}
      aria-current={isNow ? 'time' : undefined}
      className={cx(
        'border-line not-first:border-t',
        // The period now: the same ring as in the week grid.
        isNow && 'outline-2 -outline-offset-2 outline-neon/55',
      )}
    >
      {onEdit ? (
        <button
          type="button"
          onClick={onEdit}
          aria-label={t('slot.title', { n, day: dayName })}
          aria-haspopup="dialog"
          className={cx(line, 'cursor-pointer active:bg-surface-2')}
        >
          {content}
        </button>
      ) : dueCount > 0 ? (
        // Named by its content: the subject, the period and room, "2 due".
        <button
          type="button"
          onClick={onDue}
          aria-haspopup="dialog"
          className={cx(line, 'cursor-pointer active:bg-surface-2')}
        >
          {content}
        </button>
      ) : (
        <div className={line}>{content}</div>
      )}
    </li>
  );
}

/**
 * The week as a table: days down the side, periods across with their start times, breaks as narrow
 * columns. Compact when the full week doesn't fit its card (short names, no AM/PM). If even that
 * doesn't fit, it scrolls sideways inside its card with the day names pinned. Rows fill the
 * window's height, up to ROW_MAX each.
 */
function WeekTable({
  week,
  today,
  bells,
  slots,
  subjects,
  due,
  nowPeriod,
  lunch,
  startOn,
  editMode,
  onEdit,
  onDue,
}: {
  week: string[];
  today: string;
  bells: BellPeriod[];
  slots: TimetableSlot[];
  subjects: Record<string, Subject>;
  due: (key: string, subjectId: string) => FeedItem[];
  nowPeriod: number | null;
  lunch?: Partial<Record<DayOfWeek, number>>;
  /** A period's own start on a short day, shown in its cell; undefined when the header's is right. */
  startOn?: (key: string, period: number) => string | undefined;
  editMode: boolean;
  onEdit: (key: string, period: number) => void;
  onDue: (key: string, period: number, subjectId: string) => void;
}) {
  const t = useTranslations('schedule');
  const { date, clock } = useFormat();
  const cols = dayRows(bells, [], 1);
  const periods = cols.filter((c) => c.kind === 'period').length;
  const breaks = cols.length - periods;
  const scroller = useRef<HTMLDivElement>(null);
  // The card's width, measured before paint: full when the whole week fits, else compact (9
  // slots fit compact from 768px; 10 from about 1050px, and in full at 1440px).
  const [boxW, setBoxW] = useState(0);
  useLayoutEffect(() => {
    const box = scroller.current;
    if (!box) return;
    setBoxW(box.clientWidth);
    const ro = new ResizeObserver(() => setBoxW(box.clientWidth));
    ro.observe(box);
    return () => ro.disconnect();
  }, []);
  const compact = boxW < 120 + periods * 108 + breaks * 40;
  const start = (hhmm: string) => (compact ? clock(hhmm).replace(/\s?[AP]M$/i, '') : clock(hhmm));
  // Compact periods leave a name like "Geography" a whole line (13px).
  const dayW = compact ? 46 : 120;
  const breakW = compact ? 28 : 40;
  const minWidth = dayW + periods * (compact ? 74 : 108) + breaks * breakW;
  const head = useRef<HTMLTableSectionElement>(null);
  const [rowH, setRowH] = useState<number>();
  useLayoutEffect(() => {
    const box = scroller.current;
    if (!box) return;
    const fit = () => {
      // Around the rows: the header row, the card's border and any sideways scrollbar.
      const chrome = (head.current?.offsetHeight ?? 0) + box.offsetHeight - box.clientHeight;
      const free = roomBelow(box) - chrome;
      setRowH(Math.max(0, Math.min(ROW_MAX, Math.floor(free / week.length))));
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [week.length, editMode, compact]);
  // Open on the period now: on a phone the grid is wider than the screen.
  useEffect(() => {
    const box = scroller.current;
    const cell = box?.querySelector<HTMLElement>('td[aria-current="time"]');
    if (!box || !cell) return;
    box.scrollLeft = cell.offsetLeft - dayW - (box.clientWidth - dayW - cell.offsetWidth) / 2;
  }, [dayW]);
  // Compact: 2px sides, so a 74px period holds "Geography" (70px in the Thai app's 14px) and
  // "พักกลางวัน" on one line; wider periods would make 1024px laptops scroll sideways.
  const cell = compact ? 'px-0.5' : 'px-3';
  // A tappable cell (edit, or its due work) reaches the cell's edges: its padding, as a button.
  // min-h, and names that never shrink: Firefox resolves the % against the cell's 1px (h-px), which
  // left every slot looking empty.
  const hit = cx(
    '-my-1 flex min-h-[calc(100%+8px)] cursor-pointer flex-col rounded-chip py-1 text-left hover:bg-surface-2',
    compact ? '-mx-0.5 w-[calc(100%+4px)] px-0.5' : '-mx-1 w-[calc(100%+8px)] px-1',
  );
  // The pinned day column: a hairline and a soft shadow on its right edge, so the periods read as
  // sliding under it.
  const pinned =
    'sticky left-0 z-1 shadow-[inset_-1px_0_0_var(--line),6px_0_10px_-8px_rgb(15_23_41/0.25)]';
  return (
    // A keyboard-focusable region, since it can scroll sideways. `relative`: the cells' sr-only
    // labels are absolutely positioned; without a containing block here they'd sit outside the
    // scroller and widen the page (a phone then zooms the whole page out).
    <div
      ref={scroller}
      role="region"
      aria-label={t('timetableTitle')}
      tabIndex={0}
      className="relative overflow-x-auto rounded-card border border-card-border bg-surface shadow-card"
    >
      <table className="w-full table-fixed border-collapse text-left" style={{ minWidth }}>
        <colgroup>
          <col style={{ width: dayW }} />
          {cols.map((c) =>
            c.kind === 'break' ? (
              <col key={`b${c.start}`} style={{ width: breakW }} />
            ) : (
              <col key={c.period.periodNumber} />
            ),
          )}
        </colgroup>
        <thead ref={head}>
          <tr className="border-b border-line">
            <th scope="col" className={cx(pinned, 'bg-surface')}>
              <span className="sr-only">{t('dayCol')}</span>
            </th>
            {cols.map((c) =>
              c.kind === 'break' ? (
                <th key={`b${c.start}`} scope="col">
                  <span className="sr-only">{c.lunch ? t('lunch') : t('break')}</span>
                </th>
              ) : (
                <th
                  key={c.period.periodNumber}
                  scope="col"
                  className={cx(cell, 'py-2.5 font-normal', compact && 'text-center')}
                >
                  {compact ? (
                    <>
                      <span className="sr-only">{t('period', { n: c.period.periodNumber })}</span>
                      <span aria-hidden className="block text-small font-semibold">
                        {c.period.periodNumber}
                      </span>
                    </>
                  ) : (
                    <span className="block text-small font-medium">
                      {t('period', { n: c.period.periodNumber })}
                    </span>
                  )}
                  <span className="block text-caption text-text-2 tabular-nums">
                    {start(c.period.start)}
                  </span>
                </th>
              ),
            )}
          </tr>
        </thead>
        <tbody>
          {week.map((key, r) => {
            const isToday = key === today;
            return (
              // A row's height is a floor: content taller than it still fits.
              <tr key={key} style={{ height: rowH }} className="border-b border-line last:border-0">
                <th
                  scope="row"
                  aria-current={isToday ? 'date' : undefined}
                  className={cx(
                    pinned,
                    'py-2 align-top font-medium',
                    compact ? 'px-2 text-caption' : 'px-4 text-small',
                    isToday ? 'bg-accent-soft text-accent' : 'bg-surface text-text-2',
                  )}
                >
                  {date(`${key}T12:00:00`, compact ? 'weekdayCompact' : 'weekdayLong')}
                </th>
                {cols.map((c) => {
                  // A break is one tall cell down every day, its name running vertically.
                  if (c.kind === 'break')
                    return r === 0 ? (
                      <td
                        key={`b${c.start}`}
                        rowSpan={week.length}
                        aria-hidden
                        className="bg-surface-2 p-0 text-center align-middle text-caption text-text-2"
                      >
                        <span className="inline-block py-2 [writing-mode:vertical-rl]">
                          {c.lunch ? t('lunch') : t('break')}
                        </span>
                      </td>
                    ) : null;
                  const period = c.period.periodNumber;
                  // The day's lunch: its own quiet cell (it can sit in a different period each day).
                  const isLunch = lunch?.[dowOf(key)] === period;
                  const slot = isLunch
                    ? undefined
                    : slots.find((s) => s.dayOfWeek === dowOf(key) && s.periodNumber === period);
                  const subject = slot ? subjects[slot.subjectId] : undefined;
                  const n = slot ? due(key, slot.subjectId).length : 0;
                  const isNow = isToday && period === nowPeriod;
                  const own = startOn?.(key, period);
                  const time = own && (
                    <span className="block shrink-0 text-caption leading-4 font-normal text-text-2 tabular-nums">
                      {start(own)}
                    </span>
                  );
                  const inner = isLunch ? (
                    <span className="block text-caption font-medium text-text-2">
                      {time}
                      {t('lunch')}
                    </span>
                  ) : compact ? (
                    <span className="flex h-full grow flex-col">
                      {time}
                      <span
                        className={cx(
                          'line-clamp-2 shrink-0 text-caption leading-4 font-medium break-words hyphens-auto',
                          subject ? 'text-(--subject)' : 'text-text-2',
                        )}
                        // A Latin name hyphenates as English even in the Thai app ("Chem-istry").
                        lang={subject && /^[\x20-\x7E]+$/.test(subject.name) ? 'en' : undefined}
                      >
                        {subject?.name ?? t('free')}
                      </span>
                      {slot?.roomNumber && (
                        <span className="mt-0.5 block shrink-0 truncate text-caption leading-4 text-text-2">
                          {slot.roomNumber}
                        </span>
                      )}
                      {isNow && <span className="sr-only">{t('now')}</span>}
                      {n > 0 && (
                        <span className="mt-auto inline-flex min-w-5 justify-center self-start rounded-full bg-accent-soft px-1.5 text-caption leading-5 font-semibold text-accent">
                          <span aria-hidden>{n}</span>
                          <span className="sr-only">{t('due', { count: n })}</span>
                        </span>
                      )}
                    </span>
                  ) : (
                    <span className="flex h-full grow flex-col">
                      {time}
                      <span
                        className={cx(
                          'line-clamp-2 shrink-0 text-body font-medium break-words',
                          subject ? 'text-(--subject)' : 'text-text-2',
                        )}
                      >
                        {subject?.name ?? t('free')}
                      </span>
                      {slot?.roomNumber && (
                        <span className="shrink-0 truncate text-small text-text-2">
                          {slot.roomNumber}
                        </span>
                      )}
                      {(isNow || n > 0) && (
                        <span className="mt-auto flex flex-wrap gap-1.5 pt-2 text-caption">
                          {isNow && (
                            <span className="rounded-full bg-accent-fill px-1.75 font-semibold text-accent-fg">
                              {t('now')}
                            </span>
                          )}
                          {n > 0 && (
                            <span className="rounded-full bg-accent-soft px-1.75 font-semibold text-accent">
                              {t('due', { count: n })}
                            </span>
                          )}
                        </span>
                      )}
                    </span>
                  );
                  return (
                    <td
                      key={period}
                      style={subjectStyle(subject)}
                      aria-current={isNow ? 'time' : undefined}
                      className={cx(
                        cell,
                        // h-px: the cell stretches to its row anyway, and it gives the content's
                        // h-full a height to fill (the badges sit at the cell's foot).
                        'h-px py-2 align-top',
                        // Today's row: a tint light enough that every subject color keeps AA
                        // (4.6:1 at worst).
                        isLunch ? 'bg-surface-2' : isToday && 'bg-accent-soft/25',
                        isNow && 'outline-2 -outline-offset-2 outline-neon/55',
                      )}
                    >
                      {editMode ? (
                        <button
                          type="button"
                          onClick={() => onEdit(key, period)}
                          aria-label={t('slot.title', {
                            n: period,
                            day: date(`${key}T12:00:00`, 'weekdayLong'),
                          })}
                          aria-haspopup="dialog"
                          className={hit}
                        >
                          {inner}
                        </button>
                      ) : slot && n > 0 ? (
                        // Named by its content (subject, room, "2 due"); the row header gives the day.
                        <button
                          type="button"
                          onClick={() => onDue(key, period, slot.subjectId)}
                          aria-haspopup="dialog"
                          className={hit}
                        >
                          {inner}
                        </button>
                      ) : (
                        inner
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Edit one period of one day: subject and room, or a free period. */
function SlotSheet({
  subjects,
  dayLabel,
  period,
  isLunch,
  slot,
  onSave,
  onClose,
}: {
  subjects: Subject[];
  dayLabel: string;
  period: number;
  isLunch: boolean;
  slot: TimetableSlot | null;
  onSave: (slot: { subjectId: string; roomNumber?: string } | 'lunch' | null) => void;
  onClose: () => void;
}) {
  const t = useTranslations('schedule');
  // '' free, 'lunch' the day's lunch (one a day: choosing it here moves it), or a subject id.
  const [subjectId, setSubjectId] = useState(isLunch ? 'lunch' : (slot?.subjectId ?? ''));
  const [room, setRoom] = useState(slot?.roomNumber ?? '');
  const save = () => {
    onSave(subjectId === 'lunch' ? 'lunch' : subjectId ? { subjectId, roomNumber: room } : null);
    onClose();
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title={t('slot.title', { n: period, day: dayLabel })}
      footer={
        <Button size="lg" block onClick={save}>
          {t('slot.save')}
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <label className="flex flex-col gap-1.5 text-small font-medium">
          {t('slot.subject')}
          <select
            value={subjectId}
            onChange={(e) => setSubjectId(e.target.value)}
            className="h-12 w-full min-w-0 rounded-field border border-field-border bg-surface px-3 text-body font-normal"
          >
            <option value="">{t('free')}</option>
            <option value="lunch">{t('lunch')}</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-small font-medium">
          {t('slot.room')}
          <Input
            value={room}
            onChange={(e) => setRoom(e.target.value)}
            disabled={!subjectId || subjectId === 'lunch'}
            placeholder={t('slot.roomPlaceholder')}
          />
        </label>
      </div>
    </Sheet>
  );
}

/** The dates with short periods: add one, or take one off the list. Each change saves at once. */
function ShortDaysSheet({
  today,
  settings,
  onSave,
  onClose,
}: {
  today: string;
  settings?: TimetableSettings;
  onSave: (days: string[]) => void;
  onClose: () => void;
}) {
  const t = useTranslations('schedule');
  const { date } = useFormat();
  // Past days aren't listed, but they're kept: this week's timetable and the Calendar still show them.
  const all = settings?.shortDays ?? [];
  const days = all.filter((d) => d >= today);
  const school = schoolDays(settings);
  const [picked, setPicked] = useState(
    () => schoolWeek(today, school).find((d) => d >= today && !days.includes(d)) ?? today,
  );
  const noSchool = !!picked && !school.includes(dowOf(picked));
  const canAdd =
    picked >= today && !noSchool && !days.includes(picked) && days.length < MAX_SHORT_DAYS;
  return (
    <Sheet
      open
      onClose={onClose}
      title={t('short.open')}
      footer={
        <Button
          size="lg"
          block
          disabled={!canAdd}
          onClick={() => onSave([...all, picked].sort().slice(-MAX_SHORT_DAYS))}
        >
          {t('short.add')}
        </Button>
      }
    >
      <p className="text-body text-text-2">{t('short.hint', { from: SLOT, to: SHORT_SLOT })}</p>
      <label className="mt-4 flex flex-col gap-1.5 text-small font-medium">
        {t('short.date')}
        <DateInput
          value={picked}
          min={today}
          onChange={(e) => setPicked(e.target.value)}
          className="font-normal"
        />
      </label>
      {noSchool && <p className="mt-1.5 text-small text-text-2">{t('short.noSchool')}</p>}
      {days.length > 0 && (
        <ul className="mt-4 divide-y divide-line rounded-card border border-card-border bg-surface shadow-card">
          {days.map((d) => {
            const name = date(`${d}T12:00:00`, 'fullDate');
            return (
              <li key={d} className="flex items-center gap-2 py-1 pr-1 pl-4">
                <span className="min-w-0 flex-1 text-body">{name}</span>
                <button
                  type="button"
                  onClick={() => onSave(all.filter((x) => x !== d))}
                  aria-label={t('short.remove', { date: name })}
                  className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-field text-text-2 active:bg-surface-2"
                >
                  <CloseIcon size={18} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Sheet>
  );
}

/** Bell times, and whether Saturday and Sunday are school days. Overlaps are blocked. */
function BellSheet({
  classId,
  bells: initial,
  weekend: initialWeekend,
  onSave,
  onClose,
}: {
  classId: string;
  bells: BellPeriod[];
  weekend: Weekend;
  onSave: (bells: BellPeriod[], weekend: Weekend) => void;
  onClose: () => void;
}) {
  const t = useTranslations('schedule');
  const [bells, setBells] = useState(() =>
    [...initial].sort((a, b) => a.periodNumber - b.periodNumber),
  );
  const [weekend, setWeekend] = useState(initialWeekend);
  const errors = validateBells(bells);
  const update = (n: number, patch: Partial<BellPeriod>) =>
    setBells((list) => list.map((b) => (b.periodNumber === n ? { ...b, ...patch } : b)));
  const next = nextBell(bells, classId);
  const save = () => {
    onSave(bells, weekend);
    onClose();
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title={t('bells.title')}
      size="lg"
      footer={
        <Button size="lg" block onClick={save} disabled={errors.size > 0}>
          {t('bells.save')}
        </Button>
      }
    >
      <ol className="flex flex-col gap-2">
        {bells.map((b, i) => {
          const error = errors.get(b.periodNumber);
          return (
            <li
              key={b.periodNumber}
              className="rounded-card border border-card-border bg-surface p-3"
            >
              <div className="flex items-end gap-2">
                <span className="mb-3 w-16 shrink-0 text-small font-semibold">
                  {t('period', { n: b.periodNumber })}
                </span>
                <label className="flex min-w-0 flex-1 flex-col gap-1 text-caption text-text-2">
                  {t('bells.start')}
                  <Input
                    type="time"
                    value={b.start}
                    onChange={(e) => update(b.periodNumber, { start: e.target.value })}
                    invalid={!!error}
                  />
                </label>
                <label className="flex min-w-0 flex-1 flex-col gap-1 text-caption text-text-2">
                  {t('bells.end')}
                  <Input
                    type="time"
                    value={b.end}
                    onChange={(e) => update(b.periodNumber, { end: e.target.value })}
                    invalid={!!error}
                  />
                </label>
                {i === bells.length - 1 && bells.length > 1 ? (
                  <button
                    type="button"
                    onClick={() => setBells((list) => list.slice(0, -1))}
                    aria-label={t('bells.remove', { n: b.periodNumber })}
                    className="flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-field text-text-2 active:bg-surface-2"
                  >
                    <CloseIcon size={18} />
                  </button>
                ) : (
                  <span className="w-12 shrink-0" />
                )}
              </div>
              {error && <p className="mt-1.5 text-small text-danger">{t(`bells.${error}`)}</p>}
            </li>
          );
        })}
      </ol>
      {next ? (
        <Button
          variant="ghost"
          onClick={() => setBells((list) => [...list, next])}
          className="mt-2"
        >
          <PlusIcon size={18} />
          {t('bells.add')}
        </Button>
      ) : (
        <p className="mt-2 px-1 py-3 text-small text-text-2">{t('bells.max', { n: MAX_PERIOD })}</p>
      )}
      <div className="mt-3 overflow-hidden rounded-card border border-card-border bg-surface shadow-card">
        {(['includeSaturday', 'includeSunday'] as const).map((k) => (
          <label
            key={k}
            className="flex min-h-13 items-center justify-between gap-3 border-line px-4 not-first:border-t text-body"
          >
            {t(`bells.${k}`)}
            <Switch checked={weekend[k]} onChange={(v) => setWeekend((w) => ({ ...w, [k]: v }))} />
          </label>
        ))}
      </div>
    </Sheet>
  );
}

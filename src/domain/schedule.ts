// Schedule: the month grid, school days, and a day's periods with breaks.
import { addDays, endOfMonth, format, startOfMonth, startOfWeek } from 'date-fns';
import { dayKey, weekdayOf } from './dates';
import type {
  BellPeriod,
  DayOfWeek,
  FeedItem,
  ID,
  TimetableSettings,
  TimetableSlot,
} from './types';

/** Weeks (Monday first) covering the month of `anchor` (`yyyy-MM-dd`), as day keys. */
export function monthGrid(anchor: string): string[][] {
  const first = startOfMonth(new Date(`${anchor}T12:00:00`));
  const last = endOfMonth(first);
  const weeks: string[][] = [];
  for (let d = startOfWeek(first, { weekStartsOn: 1 }); d <= last; d = addDays(d, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, i) => format(addDays(d, i), 'yyyy-MM-dd')));
  }
  return weeks;
}

/** `yyyy-MM` of a day key; months are compared and stepped as keys, never Dates. */
export const monthOf = (key: string): string => key.slice(0, 7);

/** The first day of the month `delta` months from `key`'s month. */
export function shiftMonth(key: string, delta: number): string {
  const d = new Date(`${monthOf(key)}-01T12:00:00`);
  d.setMonth(d.getMonth() + delta);
  return format(d, 'yyyy-MM-dd');
}

/** Feed items by the local day of their effective due date. */
export function itemsByDay(items: FeedItem[]): Map<string, FeedItem[]> {
  const days = new Map<string, FeedItem[]>();
  for (const i of items) {
    if (!i.effectiveDue) continue;
    const key = dayKey(i.effectiveDue);
    days.set(key, [...(days.get(key) ?? []), i]);
  }
  return days;
}

/** The class's school days, Monday first: Mon–Fri plus Saturday/Sunday when enabled. */
export function schoolDays(
  settings?: Pick<TimetableSettings, 'includeSaturday' | 'includeSunday'>,
): DayOfWeek[] {
  return [
    1,
    2,
    3,
    4,
    5,
    ...(settings?.includeSaturday ? [6] : []),
    ...(settings?.includeSunday ? [0] : []),
  ] as DayOfWeek[];
}

/** The school week to show: this week's school days, or next week's once they have all passed. */
export function schoolWeek(todayKey: string, days: DayOfWeek[]): string[] {
  const monday = startOfWeek(new Date(`${todayKey}T12:00:00`), { weekStartsOn: 1 });
  const week = (start: Date) =>
    days.map((dow) => format(addDays(start, (dow + 6) % 7), 'yyyy-MM-dd'));
  const thisWeek = week(monday);
  return thisWeek.some((k) => k >= todayKey) ? thisWeek : week(addDays(monday, 7));
}

/** Minutes from midnight of a "HH:mm" time. */
export const minutes = (hhmm: string): number => {
  const [h, m] = hhmm.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};

export type DayRow =
  /** `lunch`: this period is the day's lunch (it can differ between days), so it has no subject. */
  | { kind: 'period'; period: BellPeriod; slot: TimetableSlot | null; lunch?: true }
  /** A gap between periods; `lunch` when it's 30 minutes or longer. */
  | { kind: 'break'; start: string; end: string; lunch: boolean };

/**
 * One day's rows in bell order: periods (with their slot, if any, or marked as the day's
 * `lunch` period) and the breaks between them.
 */
export function dayRows(
  bells: BellPeriod[],
  slots: TimetableSlot[],
  dow: number,
  lunch?: number,
): DayRow[] {
  const sorted = [...bells].sort((a, b) => minutes(a.start) - minutes(b.start));
  const rows: DayRow[] = [];
  sorted.forEach((period, i) => {
    const prev = sorted[i - 1];
    if (prev && minutes(period.start) > minutes(prev.end)) {
      const gap = minutes(period.start) - minutes(prev.end);
      rows.push({ kind: 'break', start: prev.end, end: period.start, lunch: gap >= 30 });
    }
    if (period.periodNumber === lunch) {
      rows.push({ kind: 'period', period, slot: null, lunch: true });
      return;
    }
    const slot =
      slots.find((s) => s.dayOfWeek === dow && s.periodNumber === period.periodNumber) ?? null;
    rows.push({ kind: 'period', period, slot });
  });
  return rows;
}

/** The school day on weekday `dow`, first bell to last, in minutes; null when it's not a school day. */
export function schoolSpan(
  bells: BellPeriod[],
  dow: DayOfWeek,
  settings?: Pick<TimetableSettings, 'includeSaturday' | 'includeSunday'>,
): { start: number; end: number } | null {
  if (!bells.length || !schoolDays(settings).includes(dow)) return null;
  return {
    start: Math.min(...bells.map((b) => minutes(b.start))),
    end: Math.max(...bells.map((b) => minutes(b.end))),
  };
}

/** The period "now" falls in (the glowing Now card), or null outside school hours. */
export function currentPeriod(bells: BellPeriod[], now: Date): number | null {
  const t = now.getHours() * 60 + now.getMinutes();
  return bells.find((b) => t >= minutes(b.start) && t < minutes(b.end))?.periodNumber ?? null;
}

export type BellError = 'endBeforeStart' | 'overlap';

/** Each period ends after it starts, and periods never overlap. Keyed by period number. */
export function validateBells(bells: BellPeriod[]): Map<number, BellError> {
  const errors = new Map<number, BellError>();
  const sorted = [...bells].sort((a, b) => minutes(a.start) - minutes(b.start));
  sorted.forEach((b, i) => {
    if (minutes(b.end) <= minutes(b.start)) errors.set(b.periodNumber, 'endBeforeStart');
    const prev = sorted[i - 1];
    if (prev && minutes(b.start) < minutes(prev.end) && !errors.has(b.periodNumber))
      errors.set(b.periodNumber, 'overlap');
  });
  return errors;
}

// The school day: 50-minute periods from 08:30, one of them lunch (which one differs by day:
// TimetableSettings.lunch), 9 by default and never more than 10.
export const MAX_PERIOD = 10;
export const SLOT = 50;
/** A period's length on a short day, such as a day with a school event. */
export const SHORT_SLOT = 40;
/** The most short days a class keeps (the database refuses more); the oldest go first. */
export const MAX_SHORT_DAYS = 60;

/** "HH:mm" of minutes from midnight. */
export const clockOf = (min: number): string =>
  `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/** "Add a period": 50 minutes after the last one; null once period 10 exists. */
export function nextBell(bells: BellPeriod[], classId: string): BellPeriod | null {
  const last = bells.reduce<BellPeriod | undefined>(
    (a, b) => (a && a.periodNumber > b.periodNumber ? a : b),
    undefined,
  );
  const n = (last?.periodNumber ?? 0) + 1;
  const start = last ? minutes(last.end) : 8 * 60 + 30;
  if (n > MAX_PERIOD) return null;
  return { classId, periodNumber: n, start: clockOf(start), end: clockOf(start + SLOT) };
}

const lengthOf = (b: BellPeriod) => minutes(b.end) - minutes(b.start);

/** Whether there's a 50-minute period to shorten. */
export const canShorten = (bells: BellPeriod[]): boolean => bells.some((b) => lengthOf(b) === SLOT);

/** Whether the class runs short periods on date `key` (`yyyy-MM-dd`). */
export const isShortDay = (
  bells: BellPeriod[],
  key: string,
  settings?: Pick<TimetableSettings, 'shortDays'>,
): boolean => !!settings?.shortDays?.includes(key) && canShorten(bells);

/**
 * The bells on date `key`. On a short day, 50-minute periods run 40: the first bell and the breaks
 * stay as they are, later periods move up, and periods of any other length keep it.
 */
export function bellsOn(
  bells: BellPeriod[],
  key: string,
  settings?: Pick<TimetableSettings, 'shortDays'>,
): BellPeriod[] {
  if (!isShortDay(bells, key, settings)) return bells;
  let saved = 0;
  return [...bells]
    .sort((a, b) => minutes(a.start) - minutes(b.start))
    .map((b) => {
      const start = clockOf(minutes(b.start) - saved);
      if (lengthOf(b) === SLOT) saved += SLOT - SHORT_SLOT;
      return { ...b, start, end: clockOf(minutes(b.end) - saved) };
    });
}

/** Weekday of a day key, for looking up timetable slots. */
export const dowOf = (key: string): DayOfWeek => weekdayOf(key) as DayOfWeek;

/** One class's slots, bells and weekend/lunch settings: what a timetable save sends. */
export interface ClassTimetable {
  slots: TimetableSlot[];
  bells: BellPeriod[];
  settings: TimetableSettings;
}

/**
 * The timetable with one cell changed: a subject and room, `'lunch'`, or `null` (free). One
 * lunch a day: marking a cell moves the day's lunch there; anything else clears it. `id` names a
 * new slot (an existing one keeps its id).
 */
export function withSlot(
  tt: ClassTimetable,
  dow: DayOfWeek,
  period: number,
  slot: { subjectId: ID; roomNumber?: string } | 'lunch' | null,
  id: ID,
): ClassTimetable {
  const here = (x: TimetableSlot) => x.dayOfWeek === dow && x.periodNumber === period;
  const lunch = { ...tt.settings.lunch };
  if (slot === 'lunch') lunch[dow] = period;
  else if (lunch[dow] === period) delete lunch[dow];
  const rest = tt.slots.filter((x) => !here(x));
  const room = slot && slot !== 'lunch' ? slot.roomNumber?.trim() : undefined;
  return {
    ...tt,
    slots:
      slot && slot !== 'lunch'
        ? [
            ...rest,
            {
              id: tt.slots.find(here)?.id ?? id,
              classId: tt.settings.classId,
              dayOfWeek: dow,
              periodNumber: period,
              subjectId: slot.subjectId,
              ...(room ? { roomNumber: room } : {}),
            },
          ]
        : rest,
    settings: { ...tt.settings, lunch },
  };
}

/** New bell times and weekend days; slots of removed periods and days go too. */
export function withBells(
  tt: ClassTimetable,
  bells: BellPeriod[],
  weekend: Pick<TimetableSettings, 'includeSaturday' | 'includeSunday'>,
): ClassTimetable {
  const { classId } = tt.settings;
  const periods = new Set(bells.map((b) => b.periodNumber));
  const days = new Set<number>([1, 2, 3, 4, 5]);
  if (weekend.includeSaturday) days.add(6);
  if (weekend.includeSunday) days.add(0);
  return {
    slots: tt.slots.filter((x) => periods.has(x.periodNumber) && days.has(x.dayOfWeek)),
    bells: bells.map((b) => ({ ...b, classId })),
    settings: { ...tt.settings, ...weekend },
  };
}

// Date math in the device time zone (stored as UTC, shown local). Formatting lives in format.ts.
import { addDays, differenceInCalendarDays, format, startOfDay } from 'date-fns';
import type { ISODate } from './types';

export type DateInput = Date | ISODate;

const toDate = (d: DateInput): Date => (typeof d === 'string' ? new Date(d) : d);

/** Local calendar day as `yyyy-MM-dd`. */
export const dayKey = (d: DateInput): string => format(toDate(d), 'yyyy-MM-dd');

/** Same local calendar day (both empty counts as the same). */
export const sameDay = (a: DateInput | null, b: DateInput | null): boolean =>
  a === b || (a !== null && b !== null && dayKey(a) === dayKey(b));

/** Calendar days from `now`'s day to `d`'s day: 0 today, 1 tomorrow, −1 yesterday. */
export const dayDiff = (d: DateInput, now: Date): number =>
  differenceInCalendarDays(toDate(d), now);

/** `yyyy-MM-dd` of the day `offset` days from `now`. */
export const dayKeyFrom = (now: Date, offset: number): string =>
  dayKey(addDays(startOfDay(now), offset));

/** Local weekday of a `yyyy-MM-dd` key, 0 = Sunday. */
export const weekdayOf = (key: string): number => new Date(`${key}T12:00:00`).getDay();

// ── <input type="date|time"> values (local time; not display text) ─────────

export const toInputDate = (iso: ISODate): string => format(new Date(iso), 'yyyy-MM-dd');
export const toInputTime = (iso: ISODate): string => format(new Date(iso), 'HH:mm');

/** Local date (and optional time) from form inputs, as ISO UTC. No time means all day, at local midnight. */
export function fromInputs(date: string, time: string): { due: ISODate; allDay: boolean } {
  return { due: new Date(`${date}T${time || '00:00'}`).toISOString(), allDay: !time };
}

// All user-facing date and time text goes through here.
// English puts the day before the month ("Wed 23 Sep", "Wednesday 23 September") with en-US
// names and times ("Sep", "3:30 PM"): en-GB would print "Sept" and a 24h clock, so en-US
// parts are reordered instead.
// Both languages use the Buddhist or Gregorian calendar, with Western digits.
import type { DateInput } from './dates';
import type { AppLocale } from './types';

export interface FormatOptions {
  locale: AppLocale;
  /** null/undefined = locale default: Buddhist Era in Thai, Gregorian in English. */
  yearFormat?: 'buddhist' | 'gregorian' | null;
  /** null/undefined = locale default: 24h in Thai, 12h in English. */
  timeFormat?: '12h' | '24h' | null;
  /** IANA zone; defaults to the device zone. Server code (ics, reminders) passes one explicitly. */
  timeZone?: string;
}

export type DateStyle =
  | 'weekday' // Wed · พฤหัส
  | 'weekdayCompact' // Wed · พฤ  (workload strip columns)
  | 'weekdayLong' // Wednesday · วันพุธ
  | 'weekdayDate' // Wed 23 Sep · พ. 23 ก.ย.
  | 'date' // 23 Sep · 23 ก.ย.
  | 'dateYear' // 23 Sep 2026 · 23 ก.ย. 2569
  | 'fullDate' // Wednesday 23 September · วันพุธที่ 23 กันยายน
  | 'stripDay' // Thu 24 · พฤ 24  (week strip cells: weekday first, then the date)
  | 'dayOfMonth' // 24
  | 'bandTitle' // Wednesday 23 September · พ. 23 ก.ย.  (one-line band title)
  | 'monthYear' // September 2026 · กันยายน 2569
  | 'time'; // 3:30 PM · 15:30

const STYLES: Record<
  Exclude<DateStyle, 'time' | 'weekdayCompact' | 'bandTitle' | 'stripDay'>,
  Intl.DateTimeFormatOptions
> = {
  weekday: { weekday: 'short' },
  weekdayLong: { weekday: 'long' },
  weekdayDate: { weekday: 'short', month: 'short', day: 'numeric' },
  date: { month: 'short', day: 'numeric' },
  dateYear: { month: 'short', day: 'numeric', year: 'numeric' },
  fullDate: { weekday: 'long', month: 'long', day: 'numeric' },
  monthYear: { month: 'long', year: 'numeric' },
  dayOfMonth: { day: 'numeric' },
};

function intlLocale({ locale, yearFormat }: FormatOptions): string {
  const ca =
    (yearFormat ?? (locale === 'th' ? 'buddhist' : 'gregorian')) === 'buddhist'
      ? 'buddhist'
      : 'gregory';
  return locale === 'th' ? `th-TH-u-ca-${ca}-nu-latn` : `en-US-u-ca-${ca}`;
}

function timeOptions({ locale, timeFormat }: FormatOptions): Intl.DateTimeFormatOptions {
  const h12 = (timeFormat ?? (locale === 'th' ? '24h' : '12h')) === '12h';
  return h12
    ? { hour: 'numeric', minute: '2-digit', hour12: true }
    : { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };
}

const cache = new Map<string, Intl.DateTimeFormat>();

function formatter(
  style: Exclude<DateStyle, 'stripDay'>,
  opts: FormatOptions,
): Intl.DateTimeFormat {
  const locale = intlLocale(opts);
  const options: Intl.DateTimeFormatOptions = {
    ...(style === 'time'
      ? timeOptions(opts)
      : style === 'weekdayCompact'
        ? ({ weekday: opts.locale === 'th' ? 'narrow' : 'short' } as const)
        : style === 'bandTitle'
          ? STYLES[opts.locale === 'th' ? 'weekdayDate' : 'fullDate']
          : STYLES[style]),
    ...(opts.timeZone ? { timeZone: opts.timeZone } : {}),
  };
  const key = `${locale}|${JSON.stringify(options)}`;
  let f = cache.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(locale, options);
    cache.set(key, f);
  }
  return f;
}

export function formatDate(d: DateInput, style: DateStyle, opts: FormatOptions): string {
  const date = typeof d === 'string' ? new Date(d) : d;
  // Composed, because en-US would print "24 Thu": the weekday always comes first in the strip.
  if (style === 'stripDay')
    return `${formatter('weekdayCompact', opts).format(date)} ${formatter('dayOfMonth', opts).format(date)}`;
  const f = formatter(style, opts);
  if (opts.locale !== 'th' && DAY_MONTH.has(style)) {
    const parts = f.formatToParts(date);
    const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value;
    return [part('weekday'), part('day'), part('month'), part('year')].filter(Boolean).join(' ');
  }
  return f.format(date);
}

/**
 * English styles with a day or a year: printed weekday, day, month, year (no commas, and no "BE"
 * after a Buddhist year).
 */
const DAY_MONTH: ReadonlySet<DateStyle> = new Set([
  'weekdayDate',
  'date',
  'dateYear',
  'fullDate',
  'bandTitle',
  'monthYear',
]);

/**
 * Event time range. UI copy joins the two times with a translated word ("9:00 AM to 12:00 PM";
 * UI copy has no dashes), passed as `join`; the default is the compact "09:00–12:00".
 */
export const formatTimeRange = (
  start: DateInput,
  end: DateInput,
  opts: FormatOptions,
  join: (start: string, end: string) => string = (s, e) => `${s}–${e}`,
): string => join(formatDate(start, 'time', opts), formatDate(end, 'time', opts));

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * "in 5 hours" / "2 hours ago" / "อีก 5 ชั่วโมง": the largest whole unit up to days. Under a
 * minute reads "now".
 */
export function formatRelative(d: DateInput, now: Date, opts: FormatOptions): string {
  const ms = (typeof d === 'string' ? new Date(d) : d).getTime() - now.getTime();
  const abs = Math.abs(ms);
  const [value, unit]: [number, Intl.RelativeTimeFormatUnit] =
    abs < MINUTE
      ? [0, 'second'] // "now"
      : abs < HOUR
        ? [Math.round(ms / MINUTE), 'minute']
        : abs < DAY
          ? [Math.round(ms / HOUR), 'hour']
          : [Math.round(ms / DAY), 'day'];
  return new Intl.RelativeTimeFormat(opts.locale === 'th' ? 'th' : 'en', {
    numeric: 'auto',
  }).format(value, unit);
}

/** "Mia Rodriguez" → "Mia R." (posted-by lines); titled names like "Ms. Alvarez" stay whole. */
export function shortName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length < 2 || parts[0]!.endsWith('.')) return fullName.trim();
  return `${parts[0]} ${parts[parts.length - 1]![0]}.`;
}

/**
 * Avatar initials: first and last word ("Alex Kim" → "AK"). A title is skipped when a full name
 * follows ("Ms. Wilai Suwan" → "WS") and kept otherwise ("Ms. Alvarez" → "MA").
 */
export function initials(fullName: string): string {
  const words = fullName.trim().split(/\s+/).filter(Boolean);
  const named =
    /^(mr|ms|mrs|dr|kru)\.?$/i.test(words[0] ?? '') && words.length > 2 ? words.slice(1) : words;
  const first = named[0]?.[0] ?? '';
  const last = named.length > 1 ? (named[named.length - 1]![0] ?? '') : '';
  return (first + last).toUpperCase();
}

/** A reminder offset in minutes as its largest whole unit: 180 → 3 hours. */
export function splitOffset(minutes: number): { unit: 'min' | 'hour' | 'day' | 'week'; n: number } {
  if (minutes % 10080 === 0) return { unit: 'week', n: minutes / 10080 };
  if (minutes % 1440 === 0) return { unit: 'day', n: minutes / 1440 };
  if (minutes % 60 === 0) return { unit: 'hour', n: minutes / 60 };
  return { unit: 'min', n: minutes };
}

// Reminder timing: which pushes fall in a cron window. Pure; times are instants, and
// "local" means the school's fixed UTC offset (Asia/Bangkok has no daylight saving).
import type { ItemType } from './types';

export interface ReminderItem {
  id: string;
  title: string;
  type: ItemType;
  /** The due date's local day and time; null time = all day, which anchors at 08:00. */
  dueOn: string;
  dueTime: string | null;
}
export interface Rule {
  type: ItemType;
  offsetMin: number;
}
export interface Quiet {
  from: string; // 'HH:mm' local
  to: string;
}

const MIN = 60_000;
const DAY_MIN = 1440;
const minutesOf = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** A local day and 'HH:mm' as an instant. */
const localInstant = (day: string, hhmm: string, tzOffsetMin: number) =>
  new Date(Date.parse(`${day}T${hhmm.slice(0, 5)}:00Z`) - tzOffsetMin * MIN);

/** The local 'yyyy-MM-dd' of an instant. */
const localDay = (t: Date, tzOffsetMin: number) =>
  new Date(t.getTime() + tzOffsetMin * MIN).toISOString().slice(0, 10);

/** Inside quiet hours, a send waits until they end. Windows may cross midnight. */
export function afterQuiet(t: Date, quiet: Quiet | null, tzOffsetMin: number): Date {
  if (!quiet) return t;
  const local = new Date(t.getTime() + tzOffsetMin * MIN);
  const m = local.getUTCHours() * 60 + local.getUTCMinutes();
  const from = minutesOf(quiet.from);
  const to = minutesOf(quiet.to);
  const inside = from <= to ? m >= from && m < to : m >= from || m < to;
  if (!inside) return t;
  const wait = (to - m + DAY_MIN) % DAY_MIN;
  return new Date(t.getTime() + wait * MIN - local.getUTCSeconds() * 1000);
}

/**
 * Reminders to send in [from, to): each rule's offset before the item's due time, moved past quiet
 * hours, and dropped if that pushes it to or past the due time.
 */
export function remindersDue(
  items: ReminderItem[],
  rules: Rule[],
  quiet: Quiet | null,
  from: Date,
  to: Date,
  tzOffsetMin: number,
) {
  const out: { item: ReminderItem; offsetMin: number; due: Date }[] = [];
  for (const item of items) {
    const due = localInstant(item.dueOn, item.dueTime ?? '08:00', tzOffsetMin);
    for (const r of rules) {
      if (r.type !== item.type) continue;
      const send = afterQuiet(new Date(due.getTime() - r.offsetMin * MIN), quiet, tzOffsetMin);
      if (send >= from && send < to && send < due) out.push({ item, offsetMin: r.offsetMin, due });
    }
  }
  return out;
}

/** Whether the daily summary time ('HH:mm' local) falls in [from, to); returns its local day. */
export function dailyDue(at: string, from: Date, to: Date, tzOffsetMin: number): string | null {
  for (const day of new Set([localDay(from, tzOffsetMin), localDay(to, tzOffsetMin)])) {
    const t = localInstant(day, at, tzOffsetMin);
    if (t >= from && t < to) return day;
  }
  return null;
}

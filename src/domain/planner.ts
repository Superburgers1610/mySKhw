// Planner: a day's plan of work. Times are minutes from local midnight, in steps of 15.
import { dayKey, dayKeyFrom } from './dates';
import { OVERDUE_DAYS, idOf, isCompletedItem, isTask } from './feed';
import type { FeedItem, PlanBlock, Workload } from './types';

export const SNAP = 15;
export const DAY_MIN = 24 * 60;

/** The planner for a day (yyyy-MM-dd): the Calendar, the Hub and the block-start push link here. */
export const planHref = (day: string) => `/dashboard/schedule/plan?day=${day}`;

export const snap = (min: number): number => Math.round(min / SNAP) * SNAP;

/** A block's start and length, snapped: at least 15 minutes, inside the day. */
export function clampBlock(start: number, minutes: number): { start: number; minutes: number } {
  const m = Math.min(DAY_MIN, Math.max(SNAP, snap(minutes)));
  return { start: Math.min(DAY_MIN - m, Math.max(0, snap(start))), minutes: m };
}

const LENGTHS: Record<Workload, number> = { 1: 30, 2: 45, 3: 60, 4: 90, 5: 120 };
/** A new block's length from the item's workload (1 a quick task … 5 a big test or project). */
export const defaultMinutes = (item: FeedItem): number =>
  LENGTHS[(item.kind === 'class' ? item.assignment.workload : item.task.workload) ?? 1];

/** The item a block plans. */
export const blockItemId = (b: PlanBlock): string => b.assignmentId ?? b.taskId ?? '';

/** Work that can go on a plan: personal tasks and class tasks (not events or announcements). */
export const isPlannable = (i: FeedItem): boolean => i.kind === 'personal' || isTask(i.assignment);

type Span = Pick<PlanBlock, 'id' | 'start' | 'minutes'>;

/**
 * Overlapping blocks sit side by side (as in Google Calendar): each block's column, and how many
 * columns its group of overlapping blocks needs.
 */
export function layoutDay(blocks: Span[]): Map<string, { col: number; cols: number }> {
  const sorted = [...blocks].sort((a, b) => a.start - b.start || b.minutes - a.minutes);
  const out = new Map<string, { col: number; cols: number }>();
  let group: Span[] = [];
  let ends: number[] = [];
  let groupEnd = -1;
  const close = () => {
    for (const b of group) out.get(b.id)!.cols = ends.length;
    group = [];
    ends = [];
  };
  for (const b of sorted) {
    if (b.start >= groupEnd) close();
    let col = ends.findIndex((end) => end <= b.start);
    if (col < 0) col = ends.length;
    ends[col] = b.start + b.minutes;
    out.set(b.id, { col, cols: 0 });
    group.push(b);
    groupEnd = Math.max(groupEnd, b.start + b.minutes);
  }
  close();
  return out;
}

/** The first gap of `minutes` at or after `from` around the day's blocks and events; null if none. */
export function nextFree(blocks: Omit<Span, 'id'>[], from: number, minutes: number): number | null {
  let t = Math.ceil(from / SNAP) * SNAP;
  for (const b of [...blocks].sort((a, b) => a.start - b.start)) {
    if (b.start + b.minutes <= t) continue;
    if (b.start >= t + minutes) break;
    t = Math.ceil((b.start + b.minutes) / SNAP) * SNAP; // an event may end off the grid
  }
  return t + minutes <= DAY_MIN ? t : null;
}

/**
 * Where "the next free time" starts looking: after school on a school day (09:00 on other days),
 * and not before now when the day is today.
 */
export function planFrom(
  day: string,
  today: string,
  nowMin: number,
  school: { end: number } | null,
): number {
  const base = school?.end ?? 9 * 60;
  return day === today ? Math.max(base, nowMin) : base;
}

export interface TrayEntry {
  item: FeedItem;
  /** The first other day this item is planned on, if any ("Planned Mon"). */
  plannedOn: string | null;
}

/**
 * What can still go on `day` (the tray): open work due that day or later, undated work, and on
 * today what's overdue (up to 14 days past due, as on the hub), minus what's already on that day.
 * Unplanned work first, then by due date.
 * `items` are the ones the user may plan (their own check-offs).
 */
export function trayFor(
  items: FeedItem[],
  blocks: PlanBlock[],
  day: string,
  today: string,
): TrayEntry[] {
  const daysOf = new Map<string, string[]>();
  for (const b of blocks) {
    const id = blockItemId(b);
    daysOf.set(id, [...(daysOf.get(id) ?? []), b.day]);
  }
  const dueOf = (i: FeedItem) => (i.effectiveDue ? dayKey(i.effectiveDue) : null);
  const oldest = dayKeyFrom(new Date(`${today}T12:00:00`), -OVERDUE_DAYS);
  return items
    .filter((i) => {
      if (!isPlannable(i) || isCompletedItem(i)) return false;
      if (daysOf.get(idOf(i))?.includes(day)) return false;
      const due = dueOf(i);
      return due === null || due >= day || (day === today && due >= oldest);
    })
    .map((item) => ({
      item,
      plannedOn: [...(daysOf.get(idOf(item)) ?? [])].sort()[0] ?? null,
    }))
    .sort(
      (a, b) =>
        Number(a.plannedOn !== null) - Number(b.plannedOn !== null) ||
        (a.item.effectiveDue ?? '￿').localeCompare(b.item.effectiveDue ?? '￿'),
    );
}

export interface DayEvents {
  /** Events with times within the day: on the timeline beside the plan. */
  timed: { item: FeedItem; start: number; minutes: number }[];
  /** All-day events, and ones spanning several days: above the timeline. */
  allDay: FeedItem[];
}

const minuteOf = (iso: string) => {
  const d = new Date(iso);
  return d.getHours() * 60 + d.getMinutes();
};

/** The class events on `day` (a trip, sports day): context for planning, never planned. */
export function eventsOn(items: FeedItem[], day: string): DayEvents {
  const out: DayEvents = { timed: [], allDay: [] };
  for (const item of items) {
    if (item.kind !== 'class' || item.assignment.type !== 'EVENT' || !item.effectiveDue) continue;
    const { endDate } = item.assignment;
    const from = dayKey(item.effectiveDue);
    const to = endDate ? dayKey(endDate) : from;
    if (day < from || day > to) continue;
    if (item.allDay || from !== to) {
      out.allDay.push(item);
      continue;
    }
    const start = minuteOf(item.effectiveDue);
    const end = endDate ? minuteOf(endDate) : start + 60;
    out.timed.push({ item, start, minutes: Math.max(SNAP, Math.min(DAY_MIN, end) - start) });
  }
  return out;
}

// Workload: each task is rated 1–5; a day's points are the sum of the user's unfinished items due
// that day (their own due date if set), mapped to a 0–5 level.
import { dayKey, dayKeyFrom, weekdayOf } from './dates';
import { isCompletedItem, isEventItem, isTask, idOf, workloadOf } from './feed';
import type { Assignment, DayLoad, FeedItem } from './types';

/** Upper bounds (inclusive) of levels 1–4; above the last is level 5. Tunable in the Dev Tool. */
export type Thresholds = readonly [number, number, number, number];
export const DEFAULT_THRESHOLDS: Thresholds = [3, 6, 9, 12];

export type Level = DayLoad['level'];

/** 0 → 0, 1–3 → 1, 4–6 → 2, 7–9 → 3, 10–12 → 4, 13+ → 5 (with the default thresholds). */
export function levelFromPoints(
  points: number,
  thresholds: Thresholds = DEFAULT_THRESHOLDS,
): Level {
  if (points <= 0) return 0;
  const i = thresholds.findIndex((max) => points <= max);
  return (i === -1 ? 5 : i + 1) as Level;
}

/** Levels 4–5 show "Heavy" in the warning color. */
export const isHeavy = (level: Level): boolean => level >= 4;

export interface WeekendDays {
  includeSaturday: boolean;
  includeSunday: boolean;
}

/**
 * The strip's days: always 5 cells, the next 5 school days from today. Saturday counts only when a
 * class has it on; Sunday never does, and something due never adds a cell. On a non-school day it
 * starts at the next school day and `startsNextWeek` is true ("Next week").
 */
export function stripDays(
  now: Date,
  weekend: WeekendDays,
): { days: string[]; startsNextWeek: boolean } {
  const days: string[] = [];
  for (let offset = 0; days.length < 5; offset++) {
    const key = dayKeyFrom(now, offset);
    const wd = weekdayOf(key);
    if (wd === 0 || (wd === 6 && !weekend.includeSaturday)) continue;
    days.push(key);
  }
  return { days, startsNextWeek: days[0] !== dayKeyFrom(now, 0) };
}

const emptyLoads = (days: string[]) =>
  new Map<string, DayLoad>(days.map((date) => [date, { date, points: 0, level: 0, itemIds: [] }]));

function finish(loads: Map<string, DayLoad>, thresholds: Thresholds): DayLoad[] {
  return [...loads.values()].map((d) => ({ ...d, level: levelFromPoints(d.points, thresholds) }));
}

/**
 * Per-user day loads. The numeral in the strip is `itemIds.length` (items due);
 * events, completed items and undated items don't count.
 */
export function computeDayLoads(
  items: FeedItem[],
  days: string[],
  thresholds: Thresholds = DEFAULT_THRESHOLDS,
): DayLoad[] {
  const loads = emptyLoads(days);
  for (const i of items) {
    if (!i.effectiveDue || isEventItem(i) || isCompletedItem(i)) continue;
    const day = loads.get(dayKey(i.effectiveDue));
    if (!day) continue;
    day.points += workloadOf(i);
    day.itemIds.push(idOf(i));
  }
  return finish(loads, thresholds);
}

/** Teacher strip: all class tasks due each day, by their class due date, done or not. */
export function computeClassDayLoads(
  assignments: Assignment[],
  days: string[],
  thresholds: Thresholds = DEFAULT_THRESHOLDS,
): DayLoad[] {
  const loads = emptyLoads(days);
  for (const a of assignments) {
    if (!a.dueDate || !isTask(a)) continue;
    const day = loads.get(dayKey(a.dueDate));
    if (!day) continue;
    day.points += a.workload ?? 0;
    day.itemIds.push(a.id);
  }
  return finish(loads, thresholds);
}

/** Per-type counts of the given items, for "Thursday looks heavy — 2 tests and a project." */
export function typeCounts(
  items: FeedItem[],
  ids: readonly string[],
): Partial<Record<string, number>> {
  const wanted = new Set(ids);
  const counts: Partial<Record<string, number>> = {};
  for (const i of items) {
    if (!wanted.has(idOf(i))) continue;
    const type = i.kind === 'personal' ? 'PERSONAL' : i.assignment.type;
    counts[type] = (counts[type] ?? 0) + 1;
  }
  return counts;
}

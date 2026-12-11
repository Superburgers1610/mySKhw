// The unified hub feed: class items + personal tasks, with effective due dates,
// grouped Overdue → Today → Tomorrow → weekdays → Later → No due date.
import { dayDiff, dayKey } from './dates';
import { classProgress, completersByAssignment } from './progress';
import { isEligibleRole } from './permissions';
import type {
  Assignment,
  EntityData,
  FeedItem,
  ID,
  ISODate,
  ItemType,
  PersonalOverride,
} from './types';

/** Items with a checkbox, workload and progress. Events and announcements are neither. */
export const isTask = (a: Pick<Assignment, 'type'>): boolean =>
  a.type !== 'EVENT' && a.type !== 'ANNOUNCEMENT';

/** The personal override wins; events can't be overridden. */
export function effectiveDue(
  a: Assignment,
  override?: PersonalOverride,
): { due: ISODate | null; allDay: boolean } {
  return override && isTask(a)
    ? { due: override.overrideDueDate, allDay: override.allDay }
    : { due: a.dueDate, allDay: a.allDay };
}

/**
 * Every feed row for `userId`: class items from their (non-archived) classes, except announcements
 * (pinned notices, shown separately), plus their personal tasks. Completed rows are included.
 */
export function buildFeedItems(data: EntityData, userId: ID): FeedItem[] {
  const memberships = Object.values(data.memberships);
  const myClassIds = new Set(
    memberships
      .filter((m) => m.userId === userId && data.classes[m.classId]?.archived === false)
      .map((m) => m.classId),
  );
  const eligible = new Map<ID, Set<ID>>();
  for (const m of memberships) {
    if (!myClassIds.has(m.classId) || !isEligibleRole(m.role)) continue;
    eligible.set(m.classId, (eligible.get(m.classId) ?? new Set()).add(m.userId));
  }
  const completers = completersByAssignment(Object.values(data.completions));
  const myOverrides = new Map(
    Object.values(data.overrides)
      .filter((o) => o.userId === userId)
      .map((o) => [o.assignmentId, o]),
  );

  const items: FeedItem[] = [];
  for (const a of Object.values(data.assignments)) {
    const classRoom = data.classes[a.classId];
    if (!classRoom || !myClassIds.has(a.classId) || a.type === 'ANNOUNCEMENT') continue;
    const override = myOverrides.get(a.id);
    const { due, allDay } = effectiveDue(a, override);
    const done = completers.get(a.id) ?? new Set<ID>();
    const progress = classProgress(
      [...done].map((u) => ({ userId: u })),
      eligible.get(a.classId) ?? new Set(),
    );
    items.push({
      kind: 'class',
      assignment: a,
      classRoom,
      subject: a.subjectId ? (data.subjects[a.subjectId] ?? null) : null,
      effectiveDue: due,
      allDay,
      isOverridden: !!override && isTask(a),
      completedByMe: done.has(userId),
      completionCount: Math.min(progress.eligible, data.stats?.[a.id] ?? progress.count),
      eligibleCount: progress.eligible,
    });
  }
  for (const task of Object.values(data.personalTasks)) {
    if (task.userId !== userId) continue;
    items.push({ kind: 'personal', task, effectiveDue: task.dueDate, allDay: task.allDay });
  }
  return items;
}

// ── Item accessors ─────────────────────────────────────────────────────────

export const isEventItem = (i: FeedItem): boolean =>
  i.kind === 'class' && i.assignment.type === 'EVENT';

export const isCompletedItem = (i: FeedItem): boolean =>
  i.kind === 'class' ? i.completedByMe : i.task.isCompleted;

export const workloadOf = (i: FeedItem): number =>
  (i.kind === 'class' ? i.assignment.workload : i.task.workload) ?? 0;

export const titleOf = (i: FeedItem): string =>
  i.kind === 'class' ? i.assignment.title : i.task.title;

export const idOf = (i: FeedItem): ID => (i.kind === 'class' ? i.assignment.id : i.task.id);

/** Due has passed: all-day items from the day after, timed items once their time is past. */
export const isPastDue = (due: ISODate, allDay: boolean, now: Date): boolean =>
  allDay ? dayDiff(due, now) < 0 : new Date(due) < now;

/** Past its effective due and not done. All-day items become overdue the day after; events never. */
export function isOverdue(i: FeedItem, now: Date, ignoreCompletion = false): boolean {
  if (!i.effectiveDue || isEventItem(i) || (!ignoreCompletion && isCompletedItem(i))) return false;
  return isPastDue(i.effectiveDue, i.allDay, now);
}

/** "Big task" tag on rows: workload 4–5, the same threshold as a Heavy day. */
const BIG_TASK_MIN = 4;
export const isBigTask = (i: FeedItem): boolean =>
  !isEventItem(i) && !isCompletedItem(i) && workloadOf(i) >= BIG_TASK_MIN;

/** "Due soon" window. */
const DUE_SOON_MS = 12 * 3600_000;

/** A timed item, not done, due within the next 12 hours (all-day items and events never are). */
export function isDueSoon(i: FeedItem, now: Date): boolean {
  if (!i.effectiveDue || i.allDay || isEventItem(i) || isCompletedItem(i)) return false;
  const ms = new Date(i.effectiveDue).getTime() - now.getTime();
  return ms > 0 && ms <= DUE_SOON_MS;
}

/** Rows name the type only for Test, Quiz or Project, not Homework. */
const LABELLED_TYPES: readonly ItemType[] = ['TEST', 'QUIZ', 'PROJECT'];
export const rowType = (i: FeedItem): ItemType | null =>
  i.kind === 'class' && LABELLED_TYPES.includes(i.assignment.type) ? i.assignment.type : null;

/** Days ahead the desktop "Coming up" card looks. */
const COMING_UP_DAYS = 14;

/**
 * Desktop "Coming up" card: the next tests, quizzes, projects and events, soonest first.
 * Not done, due from now to 14 days out; homework and personal tasks stay in the feed only.
 */
export function comingUp(items: FeedItem[], now: Date, limit = 4): FeedItem[] {
  return items
    .filter(
      (i) =>
        i.kind === 'class' &&
        (rowType(i) !== null || i.assignment.type === 'EVENT') &&
        !isCompletedItem(i) &&
        !!i.effectiveDue &&
        !isOverdue(i, now) &&
        dayDiff(i.effectiveDue, now) >= 0 &&
        dayDiff(i.effectiveDue, now) <= COMING_UP_DAYS,
    )
    .sort((a, b) => a.effectiveDue!.localeCompare(b.effectiveDue!))
    .slice(0, limit);
}

export type ClassFeedItem = Extract<FeedItem, { kind: 'class' }>;
const OVERVIEW_PAST_DAYS = 7;

/**
 * Teacher overview Items tab: the class's dated tasks due in the last 7 days or later,
 * soonest first (recently overdue work leads).
 */
export function overviewItems(items: FeedItem[], classId: ID, now: Date): ClassFeedItem[] {
  return items
    .filter(
      (i): i is ClassFeedItem =>
        i.kind === 'class' &&
        i.classRoom.id === classId &&
        isTask(i.assignment) &&
        !!i.effectiveDue &&
        dayDiff(i.effectiveDue, now) >= -OVERVIEW_PAST_DAYS,
    )
    .sort((a, b) => a.effectiveDue!.localeCompare(b.effectiveDue!));
}

// ── Grouping ───────────────────────────────────────────────────────────────

export type FeedGroupKey =
  'overdue' | 'today' | 'tomorrow' | 'weekday' | 'later' | 'noDate' | 'earlier';

export interface FeedGroup {
  key: FeedGroupKey;
  /** `yyyy-MM-dd` for 'weekday' groups (labelled by weekday name, e.g. "Thursday"). */
  date?: string;
  items: FeedItem[];
}

export interface GroupedFeed {
  groups: FeedGroup[];
  /** For the "Show N completed" row. */
  completedCount: number;
}

/** Days before past work leaves the hub: overdue after 14, completed after 7. The Calendar keeps it. */
export const OVERDUE_DAYS = 14;
const EARLIER_DAYS = 7;

function groupOf(
  i: FeedItem,
  now: Date,
  lingering: boolean,
): { key: FeedGroupKey; date?: string } | null {
  if (!i.effectiveDue) return { key: 'noDate' };
  const diff = dayDiff(i.effectiveDue, now);
  if (isOverdue(i, now, lingering)) return diff >= -OVERDUE_DAYS ? { key: 'overdue' } : null;
  // Past events drop off; past completed work stays under "Show completed" for 7 days.
  if (diff < 0) return isEventItem(i) || diff < -EARLIER_DAYS ? null : { key: 'earlier' };
  if (diff === 0) return { key: 'today' };
  if (diff === 1) return { key: 'tomorrow' };
  if (diff < 7) return { key: 'weekday', date: dayKey(i.effectiveDue) };
  return { key: 'later' };
}

/**
 * Within a group: completed last, events first, earlier day first,
 * timed before all-day, time ascending, heavier first, then title.
 */
export function compareItems(
  a: FeedItem,
  b: FeedItem,
  lingering: ReadonlySet<ID> = new Set(),
): number {
  // A lingering (just-ticked) row sorts as not done, so it keeps its place until it leaves.
  const done = (i: FeedItem) => isCompletedItem(i) && !lingering.has(idOf(i));
  const by = (x: number, y: number) => x - y;
  const due = (i: FeedItem) => (i.effectiveDue ? new Date(i.effectiveDue).getTime() : 0);
  return (
    by(+done(a), +done(b)) ||
    by(+!isEventItem(a), +!isEventItem(b)) ||
    (a.effectiveDue && b.effectiveDue
      ? dayKey(a.effectiveDue).localeCompare(dayKey(b.effectiveDue))
      : 0) ||
    by(+a.allDay, +b.allDay) ||
    (a.allDay ? 0 : by(due(a), due(b))) ||
    by(workloadOf(b), workloadOf(a)) ||
    titleOf(a).localeCompare(titleOf(b))
  );
}

const ORDER: FeedGroupKey[] = [
  'overdue',
  'today',
  'tomorrow',
  'weekday',
  'later',
  'noDate',
  'earlier',
];

/**
 * Groups and sorts the feed. Completed items are hidden unless `showCompleted` (then dimmed, at the
 * end of their group), and recent completed work goes in an 'earlier' group. Older past work is left
 * out and not counted. `lingering` rows were just checked off: they keep their place until they
 * leave, and aren't counted as completed yet.
 */
export function groupFeed(
  items: FeedItem[],
  now: Date,
  showCompleted = false,
  lingering: ReadonlySet<ID> = new Set(),
): GroupedFeed {
  const groups = new Map<string, FeedGroup>();
  let completedCount = 0;
  for (const item of items) {
    const linger = lingering.has(idOf(item));
    const g = groupOf(item, now, linger);
    if (!g) continue;
    if (isCompletedItem(item) && !linger) {
      completedCount++;
      if (!showCompleted) continue;
    }
    const id = g.date ?? g.key;
    if (!groups.has(id)) groups.set(id, { ...g, items: [] });
    groups.get(id)!.items.push(item);
  }
  const sorted = [...groups.values()].sort(
    (a, b) =>
      ORDER.indexOf(a.key) - ORDER.indexOf(b.key) || (a.date ?? '').localeCompare(b.date ?? ''),
  );
  sorted.forEach((g) => g.items.sort((a, b) => compareItems(a, b, lingering)));
  return { groups: sorted, completedCount };
}

// ── Due labels ─────────────────────────────────────────────────────────────

/** What a row's due label says; the UI turns it into text via messages + format.ts. */
export type DueLabel =
  | { kind: 'none' }
  | { kind: 'today' } // all-day, today
  | { kind: 'time'; at: ISODate } // timed, today
  | { kind: 'tomorrow'; at: ISODate; time: boolean }
  | { kind: 'weekday'; at: ISODate; time: boolean } // the next 6 days (a past "Sun" reads as the coming one)
  | { kind: 'date'; at: ISODate; time: boolean };

export function dueLabel(due: ISODate | null, allDay: boolean, now: Date): DueLabel {
  if (!due) return { kind: 'none' };
  const diff = dayDiff(due, now);
  const time = !allDay && diff >= 0; // past items show the day only
  if (diff === 0) return allDay ? { kind: 'today' } : { kind: 'time', at: due };
  if (diff === 1) return { kind: 'tomorrow', at: due, time };
  if (diff > 1 && diff < 7) return { kind: 'weekday', at: due, time };
  return { kind: 'date', at: due, time };
}

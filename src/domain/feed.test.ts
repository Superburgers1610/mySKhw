import { describe, expect, it } from 'vitest';
import {
  buildFeedItems,
  comingUp,
  effectiveDue,
  groupFeed,
  idOf,
  isBigTask,
  isDueSoon,
  isOverdue,
  overviewItems,
  rowType,
  type FeedGroup,
} from './feed';
import { NOW, assignment, at, completion, data, member, override, task } from './testFixtures';

const ids = (g: FeedGroup | undefined) => g?.items.map(idOf);
const group = (groups: FeedGroup[], key: FeedGroup['key'], date?: string) =>
  groups.find((g) => g.key === key && (date === undefined || g.date === date));

describe('effectiveDue', () => {
  it('uses the personal override when present', () => {
    const a = assignment('a', { dueDate: at(3, 23, 59) });
    expect(effectiveDue(a, override('a', at(1), true))).toEqual({ due: at(1), allDay: true });
    expect(effectiveDue(a)).toEqual({ due: at(3, 23, 59), allDay: false });
  });

  it('ignores overrides on events', () => {
    const e = assignment('e', { type: 'EVENT', workload: null, dueDate: at(2, 9) });
    expect(effectiveDue(e, override('e', at(1))).due).toBe(at(2, 9));
  });
});

describe('buildFeedItems', () => {
  const d = data({
    assignments: [
      assignment('hw'),
      assignment('note', { type: 'ANNOUNCEMENT', workload: null }),
      assignment('other-class', { classId: 'c2' }),
    ],
    completions: [completion('hw', 'amy'), completion('hw', 'teach'), completion('hw', 'me')],
    tasks: [task('mine'), task('theirs', { userId: 'amy' })],
  });
  const items = buildFeedItems(d, 'me');

  it('includes my classes’ items and my personal tasks, not announcements or other people’s tasks', () => {
    expect(items.map(idOf).sort()).toEqual(['hw', 'mine']);
  });

  it('counts completions anonymously: eligible members only, teacher excluded', () => {
    const hw = items.find((i) => idOf(i) === 'hw');
    expect(hw).toMatchObject({ completedByMe: true, completionCount: 2, eligibleCount: 4 });
  });

  it('marks overridden items and carries the effective due date', () => {
    const d2 = data({
      assignments: [assignment('a', { dueDate: at(5, 23, 59) })],
      overrides: [override('a', at(2), true)],
    });
    const [a] = buildFeedItems(d2, 'me');
    expect(a).toMatchObject({ isOverridden: true, effectiveDue: at(2), allDay: true });
  });

  it('skips archived classes', () => {
    const d2 = data({ assignments: [assignment('a')] });
    d2.classes.c1!.archived = true;
    expect(buildFeedItems(d2, 'me')).toEqual([]);
  });
});

describe('isOverdue', () => {
  const one = (p: Parameters<typeof assignment>[1]) =>
    buildFeedItems(data({ assignments: [assignment('x', p)] }), 'me')[0]!;

  it('timed items are overdue once their time passes', () => {
    expect(isOverdue(one({ dueDate: at(0, 9) }), NOW)).toBe(true);
    expect(isOverdue(one({ dueDate: at(0, 15, 30) }), NOW)).toBe(false);
  });

  it('all-day items are overdue only from the next day', () => {
    expect(isOverdue(one({ dueDate: at(0), allDay: true }), NOW)).toBe(false);
    expect(isOverdue(one({ dueDate: at(-1), allDay: true }), NOW)).toBe(true);
  });

  it('events and completed items are never overdue', () => {
    expect(isOverdue(one({ type: 'EVENT', workload: null, dueDate: at(-1, 9) }), NOW)).toBe(false);
    const done = buildFeedItems(
      data({
        assignments: [assignment('x', { dueDate: at(-2) })],
        completions: [completion('x', 'me')],
      }),
      'me',
    )[0]!;
    expect(isOverdue(done, NOW)).toBe(false);
  });
});

describe('groupFeed', () => {
  const d = data({
    assignments: [
      assignment('overdue-old', { dueDate: at(-3, 23, 59) }),
      assignment('overdue-new', { dueDate: at(0, 8) }),
      assignment('today-late', { dueDate: at(0, 23, 59) }),
      assignment('today-early', { dueDate: at(0, 15, 30) }),
      assignment('today-allday-light', { dueDate: at(0), allDay: true, workload: 1 }),
      assignment('today-allday-heavy', { dueDate: at(0), allDay: true, workload: 5 }),
      assignment('tomorrow', { dueDate: at(1, 23, 59) }),
      assignment('trip', {
        type: 'EVENT',
        workload: null,
        subjectId: null,
        dueDate: at(1, 9),
        endDate: at(1, 12),
      }),
      assignment('past-event', { type: 'EVENT', workload: null, dueDate: at(-1, 9) }),
      assignment('in3', { dueDate: at(3, 23, 59) }),
      assignment('in6', { dueDate: at(6, 23, 59) }),
      assignment('in7', { dueDate: at(7, 23, 59) }),
      assignment('undated', { dueDate: null }),
      assignment('done-today', { dueDate: at(0, 12) }),
      assignment('done-past', { dueDate: at(-2, 12) }),
    ],
    completions: [completion('done-today', 'me'), completion('done-past', 'me')],
    tasks: [task('buy-paper', { dueDate: at(0), workload: 1, title: 'a-buy paper' })],
  });
  const items = buildFeedItems(d, 'me');

  it('orders groups Overdue → Today → Tomorrow → weekdays → Later → No due date', () => {
    const { groups } = groupFeed(items, NOW);
    expect(groups.map((g) => g.date ?? g.key)).toEqual([
      'overdue',
      'today',
      'tomorrow',
      '2026-09-26',
      '2026-09-29',
      'later',
      'noDate',
    ]);
  });

  it('sorts within a group: timed by time, then all-day by workload desc, then title', () => {
    const { groups } = groupFeed(items, NOW);
    expect(ids(group(groups, 'today'))).toEqual([
      'today-early',
      'today-late',
      'today-allday-heavy',
      'buy-paper',
      'today-allday-light',
    ]);
    expect(ids(group(groups, 'overdue'))).toEqual(['overdue-old', 'overdue-new']);
  });

  it('puts events at the top of their day and drops past events', () => {
    const { groups } = groupFeed(items, NOW);
    expect(ids(group(groups, 'tomorrow'))).toEqual(['trip', 'tomorrow']);
    expect(groups.flatMap((g) => g.items.map(idOf))).not.toContain('past-event');
  });

  it('day 7 and beyond is Later', () => {
    const { groups } = groupFeed(items, NOW);
    expect(ids(group(groups, 'later'))).toEqual(['in7']);
    expect(ids(group(groups, 'weekday', '2026-09-29'))).toEqual(['in6']);
  });

  it('hides completed items by default and counts them for "Show N completed"', () => {
    const { groups, completedCount } = groupFeed(items, NOW);
    expect(completedCount).toBe(2);
    const all = groups.flatMap((g) => g.items.map(idOf));
    expect(all).not.toContain('done-today');
    expect(all).not.toContain('done-past');
  });

  it('shows completed items at the end of their group; past ones in a final "earlier" group', () => {
    const { groups } = groupFeed(items, NOW, true);
    expect(ids(group(groups, 'today'))?.at(-1)).toBe('done-today');
    expect(groups.at(-1)).toMatchObject({ key: 'earlier' });
    expect(ids(groups.at(-1))).toEqual(['done-past']);
  });

  it('drops overdue work after 14 days and completed work after 7 (the Calendar keeps both)', () => {
    const d2 = data({
      assignments: [
        assignment('late-14', { dueDate: at(-14, 9) }),
        assignment('late-15', { dueDate: at(-15, 9) }),
        assignment('done-7', { dueDate: at(-7, 12) }),
        assignment('done-8', { dueDate: at(-8, 12) }),
      ],
      completions: [completion('done-7', 'me'), completion('done-8', 'me')],
    });
    const old = buildFeedItems(d2, 'me');
    const { groups, completedCount } = groupFeed(old, NOW, true);
    expect(ids(group(groups, 'overdue'))).toEqual(['late-14']);
    expect(ids(group(groups, 'earlier'))).toEqual(['done-7']);
    expect(completedCount).toBe(1);
    // Unchecking an old item brings it back as overdue while it's within 14 days.
    const undone = old.map((i) => (i.kind === 'class' ? { ...i, completedByMe: false } : i));
    expect(ids(group(groupFeed(undone, NOW).groups, 'overdue'))).toEqual([
      'late-14',
      'done-8',
      'done-7',
    ]);
  });

  it('moves an overridden item to its personal day', () => {
    const d2 = data({
      assignments: [assignment('proj', { dueDate: at(5, 23, 59) })],
      overrides: [override('proj', at(1, 20))],
      memberships: [member('me')],
    });
    const { groups } = groupFeed(buildFeedItems(d2, 'me'), NOW);
    expect(ids(group(groups, 'tomorrow'))).toEqual(['proj']);
  });
});

describe('row signals', () => {
  const one = (p: Parameters<typeof assignment>[1], done = false) =>
    buildFeedItems(
      data({ assignments: [assignment('x', p)], completions: done ? [completion('x', 'me')] : [] }),
      'me',
    )[0]!;

  it('Big task is workload 4–5, and not once done', () => {
    expect(isBigTask(one({ workload: 3 }))).toBe(false);
    expect(isBigTask(one({ workload: 4 }))).toBe(true);
    expect(isBigTask(one({ workload: 5 }))).toBe(true);
    expect(isBigTask(one({ workload: 5 }, true))).toBe(false);
    expect(isBigTask(buildFeedItems(data({ tasks: [task('t', { workload: 4 })] }), 'me')[0]!)).toBe(
      true,
    );
  });

  it('due soon: timed, not done, within the next 12 hours', () => {
    expect(isDueSoon(one({ dueDate: at(0, 15, 30) }), NOW)).toBe(true);
    expect(isDueSoon(one({ dueDate: at(0, 22) }), NOW)).toBe(true); // exactly 12 h
    expect(isDueSoon(one({ dueDate: at(0, 22, 1) }), NOW)).toBe(false);
    expect(isDueSoon(one({ dueDate: at(0, 9) }), NOW)).toBe(false); // already overdue
    expect(isDueSoon(one({ dueDate: at(0), allDay: true }), NOW)).toBe(false);
    expect(isDueSoon(one({ dueDate: at(0, 15) }, true), NOW)).toBe(false);
    expect(isDueSoon(one({ type: 'EVENT', workload: null, dueDate: at(0, 15) }), NOW)).toBe(false);
  });

  it('rows name the type only for tests, quizzes and projects', () => {
    expect(rowType(one({ type: 'HOMEWORK' }))).toBeNull();
    expect(rowType(one({ type: 'TEST' }))).toBe('TEST');
    expect(rowType(one({ type: 'QUIZ' }))).toBe('QUIZ');
    expect(rowType(one({ type: 'PROJECT' }))).toBe('PROJECT');
    expect(rowType(one({ type: 'EVENT', workload: null }))).toBeNull();
  });
});

describe('comingUp (desktop right column)', () => {
  it('lists upcoming tests, quizzes, projects and events, soonest first, open only', () => {
    const items = buildFeedItems(
      data({
        assignments: [
          assignment('hw', { dueDate: at(1, 8) }),
          assignment('proj', { type: 'PROJECT', dueDate: at(5, 23, 59) }),
          assignment('test', { type: 'TEST', dueDate: at(2, 8) }),
          assignment('trip', { type: 'EVENT', workload: null, dueDate: at(1, 9) }),
          assignment('done', { type: 'QUIZ', dueDate: at(1, 10) }),
          assignment('late', { type: 'QUIZ', dueDate: at(-1, 10) }),
          assignment('far', { type: 'TEST', dueDate: at(20, 8) }),
        ],
        completions: [completion('done', 'me')],
        tasks: [task('mine', { dueDate: at(1, 8) })],
      }),
      'me',
    );
    expect(comingUp(items, NOW).map(idOf)).toEqual(['trip', 'test', 'proj']);
    expect(comingUp(items, NOW, 2).map(idOf)).toEqual(['trip', 'test']);
  });
});

describe('overviewItems (teacher Items tab)', () => {
  it("lists the class's dated tasks from 7 days back, soonest first, done or not", () => {
    const items = buildFeedItems(
      data({
        assignments: [
          assignment('next', { dueDate: at(2, 8) }),
          assignment('late', { dueDate: at(-3, 8) }),
          assignment('old', { dueDate: at(-9, 8) }),
          assignment('trip', { type: 'EVENT', workload: null, dueDate: at(1, 9) }),
          assignment('undated', { dueDate: null }),
          assignment('done', { dueDate: at(1, 8) }),
        ],
        completions: [completion('done', 'teach')],
      }),
      'teach',
    );
    expect(overviewItems(items, 'c1', NOW).map(idOf)).toEqual(['late', 'done', 'next']);
    expect(overviewItems(items, 'other', NOW)).toEqual([]);
  });
});

import { describe, expect, it } from 'vitest';
import { buildFeedItems } from './feed';
import {
  clampBlock,
  defaultMinutes,
  eventsOn,
  layoutDay,
  nextFree,
  planFrom,
  snap,
  trayFor,
} from './planner';
import { schoolSpan } from './schedule';
import { assignment, at, completion, data, task } from './testFixtures';
import type { PlanBlock } from './types';

const block = (id: string, start: number, minutes: number, p: Partial<PlanBlock> = {}) => ({
  id,
  userId: 'me',
  day: '2026-09-23',
  start,
  minutes,
  ...p,
});

describe('planner', () => {
  it('snaps to 15 minutes and keeps blocks inside the day, 15 minutes at least', () => {
    expect(snap(16 * 60 + 7)).toBe(16 * 60);
    expect(snap(16 * 60 + 8)).toBe(16 * 60 + 15);
    expect(clampBlock(-20, 5)).toEqual({ start: 0, minutes: 15 });
    expect(clampBlock(23 * 60 + 30, 90)).toEqual({ start: 22 * 60 + 30, minutes: 90 });
  });

  it('gives new blocks a length from the workload', () => {
    const items = buildFeedItems(
      data({ assignments: [assignment('a', { workload: 1 }), assignment('b', { workload: 5 })] }),
      'me',
    );
    const of = (id: string) => items.find((i) => i.kind === 'class' && i.assignment.id === id)!;
    expect(defaultMinutes(of('a'))).toBe(30);
    expect(defaultMinutes(of('b'))).toBe(120);
  });

  it('puts overlapping blocks side by side, and the rest full width', () => {
    const out = layoutDay([
      block('a', 960, 60), // 16:00–17:00
      block('b', 990, 60), // 16:30–17:30, beside a
      block('c', 1020, 30), // 17:00–17:30, in a's column again
      block('d', 1080, 30), // 18:00, alone
    ]);
    expect(out.get('a')).toEqual({ col: 0, cols: 2 });
    expect(out.get('b')).toEqual({ col: 1, cols: 2 });
    expect(out.get('c')).toEqual({ col: 0, cols: 2 });
    expect(out.get('d')).toEqual({ col: 0, cols: 1 });
  });

  it('finds the next free time after school, now, and what is planned', () => {
    const planned = [block('a', 960, 45), block('b', 1020, 60)]; // 16:00–16:45, 17:00–18:00
    expect(nextFree(planned, 960, 30)).toBe(1020 + 60); // 16:45 leaves only 15 minutes
    expect(nextFree(planned, 960, 15)).toBe(1005);
    expect(nextFree(planned, 1103, 30)).toBe(1110); // rounds up to 18:30
    expect(nextFree([], 23 * 60 + 45, 30)).toBeNull();
    expect(nextFree([{ start: 540, minutes: 190 }], 540, 30)).toBe(735); // after a 9:00 to 12:10 trip
    const school = schoolSpan([{ classId: 'c', periodNumber: 1, start: '08:30', end: '16:00' }], 3);
    expect(school).toEqual({ start: 510, end: 960 });
    expect(schoolSpan([{ classId: 'c', periodNumber: 1, start: '08:30', end: '16:00' }], 6)).toBe(
      null,
    );
    expect(planFrom('2026-09-24', '2026-09-23', 600, school)).toBe(960);
    expect(planFrom('2026-09-23', '2026-09-23', 1000, school)).toBe(1000);
    expect(planFrom('2026-09-26', '2026-09-23', 600, null)).toBe(540);
  });

  it('trays open work for the day: not done, not already on it, unplanned first', () => {
    const items = buildFeedItems(
      data({
        assignments: [
          assignment('soon', { dueDate: at(1, 9) }),
          assignment('later', { dueDate: at(3, 9) }),
          assignment('late', { dueDate: at(-1, 9) }),
          assignment('two-weeks', { dueDate: at(-14, 9) }),
          assignment('stale', { dueDate: at(-15, 9) }),
          assignment('done', { dueDate: at(2, 9) }),
          assignment('trip', { type: 'EVENT', workload: null, dueDate: at(2, 9) }),
        ],
        completions: [completion('done', 'me')],
        tasks: [task('undated', { dueDate: null })],
      }),
      'me',
    );
    const blocks: PlanBlock[] = [
      block('x', 960, 30, { assignmentId: 'soon', day: '2026-09-23' }),
      block('y', 960, 30, { assignmentId: 'later', day: '2026-09-22' }),
    ];
    const ids = (day: string) =>
      trayFor(items, blocks, day, '2026-09-23').map((e) =>
        e.item.kind === 'class' ? e.item.assignment.id : e.item.task.id,
      );
    // Today: overdue work counts for 14 days, as on the hub ('stale' is 15 days late); 'soon' is
    // already on today's plan; 'later' is planned elsewhere.
    expect(ids('2026-09-23')).toEqual(['two-weeks', 'late', 'undated', 'later']);
    // Tomorrow: overdue work is gone, and 'soon' can get another session.
    expect(ids('2026-09-24')).toEqual(['undated', 'soon', 'later']);
    expect(trayFor(items, blocks, '2026-09-24', '2026-09-23').map((e) => e.plannedOn)).toEqual([
      null,
      '2026-09-23',
      '2026-09-22',
    ]);
  });

  it('finds the day’s events: timed ones on the timeline, all-day and multi-day above it', () => {
    const event = (id: string, p: Parameters<typeof assignment>[1]) =>
      assignment(id, { type: 'EVENT', workload: null, subjectId: null, ...p });
    const items = buildFeedItems(
      data({
        assignments: [
          event('trip', { dueDate: at(0, 9), endDate: at(0, 12) }),
          event('talk', { dueDate: at(0, 14) }),
          event('sports', { dueDate: at(0), allDay: true }),
          event('camp', { dueDate: at(-1, 8), endDate: at(1, 17) }),
          event('later', { dueDate: at(2, 9) }),
          assignment('hw'),
        ],
      }),
      'me',
    );
    const { timed, allDay } = eventsOn(items, '2026-09-23');
    const id = (i: (typeof items)[number]) => (i.kind === 'class' ? i.assignment.id : '');
    expect(timed.map((e) => [id(e.item), e.start, e.minutes])).toEqual([
      ['trip', 540, 180],
      ['talk', 840, 60],
    ]);
    expect(allDay.map(id).sort()).toEqual(['camp', 'sports']);
  });
});

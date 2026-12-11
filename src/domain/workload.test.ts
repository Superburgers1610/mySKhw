import { describe, expect, it } from 'vitest';
import { buildFeedItems } from './feed';
import { NOW, assignment, at, completion, data, task } from './testFixtures';
import {
  computeClassDayLoads,
  computeDayLoads,
  DEFAULT_THRESHOLDS,
  isHeavy,
  levelFromPoints,
  stripDays,
} from './workload';

describe('levelFromPoints', () => {
  it.each([
    [0, 0],
    [1, 1],
    [3, 1],
    [4, 2],
    [6, 2],
    [7, 3],
    [9, 3],
    [10, 4],
    [12, 4],
    [13, 5],
    [40, 5],
  ])('%i points → level %i', (points, level) => {
    expect(levelFromPoints(points)).toBe(level);
  });

  it('uses custom thresholds (Dev Tool)', () => {
    expect(levelFromPoints(5, [1, 2, 3, 4])).toBe(5);
    expect(levelFromPoints(2, [2, 4, 6, 8])).toBe(1);
    expect(DEFAULT_THRESHOLDS).toEqual([3, 6, 9, 12]);
  });

  it('levels 4–5 are Heavy', () => {
    expect([0, 1, 2, 3, 4, 5].map((l) => isHeavy(l as 0))).toEqual([
      false,
      false,
      false,
      false,
      true,
      true,
    ]);
  });
});

describe('stripDays (always 5 cells)', () => {
  const weekdaysOnly = { includeSaturday: false, includeSunday: false };
  // NOW is Wednesday 2026-09-23.

  it('shows the next 5 school days from today', () => {
    expect(stripDays(NOW, weekdaysOnly)).toEqual({
      days: ['2026-09-23', '2026-09-24', '2026-09-25', '2026-09-28', '2026-09-29'],
      startsNextWeek: false,
    });
  });

  it('counts an enabled Saturday but never a Sunday, still 5 cells', () => {
    const { days } = stripDays(NOW, { includeSaturday: true, includeSunday: true });
    expect(days).toEqual(['2026-09-23', '2026-09-24', '2026-09-25', '2026-09-26', '2026-09-28']);
  });

  it('on a weekend, starts at the next school day ("Next week")', () => {
    const saturday = new Date('2026-09-26T10:00:00+07:00');
    expect(stripDays(saturday, weekdaysOnly)).toEqual({
      days: ['2026-09-28', '2026-09-29', '2026-09-30', '2026-10-01', '2026-10-02'],
      startsNextWeek: true,
    });
    const sunday = new Date('2026-09-27T10:00:00+07:00');
    expect(stripDays(sunday, { includeSaturday: true, includeSunday: true }).startsNextWeek).toBe(
      true,
    );
  });
});

describe('computeDayLoads', () => {
  const d = data({
    assignments: [
      assignment('a', { dueDate: at(0, 15), workload: 3 }),
      assignment('b', { dueDate: at(0), allDay: true, workload: 5 }),
      assignment('done', { dueDate: at(0, 16), workload: 4 }),
      assignment('event', { type: 'EVENT', workload: null, dueDate: at(0, 9) }),
      assignment('c', { dueDate: at(1, 8), workload: 2 }),
      assignment('undated', { dueDate: null, workload: 5 }),
    ],
    completions: [completion('done', 'me')],
    tasks: [task('p', { dueDate: at(0), workload: 1 })],
  });
  const items = buildFeedItems(d, 'me');
  const days = ['2026-09-23', '2026-09-24', '2026-09-25'];

  it('sums incomplete items’ workload per effective day; events, completed and undated excluded', () => {
    expect(
      computeDayLoads(items, days).map(({ date, points, level, itemIds }) => [
        date,
        points,
        level,
        itemIds.length,
      ]),
    ).toEqual([
      ['2026-09-23', 9, 3, 3],
      ['2026-09-24', 2, 1, 1],
      ['2026-09-25', 0, 0, 0],
    ]);
  });

  it('recalculates on check-off', () => {
    const after = buildFeedItems(
      { ...d, completions: { ...d.completions, x: completion('b', 'me') } },
      'me',
    );
    expect(computeDayLoads(after, days)[0]).toMatchObject({ points: 4, level: 2 });
  });
});

describe('computeClassDayLoads (teacher strip)', () => {
  it('counts every class task by class due date, done or not', () => {
    const loads = computeClassDayLoads(
      [
        assignment('a', { dueDate: at(1, 8), workload: 5 }),
        assignment('b', { dueDate: at(1, 10), workload: 4 }),
        assignment('c', { dueDate: at(1, 23), workload: 5 }),
        assignment('e', { type: 'EVENT', workload: null, dueDate: at(1, 9) }),
      ],
      ['2026-09-24'],
    );
    expect(loads).toEqual([{ date: '2026-09-24', points: 14, level: 5, itemIds: ['a', 'b', 'c'] }]);
  });
});

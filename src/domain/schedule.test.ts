import { describe, expect, it } from 'vitest';
import {
  bellsOn,
  currentPeriod,
  dayRows,
  isShortDay,
  itemsByDay,
  monthGrid,
  nextBell,
  schoolDays,
  schoolWeek,
  shiftMonth,
  validateBells,
  withBells,
  withSlot,
} from './schedule';
import { assignment, at, data } from './testFixtures';
import { buildFeedItems } from './feed';
import type { BellPeriod, TimetableSlot } from './types';

const bell = (n: number, start: string, end: string): BellPeriod => ({
  classId: 'c1',
  periodNumber: n,
  start,
  end,
});
const BELLS = [
  bell(1, '08:00', '08:50'),
  bell(2, '08:50', '09:40'),
  bell(3, '09:40', '10:30'),
  bell(4, '10:30', '11:20'),
  bell(5, '12:20', '13:10'),
];

describe('month grid', () => {
  it('covers September 2026 in Monday-first weeks: 31 Aug to 4 Oct', () => {
    const weeks = monthGrid('2026-09-23');
    expect(weeks).toHaveLength(5);
    expect(weeks[0]![0]).toBe('2026-08-31');
    expect(weeks[4]![6]).toBe('2026-10-04');
    weeks.forEach((w) => expect(w).toHaveLength(7));
  });

  it('steps months across a year end', () => {
    expect(shiftMonth('2026-12-15', 1)).toBe('2027-01-01');
    expect(shiftMonth('2026-01-31', -1)).toBe('2025-12-01');
  });

  it('groups items by their effective day', () => {
    const items = buildFeedItems(
      data({
        assignments: [assignment('a', { dueDate: at(1, 15) }), assignment('b', { dueDate: null })],
      }),
      'me',
    );
    const days = itemsByDay(items);
    expect([...days.values()].flat()).toHaveLength(1);
  });
});

describe('school days and week', () => {
  it('is Mon–Fri unless weekends are on', () => {
    expect(schoolDays()).toEqual([1, 2, 3, 4, 5]);
    expect(schoolDays({ includeSaturday: true, includeSunday: true })).toEqual([
      1, 2, 3, 4, 5, 6, 0,
    ]);
  });

  it('shows this week, or next week on a weekend', () => {
    expect(schoolWeek('2026-09-23', [1, 2, 3, 4, 5])).toEqual([
      '2026-09-21',
      '2026-09-22',
      '2026-09-23',
      '2026-09-24',
      '2026-09-25',
    ]);
    expect(schoolWeek('2026-09-26', [1, 2, 3, 4, 5])[0]).toBe('2026-09-28'); // Saturday
    expect(schoolWeek('2026-09-26', [1, 2, 3, 4, 5, 6])[5]).toBe('2026-09-26'); // Saturday school
  });
});

describe("a day's periods", () => {
  const slots: TimetableSlot[] = [
    { id: 't1', classId: 'c1', dayOfWeek: 3, periodNumber: 1, subjectId: 's1', roomNumber: 'R1' },
  ];

  it('puts a lunch divider in a 30+ minute gap and marks free periods', () => {
    const rows = dayRows(BELLS, slots, 3);
    expect(rows.map((r) => r.kind)).toEqual([
      'period',
      'period',
      'period',
      'period',
      'break',
      'period',
    ]);
    expect(rows[4]).toEqual({ kind: 'break', start: '11:20', end: '12:20', lunch: true });
    expect(rows[0]).toMatchObject({ slot: { id: 't1' } });
    expect(rows[1]).toMatchObject({ slot: null });
  });

  it('finds the current period, and none outside school hours', () => {
    expect(currentPeriod(BELLS, new Date('2026-09-23T10:00:00+07:00'))).toBe(3);
    expect(currentPeriod(BELLS, new Date('2026-09-23T11:40:00+07:00'))).toBeNull(); // lunch
    expect(currentPeriod(BELLS, new Date('2026-09-23T07:00:00+07:00'))).toBeNull();
  });

  it('blocks periods that end before they start or overlap', () => {
    expect(validateBells(BELLS).size).toBe(0);
    const bad = validateBells([
      bell(1, '08:00', '07:50'),
      bell(2, '08:30', '09:00'),
      bell(3, '08:50', '09:40'),
    ]);
    expect(bad.get(1)).toBe('endBeforeStart');
    expect(bad.get(3)).toBe('overlap');
  });

  it('adds 50-minute periods from 08:30 and stops at period 10', () => {
    expect(nextBell([], 'c1')).toEqual(bell(1, '08:30', '09:20'));
    expect(nextBell([bell(3, '10:10', '11:00')], 'c1')).toEqual(bell(4, '11:00', '11:50'));
    expect(nextBell([bell(9, '15:10', '16:00'), bell(1, '08:30', '09:20')], 'c1')).toEqual(
      bell(10, '16:00', '16:50'),
    );
    expect(nextBell([bell(10, '16:00', '16:50')], 'c1')).toBeNull();
  });

  it('runs 40-minute periods on short days only, keeping breaks and other lengths', () => {
    // A 20-minute homeroom, two periods, an hour's break, one more period.
    const bells = [
      bell(1, '08:10', '08:30'),
      bell(2, '08:30', '09:20'),
      bell(3, '09:20', '10:10'),
      bell(4, '11:10', '12:00'),
    ];
    const settings = { shortDays: ['2026-09-25'] };
    expect(bellsOn(bells, '2026-09-25', settings)).toEqual([
      bell(1, '08:10', '08:30'),
      bell(2, '08:30', '09:10'),
      bell(3, '09:10', '09:50'),
      bell(4, '10:50', '11:30'),
    ]);
    expect(bellsOn(bells, '2026-09-26', settings)).toBe(bells);
    expect(bellsOn(bells, '2026-09-25')).toBe(bells);
    // Nothing to shorten: not a short day, whatever the list says.
    expect(isShortDay(bells.slice(0, 1), '2026-09-25', settings)).toBe(false);
  });

  it("marks the day's lunch period, which differs between days", () => {
    const bells = [bell(4, '11:00', '11:50'), bell(5, '11:50', '12:40')];
    const slots: TimetableSlot[] = [
      { id: 's', classId: 'c1', dayOfWeek: 3, periodNumber: 4, subjectId: 'math' },
    ];
    expect(dayRows(bells, slots, 1, 4)[0]).toMatchObject({
      kind: 'period',
      lunch: true,
      slot: null,
    });
    expect(dayRows(bells, slots, 3, 5)[0]).toMatchObject({ slot: { subjectId: 'math' } });
    expect(dayRows(bells, slots, 3, 5)[1]).toMatchObject({ lunch: true });
  });
});

describe('timetable saves', () => {
  const tt = {
    slots: [
      { id: 'a', classId: 'c1', dayOfWeek: 1 as const, periodNumber: 1, subjectId: 'math' },
      { id: 'b', classId: 'c1', dayOfWeek: 6 as const, periodNumber: 2, subjectId: 'art' },
    ],
    bells: [bell(1, '08:30', '09:20'), bell(2, '09:20', '10:10')],
    settings: { classId: 'c1', includeSaturday: true, includeSunday: false, lunch: { 1: 2 } },
  };

  it('sets one cell, keeping its id; lunch moves; free clears', () => {
    const art = withSlot(tt, 1, 1, { subjectId: 'art', roomNumber: ' 204 ' }, 'new');
    expect(art.slots).toContainEqual({ ...tt.slots[0], subjectId: 'art', roomNumber: '204' });
    expect(withSlot(tt, 2, 1, { subjectId: 'art' }, 'new').slots.at(-1)?.id).toBe('new');
    const lunch = withSlot(tt, 1, 1, 'lunch', 'new');
    expect(lunch.settings.lunch).toEqual({ 1: 1 });
    expect(lunch.slots.map((x) => x.id)).toEqual(['b']);
    expect(withSlot(tt, 1, 2, null, 'new').settings.lunch).toEqual({});
  });

  it('new bells drop the slots of removed periods and days', () => {
    const next = withBells(tt, [bell(1, '08:00', '08:50')], {
      includeSaturday: false,
      includeSunday: true,
    });
    expect(next.slots.map((x) => x.id)).toEqual(['a']);
    expect(next.bells).toEqual([bell(1, '08:00', '08:50')]);
    expect(next.settings).toMatchObject({ includeSaturday: false, includeSunday: true });
  });
});

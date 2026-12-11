// Day levels match the workload mapping for the seed; the expected numbers are written into the test.
import { describe, expect, it } from 'vitest';
import { buildFeedItems } from '@/domain/feed';
import { computeClassDayLoads, computeDayLoads, isHeavy, stripDays } from '@/domain/workload';
import { MAIN_CLASS_ID } from './demo';
import { createSeed, DEMO_USER_ID } from './seed';

const NOW = new Date('2026-09-23T10:00:00+07:00'); // a Wednesday
const seed = createSeed(NOW);
const items = buildFeedItems(seed, DEMO_USER_ID);
// Alex is in Grade 10, Section B (weekdays) and Robotics Club (Saturdays on).
const weekend = { includeSaturday: true, includeSunday: false };

describe('seed workload for Alex', () => {
  const { days } = stripDays(NOW, weekend);
  const loads = computeDayLoads(items, days);

  it('strip shows 5 cells: Wed–Sat (Saturday for Robotics) and Mon; never Sunday', () => {
    expect(days).toEqual(['2026-09-23', '2026-09-24', '2026-09-25', '2026-09-26', '2026-09-28']);
  });

  it('matches the expected items due, points and levels', () => {
    expect(loads.map((d) => [d.date.slice(5), d.itemIds.length, d.points, d.level])).toEqual([
      ['09-23', 3, 6, 2], // Lab report 3 + Worksheet 2 + Buy graph paper 1
      ['09-24', 2, 4, 2], // Read ch.4 1 + Study for Unit 3 test 3 (field trip is an event)
      ['09-25', 3, 14, 5], // Unit 3 test 5 + Kinematics quiz 4 + Timeline poster 5 → Heavy
      ['09-26', 2, 4, 2], // Line-follower 3 + Return library book 1 (essay draft moved to Sunday)
      ['09-28', 1, 3, 1], // Still-life sketch 3
    ]);
    expect(loads.filter((d) => isHeavy(d.level)).map((d) => d.date)).toEqual(['2026-09-25']);
  });

  it('teacher strip for the main class uses class due dates (Sat essay draft stays on Sat)', () => {
    const main = Object.values(seed.assignments).filter((a) => a.classId === MAIN_CLASS_ID);
    const classLoads = computeClassDayLoads(main, ['2026-09-25', '2026-09-26']);
    expect(classLoads.map((d) => [d.points, d.level])).toEqual([
      [14, 5],
      [3, 1],
    ]);
  });
});

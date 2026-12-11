import { describe, expect, it } from 'vitest';
import { buildRoster, overviewStats, studentSummaries, type ClassSnapshot } from './roster';
import { NOW, assignment, at, completion, member, user } from './testFixtures';

const users = Object.fromEntries(
  [
    user('zed', 'Zed Brown'),
    user('amy', 'Amy Chan'),
    user('bo', 'Bo Dee'),
    user('teach', 'Ms. T'),
  ].map((u) => [u.id, u]),
);
const memberships = [
  member('zed'),
  member('amy'),
  member('bo', 'STUDENT_MANAGER'),
  member('teach', 'TEACHER'),
];

describe('buildRoster (teacher-only)', () => {
  const hw = assignment('hw');
  const roster = buildRoster(hw, memberships, users, [
    completion('hw', 'zed', at(-1, 21, 14)),
    completion('hw', 'amy', at(0, 7, 2)),
    completion('hw', 'teach'),
    completion('other', 'bo'),
  ]);

  it('lists done with completion time and not-yet, both alphabetical (no ordinals)', () => {
    expect(roster.done).toEqual([
      { userId: 'amy', name: 'Amy Chan', completedAt: at(0, 7, 2) },
      { userId: 'zed', name: 'Zed Brown', completedAt: at(-1, 21, 14) },
    ]);
    expect(roster.notYet).toEqual([{ userId: 'bo', name: 'Bo Dee' }]);
  });

  it('never lists the teacher', () => {
    expect([...roster.done, ...roster.notYet].map((r) => r.userId)).not.toContain('teach');
  });
});

describe('studentSummaries / overviewStats', () => {
  const snapshot: ClassSnapshot = {
    classId: 'c1',
    users,
    memberships,
    assignments: [
      assignment('old', { dueDate: at(-20, 23, 59) }), // outside 14 days, still counts as overdue
      assignment('d1', { dueDate: at(-5, 23, 59) }),
      assignment('d2', { dueDate: at(-2, 23, 59) }),
      assignment('soon', { dueDate: at(3, 23, 59) }),
      assignment('far', { dueDate: at(9, 23, 59) }),
      assignment('trip', { type: 'EVENT', workload: null, dueDate: at(-1, 9) }),
    ],
    completions: [
      completion('old', 'amy'),
      completion('d1', 'amy'),
      completion('d2', 'amy'),
      completion('d1', 'zed'),
    ],
  };

  it('computes 14-day completion rate, overdue count and next-7-day load per student', () => {
    expect(studentSummaries(snapshot, NOW)).toEqual([
      { userId: 'amy', name: 'Amy Chan', completionRate14d: 100, overdueCount: 0, dueNext7d: 1 },
      { userId: 'bo', name: 'Bo Dee', completionRate14d: 0, overdueCount: 3, dueNext7d: 1 },
      { userId: 'zed', name: 'Zed Brown', completionRate14d: 50, overdueCount: 2, dueNext7d: 1 },
    ]);
  });

  it("doesn't count items due before a student joined", () => {
    const late = {
      ...snapshot,
      memberships: [{ ...member('bo'), joinedAt: at(-3) }, member('teach', 'TEACHER')],
    };
    // Only d2 (due 2 days ago) falls after Bo joined.
    expect(studentSummaries(late, NOW)).toEqual([
      { userId: 'bo', name: 'Bo Dee', completionRate14d: 0, overdueCount: 1, dueNext7d: 1 },
    ]);
  });

  it('returns null completion rate when nothing was due in the window', () => {
    const empty = { ...snapshot, assignments: [assignment('soon', { dueDate: at(3) })] };
    expect(studentSummaries(empty, NOW)[0]?.completionRate14d).toBeNull();
  });

  describe('all-day items follow the feed rule', () => {
    const snap: ClassSnapshot = {
      classId: 'c1',
      users,
      memberships: [member('bo'), member('teach', 'TEACHER')],
      assignments: [assignment('allday', { dueDate: at(0), allDay: true })],
      completions: [],
    };
    const stats = (s: ClassSnapshot, now: Date) => ({
      one: studentSummaries(s, now)[0],
      ov: overviewStats(s, now),
    });

    it('is not overdue on its due day and counts as due soon', () => {
      const { one, ov } = stats(snap, new Date(at(0, 8)));
      expect(one?.overdueCount).toBe(0);
      expect(one?.dueNext7d).toBe(1);
      expect(ov.dueNext7d).toBe(1);
      expect(ov.avgCompletion7d).toBeNull();
    });

    it('is overdue the next day', () => {
      const { one, ov } = stats(snap, new Date(at(1, 8)));
      expect(one?.overdueCount).toBe(1);
      expect(one?.dueNext7d).toBe(0);
      expect(ov.dueNext7d).toBe(0);
      expect(ov.avgCompletion7d).toBe(0);
    });

    it('a timed item due 07:00 is overdue at 08:00', () => {
      const timed = { ...snap, assignments: [assignment('t', { dueDate: at(0, 7) })] };
      expect(stats(timed, new Date(at(0, 8))).one?.overdueCount).toBe(1);
      expect(stats(timed, new Date(at(0, 6))).one?.overdueCount).toBe(0);
    });
  });

  it('summarizes the overview tiles', () => {
    // last 7 days: d1 (2/3), d2 (1/3) → avg 50%; behind (2+ overdue): bo, zed
    expect(overviewStats(snapshot, NOW)).toEqual({
      dueNext7d: 1,
      avgCompletion7d: 50,
      studentsBehind: 2,
    });
  });
});

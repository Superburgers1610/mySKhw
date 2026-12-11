import { describe, expect, it } from 'vitest';
import { DEMO_CODES, MAIN_CLASS_ID } from './demo';
import { BEHIND_IDS, createSeed, DEMO_ROLE, DEMO_USER_ID } from './seed';

const NOW = new Date('2026-09-23T10:00:00+07:00');
const seed = createSeed(NOW);
const CODE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/; // No 0, 1, I, L or O

describe('seed', () => {
  it('uses the four demo codes, all valid', () => {
    const codes = Object.values(seed.classes).map((c) => c.code);
    expect(codes.sort()).toEqual([...DEMO_CODES].sort());
    codes.forEach((c) => expect(c).toMatch(CODE));
  });

  it('opens Alex as a plain Student in the main class', () => {
    expect(DEMO_ROLE).toBe('STUDENT');
    const m = Object.values(seed.memberships).find(
      (x) => x.classId === MAIN_CLASS_ID && x.userId === DEMO_USER_ID,
    );
    expect(m?.role).toBe('STUDENT');
  });

  it('has 28 eligible members, 2 managers and 9 subjects in the main class', () => {
    const main = Object.values(seed.memberships).filter((m) => m.classId === MAIN_CLASS_ID);
    expect(main.filter((m) => m.role !== 'TEACHER')).toHaveLength(28);
    expect(main.filter((m) => m.role === 'STUDENT_MANAGER')).toHaveLength(2);
    expect(Object.values(seed.subjects).filter((s) => s.classId === MAIN_CLASS_ID)).toHaveLength(9);
  });

  it('resolves every reference', () => {
    const { users, classes, subjects, assignments } = seed;
    Object.values(seed.memberships).forEach((m) => {
      expect(users[m.userId]).toBeDefined();
      expect(classes[m.classId]).toBeDefined();
    });
    Object.values(assignments).forEach((a) => {
      expect(classes[a.classId]).toBeDefined();
      if (a.subjectId) expect(subjects[a.subjectId]?.classId).toBe(a.classId);
      expect(users[a.createdBy]).toBeDefined();
    });
    Object.values(seed.completions).forEach((c) => {
      expect(assignments[c.assignmentId]?.workload).not.toBeNull(); // no progress on events/announcements
      expect(users[c.userId]).toBeDefined();
    });
    Object.values(seed.overrides).forEach((o) => expect(assignments[o.assignmentId]).toBeDefined());
    Object.values(seed.timetable).forEach((t) => expect(subjects[t.subjectId]).toBeDefined());
  });

  it('only subject-less items are events or announcements; they have no workload', () => {
    Object.values(seed.assignments).forEach((a) => {
      const taskless = a.type === 'EVENT' || a.type === 'ANNOUNCEMENT';
      if (a.subjectId === null) expect(taskless).toBe(true);
      expect(a.workload === null).toBe(taskless);
    });
  });

  it('keeps the behind students without completions and never completes in the future', () => {
    const completions = Object.values(seed.completions);
    BEHIND_IDS.forEach((id) => expect(completions.some((c) => c.userId === id)).toBe(false));
    completions.forEach((c) =>
      expect(new Date(c.completedAt).getTime()).toBeLessThanOrEqual(NOW.getTime()),
    );
    expect(completions.some((c) => c.userId === 'u-alvarez')).toBe(false); // teachers don't check off
  });

  it('is deterministic and relative to now', () => {
    expect(createSeed(NOW)).toEqual(seed);
    const later = createSeed(new Date(NOW.getTime() + 86_400_000));
    const due = (s: typeof seed) => new Date(s.assignments['a-lab-report']!.dueDate!).getTime();
    expect(due(later) - due(seed)).toBe(86_400_000);
  });
});

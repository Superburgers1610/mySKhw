import { describe, expect, it } from 'vitest';
import {
  fromInstant,
  fromOverride,
  fromPlanBlock,
  fromSubject,
  fromTimetable,
  toInstant,
  toOverride,
  toPlanBlock,
  toSubject,
} from './mappers';

describe('subject mapping', () => {
  it('a subject with a teacher and a room round-trips; empty ones stay off', () => {
    const subject = {
      id: 's1',
      classId: 'c1',
      name: 'Thai',
      color: 'blue' as const,
      teacherName: 'Ms. Wilai',
      room: 'Room 305',
      sortOrder: 0,
    };
    expect(toSubject(fromSubject(subject))).toEqual(subject);
    const { teacherName: _t, room: _r, ...bare } = subject;
    expect(fromSubject(bare)).toMatchObject({ teacher_name: null, room: null });
    expect(toSubject(fromSubject(bare))).toEqual(bare);
  });
});

// Tests pin TZ=Asia/Bangkok, the school's zone.
describe('date mapping (database local date + time ⇄ app instant)', () => {
  it('a timed due date round-trips', () => {
    const iso = toInstant('2026-09-24', '15:30:00');
    expect(iso).toBe('2026-09-24T08:30:00.000Z');
    expect(fromInstant(iso, false)).toEqual({ date: '2026-09-24', time: '15:30' });
  });

  it('an all-day date is local midnight and keeps no time', () => {
    const iso = toInstant('2026-09-24', null);
    expect(iso).toBe('2026-09-23T17:00:00.000Z');
    expect(fromInstant(iso, true)).toEqual({ date: '2026-09-24', time: null });
  });

  it('no due date stays none', () => {
    expect(toInstant(null, null)).toBeNull();
    expect(fromInstant(null, true)).toEqual({ date: null, time: null });
  });

  it('an override round-trips through its row', () => {
    const row = {
      user_id: 'u1',
      assignment_id: 'a1',
      due_on: '2026-09-27',
      due_time: '20:00:00',
      seen_class_due_on: '2026-09-26',
    };
    expect(fromOverride(toOverride(row))).toEqual({ ...row, due_time: '20:00' });
  });

  it('a plan block round-trips, for a class item or a personal task', () => {
    const row = {
      id: 'b1',
      user_id: 'u1',
      assignment_id: 'a1',
      task_id: null,
      day: '2026-09-27',
      start_min: 960,
      minutes: 45,
    };
    expect(fromPlanBlock(toPlanBlock(row))).toEqual(row);
    const task = { ...row, assignment_id: null, task_id: 'p1' };
    expect(toPlanBlock(task)).toEqual({
      id: 'b1',
      userId: 'u1',
      taskId: 'p1',
      day: '2026-09-27',
      start: 960,
      minutes: 45,
    });
    expect(fromPlanBlock(toPlanBlock(task))).toEqual(task);
  });
});

describe('short days', () => {
  it('are sent only when this device knows them, so a save never wipes the class’s dates', () => {
    const settings = { classId: 'c1', includeSaturday: false, includeSunday: false };
    const sent = (shortDays?: string[]) =>
      fromTimetable('c1', { slots: [], bells: [], settings: { ...settings, shortDays } })
        .p_settings;
    expect(sent()).not.toHaveProperty('short_days');
    expect(sent([])).toMatchObject({ short_days: [] });
    expect(sent(['2026-12-30'])).toMatchObject({ short_days: ['2026-12-30'] });
  });
});

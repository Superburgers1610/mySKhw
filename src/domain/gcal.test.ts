import { describe, expect, it } from 'vitest';
import { desiredEvents, eventId, type GcalOptions } from './gcal';
import type { Assignment, ClassRoom, FeedItem, PlanBlock } from './types';

const room = { id: 'c', name: 'M4/1' } as ClassRoom;
const hw: Assignment = {
  id: '0b6f2c4e-1111-4222-8333-944455556666',
  classId: 'c',
  title: 'Worksheet',
  type: 'HOMEWORK',
  subjectId: 's',
  dueDate: '2026-10-01T08:30:00.000Z',
  allDay: false,
  workload: 2,
  createdBy: 'u',
  createdAt: '2026-09-01T00:00:00.000Z',
};
const item = (a: Assignment, patch: Partial<FeedItem> = {}): FeedItem =>
  ({
    kind: 'class',
    assignment: a,
    classRoom: room,
    subject: { id: 's', classId: 'c', name: 'Math', color: 'blue', sortOrder: 0 },
    effectiveDue: a.dueDate,
    allDay: a.allDay,
    isOverridden: false,
    completedByMe: false,
    completionCount: 0,
    eligibleCount: 1,
    ...patch,
  }) as FeedItem;
const opts: GcalOptions = {
  includePersonal: true,
  includeEvents: true,
  includeAnnouncements: false,
  keepCompleted: false,
  useGoogleReminders: false,
};
const ctx = {
  from: new Date('2026-09-20T00:00:00Z'),
  appUrl: 'https://app.test',
  timeZone: 'Asia/Bangkok',
  managedNote: 'Managed by mySKhw',
  reminders: { HOMEWORK: [180] },
};

describe('desiredEvents', () => {
  it('makes a deadline a 30-minute block ending at the due time, with a stable id', () => {
    const { events } = desiredEvents([item(hw)], [], opts, ctx);
    const e = events.get(hw.id)!;
    expect(e.id).toBe(eventId(hw.id));
    expect(e.id).toMatch(/^[a-v0-9]{5,1024}$/);
    expect(e.summary).toBe('[Math] Worksheet');
    expect(e.start).toEqual({ dateTime: '2026-10-01T08:00:00.000Z', timeZone: 'Asia/Bangkok' });
    expect(e.end).toEqual({ dateTime: '2026-10-01T08:30:00.000Z', timeZone: 'Asia/Bangkok' });
    expect(e.transparency).toBe('transparent');
    expect(e.description).toContain('https://app.test/dashboard?item=');
    expect(e.reminders.overrides).toEqual([]);
  });

  it('drops completed items unless kept, then marks them', () => {
    const done = item(hw, { completedByMe: true });
    expect(desiredEvents([done], [], opts, ctx).events.size).toBe(0);
    const kept = desiredEvents([done], [], { ...opts, keepCompleted: true }, ctx);
    expect(kept.events.get(hw.id)!.summary).toBe('✓ [Math] Worksheet');
  });

  it('respects the include options and copies reminders when asked', () => {
    const ev = item({ ...hw, type: 'EVENT', title: 'Sports day', workload: null });
    expect(desiredEvents([ev], [], { ...opts, includeEvents: false }, ctx).events.size).toBe(0);
    expect(desiredEvents([ev], [], opts, ctx).events.get(hw.id)!.transparency).toBe('opaque');
    const r = desiredEvents([item(hw)], [], { ...opts, useGoogleReminders: true }, ctx);
    expect(r.events.get(hw.id)!.reminders.overrides).toEqual([{ method: 'popup', minutes: 180 }]);
  });

  it('lists items due before the window as old instead of creating them', () => {
    const past = item({ ...hw, dueDate: '2026-09-01T08:30:00.000Z' });
    const r = desiredEvents([past], [], opts, ctx);
    expect(r.events.size).toBe(0);
    expect(r.old.has(hw.id)).toBe(true);
  });

  it('makes plan blocks busy timed events that open the day', () => {
    const block = (id: string, day: string): PlanBlock => ({
      id,
      userId: 'u',
      assignmentId: hw.id,
      day,
      start: 16 * 60 + 30,
      minutes: 45,
    });
    const plans = {
      blocks: [
        block('b1', '2026-09-30'),
        block('b0', '2026-09-01'),
        { ...block('bx', '2026-09-30'), assignmentId: 'gone' },
      ],
      name: (t: string) => `Plan: ${t}`,
    };
    const r = desiredEvents([item(hw)], [], opts, ctx, plans);
    const e = r.events.get('b1')!;
    expect(e.summary).toBe('Plan: [Math] Worksheet');
    // 16:30 in Bangkok is 09:30Z
    expect(e.start).toEqual({ dateTime: '2026-09-30T09:30:00.000Z', timeZone: 'Asia/Bangkok' });
    expect(e.end).toEqual({ dateTime: '2026-09-30T10:15:00.000Z', timeZone: 'Asia/Bangkok' });
    expect(e.transparency).toBe('opaque');
    expect(e.description).toContain('https://app.test/dashboard/schedule/plan?day=2026-09-30');
    expect(r.old.has('b0')).toBe(true);
    expect(r.events.has('bx')).toBe(false); // its item is gone
    expect(
      desiredEvents([item(hw)], [], { ...opts, includePlans: false }, ctx, plans).events.has('b1'),
    ).toBe(false);
  });
});

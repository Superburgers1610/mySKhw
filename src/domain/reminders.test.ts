import { describe, expect, it } from 'vitest';
import { afterQuiet, dailyDue, remindersDue, type ReminderItem } from './reminders';

const BKK = 7 * 60;
const at = (iso: string) => new Date(iso);
const hw: ReminderItem = {
  id: 'a',
  title: 'Worksheet',
  type: 'HOMEWORK',
  dueOn: '2026-10-01',
  dueTime: '15:30',
};

describe('remindersDue', () => {
  const window = (from: string) => [at(from), new Date(at(from).getTime() + 5 * 60_000)] as const;

  it('fires the offset before the local due time', () => {
    // 15:30 Bangkok = 08:30Z; 3 hours before = 05:30Z
    const [from, to] = window('2026-10-01T05:28:00Z');
    expect(
      remindersDue([hw], [{ type: 'HOMEWORK', offsetMin: 180 }], null, from, to, BKK),
    ).toHaveLength(1);
    const [later] = window('2026-10-01T05:31:00Z');
    expect(
      remindersDue([hw], [{ type: 'HOMEWORK', offsetMin: 180 }], null, later, to, BKK),
    ).toHaveLength(0);
  });

  it('only matches rules for the item type', () => {
    const [from, to] = window('2026-10-01T05:28:00Z');
    expect(
      remindersDue([hw], [{ type: 'TEST', offsetMin: 180 }], null, from, to, BKK),
    ).toHaveLength(0);
  });

  it('anchors all-day items at 08:00 local', () => {
    const allDay = { ...hw, dueTime: null };
    // 08:00 Bangkok on Oct 1 = 01:00Z; 1 day before = Sep 30 01:00Z
    const [from, to] = window('2026-09-30T00:58:00Z');
    expect(
      remindersDue([allDay], [{ type: 'HOMEWORK', offsetMin: 1440 }], null, from, to, BKK),
    ).toHaveLength(1);
  });

  it('defers past quiet hours, and drops it if that reaches the due time', () => {
    const late = { ...hw, dueOn: '2026-10-02', dueTime: '09:00' };
    const quiet = { from: '22:00', to: '07:00' };
    // 12 h before 09:00 = 21:00 (not quiet); 10 h before = 23:00, deferred to 07:00 = 00:00Z
    const [from, to] = window('2026-10-01T23:58:00Z');
    expect(
      remindersDue([late], [{ type: 'HOMEWORK', offsetMin: 600 }], quiet, from, to, BKK),
    ).toHaveLength(1);
    const early = { ...late, dueTime: '06:30' };
    const [f2, t2] = window('2026-10-01T23:58:00Z');
    expect(
      remindersDue([early], [{ type: 'HOMEWORK', offsetMin: 60 }], quiet, f2, t2, BKK),
    ).toHaveLength(0);
  });
});

describe('afterQuiet', () => {
  it('leaves times outside quiet hours alone', () => {
    const t = at('2026-10-01T05:00:00Z'); // 12:00 local
    expect(afterQuiet(t, { from: '22:00', to: '07:00' }, BKK)).toEqual(t);
  });
  it('handles windows inside one day', () => {
    const t = at('2026-10-01T06:30:00Z'); // 13:30 local, quiet 13:00-14:00
    expect(afterQuiet(t, { from: '13:00', to: '14:00' }, BKK)).toEqual(at('2026-10-01T07:00:00Z'));
  });
});

describe('dailyDue', () => {
  it('finds the summary time in the window, with its local day', () => {
    // 07:00 Bangkok = 00:00Z
    expect(dailyDue('07:00', at('2026-09-30T23:58:00Z'), at('2026-10-01T00:03:00Z'), BKK)).toBe(
      '2026-10-01',
    );
    expect(
      dailyDue('07:00', at('2026-10-01T00:01:00Z'), at('2026-10-01T00:06:00Z'), BKK),
    ).toBeNull();
  });
});

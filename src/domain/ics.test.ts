import { describe, expect, it } from 'vitest';
import { buildFeedItems } from './feed';
import { buildIcs, syncPreview } from './ics';
import { assignment, at, completion, data, NOW, task } from './testFixtures';

const ALL = { includePersonal: true, includeAnnouncements: true, includeEvents: true };
const ctx = { now: NOW, appUrl: 'https://example.test', calendarName: 'mySKhw' };

describe('buildIcs', () => {
  const items = buildFeedItems(
    data({
      assignments: [
        assignment('lab', { title: 'Lab report, part 1', dueDate: at(1, 15, 30), allDay: false }),
        assignment('ws', { title: 'Worksheet', dueDate: at(2), allDay: true }),
        assignment('trip', {
          type: 'EVENT',
          title: 'Field trip',
          workload: null,
          subjectId: null,
          dueDate: at(3, 9),
          endDate: at(3, 12),
          allDay: false,
          location: 'Museum',
        }),
        assignment('done', { dueDate: at(1, 10), allDay: false }),
        assignment('old', { dueDate: at(-5, 10), allDay: false }),
      ],
      completions: [completion('done', 'me')],
      tasks: [task('pens', { title: 'Buy pens', dueDate: at(1), allDay: true })],
    }),
    'me',
  );
  const ics = buildIcs(items, [], ALL, ctx);
  const events = ics.split('BEGIN:VEVENT').slice(1);

  it('is a valid calendar with CRLF lines', () => {
    expect(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
  });

  it('keeps line breaks in text from starting a property', () => {
    const [item] = buildFeedItems(
      data({ assignments: [assignment('x', { title: 'Quiz\rATTACH:https://evil.example\nX' })] }),
      'me',
    );
    const out = buildIcs([item!], [], ALL, ctx);
    expect(out).toContain('Quiz\\nATTACH:https://evil.example\\nX');
    expect(out.split(/\r\n|\r|\n/).some((l) => l.startsWith('ATTACH'))).toBe(false);
  });

  it('exports incomplete, upcoming items only', () => {
    expect(events).toHaveLength(4); // lab, worksheet, trip, pens; not done, not old
    expect(ics).not.toContain('msk-done@');
    expect(ics).not.toContain('msk-old@');
  });

  it('timed deadlines are 30-minute blocks; all-day items use DATE; events keep times', () => {
    const lab = events.find((e) => e.includes('msk-lab@'))!;
    expect(lab).toContain('DTSTART:20260924T080000Z'); // 15:30 Bangkok − 30 min
    expect(lab).toContain('DTEND:20260924T083000Z');
    expect(lab).toContain('SUMMARY:[Math] Lab report\\, part 1');
    expect(lab).toContain('URL:https://example.test/dashboard?item=lab');
    const ws = events.find((e) => e.includes('msk-ws@'))!;
    expect(ws).toContain('DTSTART;VALUE=DATE:20260925');
    expect(ws).toContain('DTEND;VALUE=DATE:20260926');
    const trip = events.find((e) => e.includes('msk-trip@'))!;
    expect(trip).toContain('DTSTART:20260926T020000Z');
    expect(trip).toContain('LOCATION:Museum');
  });

  it('follows the include toggles', () => {
    const none = buildIcs(
      items,
      [],
      { includePersonal: false, includeAnnouncements: false, includeEvents: false },
      ctx,
    );
    expect(none.split('BEGIN:VEVENT')).toHaveLength(3); // lab + worksheet
  });
});

describe('syncPreview (mock log)', () => {
  it('counts what would be created, updated and removed', () => {
    const items = buildFeedItems(
      data({
        assignments: [
          assignment('a', { dueDate: at(1), updatedAt: at(0, 9) }),
          assignment('b', { dueDate: at(2) }),
        ],
        completions: [completion('b', 'me')],
      }),
      'me',
    );
    const opts = { includePersonal: true, includeEvents: true, keepCompleted: false };
    expect(syncPreview(items, opts, at(0, 8))).toEqual({ created: 1, updated: 1, removed: 1 });
    expect(syncPreview(items, { ...opts, keepCompleted: true }, at(0, 10))).toEqual({
      created: 1,
      updated: 0,
      removed: 0,
    });
  });
});

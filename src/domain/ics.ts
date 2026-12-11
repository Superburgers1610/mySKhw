// Calendar export and the Google sync preview. Pure: `now` and the app URL come in.
import { addDays, format } from 'date-fns';
import { isCompletedItem } from './feed';
import type { Assignment, FeedItem, ID, Subject } from './types';

export interface IcsOptions {
  includePersonal: boolean;
  includeAnnouncements: boolean;
  includeEvents: boolean;
}

/**
 * RFC 5545 text escaping: backslash, semicolon, comma and line breaks, including a lone CR, which
 * some calendar apps read as a new line (a title could otherwise add its own properties).
 */
const escape = (s: string) =>
  s
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');

/** Lines longer than 75 octets fold onto continuation lines that start with a space. */
function fold(line: string): string {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out: string[] = [];
  let current = '';
  let size = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (size + n > (out.length ? 74 : 75)) {
      out.push(current);
      current = '';
      size = 0;
    }
    current += ch;
    size += n;
  }
  out.push(current);
  return out.join('\r\n ');
}

const utc = (d: Date) =>
  d
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');
const date = (d: Date) => format(d, 'yyyyMMdd');

/** "[Physics] Lab report"; personal tasks have no subject. */
const summary = (title: string, subject?: Subject | null) =>
  subject ? `[${subject.name}] ${title}` : title;

interface EventLines {
  id: ID;
  title: string;
  description?: string;
  location?: string;
  start: Date;
  end: Date;
  allDay: boolean;
}

/**
 * A calendar file with the user's incomplete, upcoming items. Timed deadlines are 30-minute blocks
 * ending at the due time; all-day items use DATE values; events keep their real times and location.
 */
export function buildIcs(
  items: FeedItem[],
  announcements: { assignment: Assignment; subject: Subject | null }[],
  options: IcsOptions,
  ctx: { now: Date; appUrl: string; calendarName: string },
): string {
  const events: EventLines[] = [];
  for (const i of items) {
    if (!i.effectiveDue || isCompletedItem(i)) continue;
    const due = new Date(i.effectiveDue);
    if (due.getTime() < ctx.now.getTime() - 86_400_000) continue; // upcoming only
    if (i.kind === 'personal') {
      if (!options.includePersonal) continue;
      events.push(block(i.task.id, i.task.title, i.task.notes, due, i.allDay));
      continue;
    }
    const a = i.assignment;
    if (a.type === 'EVENT') {
      if (!options.includeEvents) continue;
      const end = a.endDate ? new Date(a.endDate) : addDays(due, a.allDay ? 1 : 0);
      events.push({
        id: a.id,
        title: summary(a.title, i.subject),
        description: a.description,
        location: a.location,
        start: due,
        end: a.allDay ? addDays(due, 1) : end,
        allDay: a.allDay,
      });
      continue;
    }
    events.push(block(a.id, summary(a.title, i.subject), a.description, due, i.allDay));
  }
  if (options.includeAnnouncements)
    for (const { assignment: a, subject } of announcements) {
      if (!a.dueDate) continue;
      events.push(block(a.id, summary(a.title, subject), a.description, new Date(a.dueDate), true));
    }

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//myskhw//calendar//EN',
    'CALSCALE:GREGORIAN',
    `X-WR-CALNAME:${escape(ctx.calendarName)}`,
    ...events.flatMap((e) => [
      'BEGIN:VEVENT',
      `UID:msk-${e.id}@myskhw`,
      `DTSTAMP:${utc(ctx.now)}`,
      e.allDay ? `DTSTART;VALUE=DATE:${date(e.start)}` : `DTSTART:${utc(e.start)}`,
      e.allDay ? `DTEND;VALUE=DATE:${date(e.end)}` : `DTEND:${utc(e.end)}`,
      `SUMMARY:${escape(e.title)}`,
      ...(e.description ? [`DESCRIPTION:${escape(e.description)}`] : []),
      ...(e.location ? [`LOCATION:${escape(e.location)}`] : []),
      `URL:${ctx.appUrl}/dashboard?item=${e.id}`,
      'END:VEVENT',
    ]),
    'END:VCALENDAR',
  ];
  return lines.map(fold).join('\r\n') + '\r\n';
}

function block(
  id: ID,
  title: string,
  description: string | undefined,
  due: Date,
  allDay: boolean,
): EventLines {
  return allDay
    ? { id, title, description, start: due, end: addDays(due, 1), allDay }
    : { id, title, description, start: new Date(due.getTime() - 30 * 60_000), end: due, allDay };
}

/**
 * What a sync would push to Google: items to create (included and not done), items changed since
 * the last sync, and completed items removed unless the user keeps them.
 */
export function syncPreview(
  items: FeedItem[],
  options: { includePersonal: boolean; includeEvents: boolean; keepCompleted: boolean },
  lastSyncedAt: string | undefined,
): { created: number; updated: number; removed: number } {
  const included = items.filter(
    (i) =>
      i.effectiveDue &&
      (i.kind === 'personal'
        ? options.includePersonal
        : i.assignment.type !== 'EVENT' || options.includeEvents),
  );
  const since = lastSyncedAt ? new Date(lastSyncedAt).getTime() : 0;
  const changed = (i: FeedItem) =>
    i.kind === 'class' &&
    !!i.assignment.updatedAt &&
    new Date(i.assignment.updatedAt).getTime() > since;
  return {
    created: included.filter((i) => !isCompletedItem(i)).length,
    updated: included.filter(changed).length,
    removed: options.keepCompleted ? 0 : included.filter(isCompletedItem).length,
  };
}

// Google Calendar sync: what the user's "mySKhw" calendar should contain. Pure;
// dates are read in the process's zone (the school's), and `from` comes in.
import { addDays, addHours, addMinutes, format, parseISO } from 'date-fns';
import { idOf, isCompletedItem, titleOf } from './feed';
import { blockItemId, planHref } from './planner';
import type { Assignment, FeedItem, ItemType, PlanBlock, Subject } from './types';

export interface GcalOptions {
  includePersonal: boolean;
  includeEvents: boolean;
  includeAnnouncements: boolean;
  keepCompleted: boolean;
  useGoogleReminders: boolean;
  /** Missing = on. */
  includePlans?: boolean;
}

type When = { date: string } | { dateTime: string; timeZone: string };
export interface GcalEvent {
  id: string;
  summary: string;
  description: string;
  start: When;
  end: When;
  location?: string;
  transparency: 'opaque' | 'transparent';
  status: 'confirmed';
  reminders: { useDefault: false; overrides: { method: 'popup'; minutes: number }[] };
  extendedProperties: { private: { mskType: SourceType; mskId: string } };
}
export type SourceType = 'assignment' | 'personal_task' | 'plan_block';

/** Deterministic event id: 'msk' + the UUID's hex, valid base32hex. */
export const eventId = (uuid: string) => `msk${uuid.replace(/-/g, '')}`;

const title = (t: string, subject?: Subject | null) => (subject ? `[${subject.name}] ${t}` : t);

/**
 * The events the user's calendar should hold, keyed by source id. Items due before `from` are only
 * listed in `old`: already-synced ones stay as they are, and new ones aren't created, so a first
 * sync doesn't copy the whole year. Plan blocks are timed events named by `plans.name`.
 */
export function desiredEvents(
  items: FeedItem[],
  announcements: { assignment: Assignment; subject: Subject | null }[],
  o: GcalOptions,
  ctx: {
    from: Date;
    appUrl: string;
    timeZone: string;
    managedNote: string;
    /** The user's push reminder offsets per type, copied when useGoogleReminders is on. */
    reminders: Partial<Record<ItemType, number[]>>;
  },
  plans?: { blocks: PlanBlock[]; name: (title: string) => string },
) {
  const events = new Map<string, GcalEvent>();
  const old = new Set<string>();

  const add = (
    type: SourceType,
    id: string,
    itemType: ItemType | null,
    name: string,
    body: { description?: string; location?: string },
    due: Date,
    allDay: boolean,
    end: Date | null,
    done: boolean,
  ) => {
    if (due < ctx.from) return void old.add(id);
    const isEvent = itemType === 'EVENT';
    // Deadlines are 30-minute blocks ending at the due time; events keep their real times.
    const start = allDay || isEvent ? due : new Date(due.getTime() - 30 * 60_000);
    const stop = allDay ? addDays(due, 1) : isEvent ? (end ?? addHours(due, 1)) : due;
    const when = (d: Date): When =>
      allDay
        ? { date: format(d, 'yyyy-MM-dd') }
        : { dateTime: d.toISOString(), timeZone: ctx.timeZone };
    const offsets = o.useGoogleReminders && itemType ? (ctx.reminders[itemType] ?? []) : [];
    events.set(id, {
      id: eventId(id),
      summary: done ? `✓ ${name}` : name,
      description: [body.description, `${ctx.appUrl}/dashboard?item=${id}`, ctx.managedNote]
        .filter(Boolean)
        .join('\n\n'),
      start: when(start),
      end: when(stop),
      ...(body.location ? { location: body.location } : {}),
      transparency: isEvent ? 'opaque' : 'transparent',
      status: 'confirmed',
      reminders: {
        useDefault: false,
        overrides: offsets.slice(0, 5).map((minutes) => ({ method: 'popup', minutes })),
      },
      extendedProperties: { private: { mskType: type, mskId: id } },
    });
  };

  for (const i of items) {
    if (!i.effectiveDue) continue;
    const done = isCompletedItem(i);
    if (done && !o.keepCompleted) continue;
    const due = new Date(i.effectiveDue);
    if (i.kind === 'personal') {
      if (o.includePersonal)
        add(
          'personal_task',
          i.task.id,
          null,
          i.task.title,
          { description: i.task.notes },
          due,
          i.allDay,
          null,
          done,
        );
      continue;
    }
    const a = i.assignment;
    if (a.type === 'EVENT' && !o.includeEvents) continue;
    const name = a.type === 'EVENT' ? a.title : title(a.title, i.subject);
    const end = a.endDate ? new Date(a.endDate) : null;
    add('assignment', a.id, a.type, name, a, due, i.allDay, end, done);
  }
  // Time set aside: busy, opening the day's plan, with Google's reminder at the start if wanted.
  const byId = new Map(items.map((i) => [idOf(i), i]));
  for (const b of o.includePlans === false ? [] : (plans?.blocks ?? [])) {
    const i = byId.get(blockItemId(b));
    if (!i || (i.kind === 'personal' && !o.includePersonal)) continue;
    const start = addMinutes(parseISO(b.day), b.start);
    if (start < ctx.from) {
      old.add(b.id);
      continue;
    }
    const done = isCompletedItem(i);
    if (done && !o.keepCompleted) continue;
    const name = plans!.name(
      i.kind === 'class' ? title(i.assignment.title, i.subject) : titleOf(i),
    );
    const when = (d: Date): When => ({ dateTime: d.toISOString(), timeZone: ctx.timeZone });
    events.set(b.id, {
      id: eventId(b.id),
      summary: done ? `✓ ${name}` : name,
      description: [`${ctx.appUrl}${planHref(b.day)}`, ctx.managedNote].join('\n\n'),
      start: when(start),
      end: when(addMinutes(start, b.minutes)),
      transparency: 'opaque',
      status: 'confirmed',
      reminders: {
        useDefault: false,
        overrides: o.useGoogleReminders ? [{ method: 'popup', minutes: 0 }] : [],
      },
      extendedProperties: { private: { mskType: 'plan_block', mskId: b.id } },
    });
  }
  if (o.includeAnnouncements)
    for (const { assignment: a, subject } of announcements)
      if (a.dueDate)
        add(
          'assignment',
          a.id,
          null,
          title(a.title, subject),
          a,
          new Date(a.dueDate),
          true,
          null,
          false,
        );
  return { events, old };
}

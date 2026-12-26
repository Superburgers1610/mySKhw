// DB rows ⇄ domain types. The only place that knows both shapes.
import { format } from 'date-fns';
import type { ClassTimetable } from '@/domain/schedule';
import type {
  Assignment,
  BellPeriod,
  ClassRoom,
  Completion,
  CoTeacherRequest,
  DayOfWeek,
  ID,
  ISODate,
  Membership,
  PersonalOverride,
  PersonalTask,
  PlanBlock,
  Subject,
  SubjectColor,
  TimetableSettings,
  TimetableSlot,
  User,
  Workload,
} from '@/domain/types';
import { now } from '@/lib/clock';
import type { Database } from '@/types/database';

export type Row<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Row'];

// Dates: the database keeps a local date and an optional local time; the app keeps an ISO instant
// with an all-day flag, where all-day means local midnight.
// "Local" is the device's zone, which is the class's (Asia/Bangkok) for one school; use the class
// timezone here if the app ever spans zones.

/** `due_on` + `due_time` → the app's instant. */
export const toInstant = (date: string | null, time: string | null): ISODate | null =>
  date ? new Date(`${date}T${time ?? '00:00'}`).toISOString() : null;

/** The app's instant → `due_on` + `due_time` (null time when all-day). */
export function fromInstant(iso: ISODate | null, allDay: boolean) {
  if (!iso) return { date: null, time: null };
  const d = new Date(iso);
  return { date: format(d, 'yyyy-MM-dd'), time: allDay ? null : format(d, 'HH:mm') };
}

const hhmm = (time: string) => time.slice(0, 5);

export const toUser = (r: Row<'profiles'>, email = ''): User => ({
  id: r.id,
  email,
  fullName: r.full_name,
  username: r.username,
  avatarColor: r.avatar_color as SubjectColor,
  ...(r.avatar_url ? { avatarUrl: r.avatar_url } : {}),
  createdAt: r.created_at,
});

export const toClass = (r: Row<'classes'>): ClassRoom => ({
  id: r.id,
  name: r.name,
  code: r.code,
  ...(r.school_year ? { schoolYear: r.school_year } : {}),
  ownerId: r.created_by ?? '', // blank once the owner deleted their account
  archived: r.archived,
  createdAt: r.created_at,
});

export const toSubject = (r: Row<'subjects'>): Subject => ({
  id: r.id,
  classId: r.class_id,
  name: r.name,
  color: r.color as SubjectColor,
  ...(r.teacher_name ? { teacherName: r.teacher_name } : {}),
  ...(r.room ? { room: r.room } : {}),
  sortOrder: r.sort_order,
});

export const fromSubject = (x: Subject) =>
  ({
    id: x.id,
    class_id: x.classId,
    name: x.name,
    color: x.color,
    teacher_name: x.teacherName ?? null,
    room: x.room ?? null,
    sort_order: x.sortOrder,
  }) satisfies Database['public']['Tables']['subjects']['Insert'];

export const toMembership = (r: Row<'memberships'>): Membership => ({
  id: r.id,
  classId: r.class_id,
  userId: r.user_id,
  role: r.role,
  joinedAt: r.joined_at,
});

export const toAssignment = (r: Row<'assignments'>): Assignment => ({
  id: r.id,
  classId: r.class_id,
  title: r.title,
  type: r.type,
  subjectId: r.subject_id,
  ...(r.description ? { description: r.description } : {}),
  dueDate: toInstant(r.due_on, r.due_time),
  allDay: r.due_time === null,
  workload: r.workload as Workload | null,
  ...(r.end_time ? { endDate: toInstant(r.due_on, r.end_time)! } : {}),
  ...(r.pinned ? { pinned: true } : {}),
  ...(r.location ? { location: r.location } : {}),
  createdBy: r.created_by ?? '',
  createdAt: r.created_at,
  ...(r.updated_by ? { updatedBy: r.updated_by } : {}),
  updatedAt: r.updated_at,
});

export function fromAssignment(a: Assignment) {
  const due = fromInstant(a.dueDate, a.allDay);
  return {
    id: a.id,
    class_id: a.classId,
    title: a.title,
    type: a.type,
    subject_id: a.subjectId,
    description: a.description ?? null,
    due_on: due.date,
    due_time: due.time,
    end_time: a.endDate ? format(new Date(a.endDate), 'HH:mm') : null,
    location: a.location ?? null,
    pinned: !!a.pinned,
    workload: a.workload,
    created_by: a.createdBy, // the database sets it from the session anyway
    deleted_at: null,
  } satisfies Database['public']['Tables']['assignments']['Insert'];
}

// Completions and overrides have a composite key in the database; the app keys rows by id.
export const toCompletion = (r: Row<'completions'>): Completion => ({
  id: `${r.assignment_id}:${r.user_id}`,
  assignmentId: r.assignment_id,
  userId: r.user_id,
  completedAt: r.completed_at,
});

export const toOverride = (r: Row<'personal_overrides'>): PersonalOverride => ({
  id: `${r.assignment_id}:${r.user_id}`,
  assignmentId: r.assignment_id,
  userId: r.user_id,
  overrideDueDate: toInstant(r.due_on, r.due_time)!,
  allDay: r.due_time === null,
  seenClassDueDate: toInstant(r.seen_class_due_on, null),
});

export function fromOverride(o: PersonalOverride) {
  const due = fromInstant(o.overrideDueDate, o.allDay);
  return {
    user_id: o.userId,
    assignment_id: o.assignmentId,
    due_on: due.date!,
    due_time: due.time,
    seen_class_due_on: fromInstant(o.seenClassDueDate, true).date,
  } satisfies Database['public']['Tables']['personal_overrides']['Insert'];
}

export const toPlanBlock = (r: Row<'plan_blocks'>): PlanBlock => ({
  id: r.id,
  userId: r.user_id,
  ...(r.assignment_id ? { assignmentId: r.assignment_id } : { taskId: r.task_id! }),
  day: r.day,
  start: r.start_min,
  minutes: r.minutes,
});

export const fromPlanBlock = (b: PlanBlock) =>
  ({
    id: b.id,
    user_id: b.userId,
    assignment_id: b.assignmentId ?? null,
    task_id: b.taskId ?? null,
    day: b.day,
    start_min: b.start,
    minutes: b.minutes,
  }) satisfies Database['public']['Tables']['plan_blocks']['Insert'];

export const toPersonalTask = (r: Row<'personal_tasks'>): PersonalTask => ({
  id: r.id,
  userId: r.user_id,
  title: r.title,
  ...(r.notes ? { notes: r.notes } : {}),
  dueDate: toInstant(r.due_on, r.due_time),
  allDay: r.due_time === null,
  workload: r.workload as Workload,
  isCompleted: r.completed_at !== null,
  ...(r.completed_at ? { completedAt: r.completed_at } : {}),
  createdAt: r.created_at,
});

export function fromPersonalTask(t: PersonalTask) {
  const due = fromInstant(t.dueDate, t.allDay);
  return {
    id: t.id,
    user_id: t.userId,
    title: t.title,
    notes: t.notes ?? null,
    due_on: due.date,
    due_time: due.time,
    workload: t.workload,
    completed_at: t.isCompleted ? (t.completedAt ?? now().toISOString()) : null,
  } satisfies Database['public']['Tables']['personal_tasks']['Insert'];
}

export const toSlot = (r: Row<'timetable_slots'>): TimetableSlot => ({
  id: r.id,
  classId: r.class_id,
  dayOfWeek: r.day_of_week as DayOfWeek,
  periodNumber: r.period_number,
  subjectId: r.subject_id,
  ...(r.room ? { roomNumber: r.room } : {}),
});

export const fromSlot = (x: TimetableSlot) =>
  ({
    id: x.id,
    class_id: x.classId,
    day_of_week: x.dayOfWeek,
    period_number: x.periodNumber,
    subject_id: x.subjectId,
    room: x.roomNumber ?? null,
  }) satisfies Database['public']['Tables']['timetable_slots']['Insert'];

export const fromBell = (b: BellPeriod) =>
  ({
    class_id: b.classId,
    sort_order: b.periodNumber,
    period_number: b.periodNumber,
    starts: b.start,
    ends: b.end,
  }) satisfies Database['public']['Tables']['bell_periods']['Insert'];

/** save_timetable's arguments: one class's whole timetable. */
export const fromTimetable = (classId: ID, { slots, bells, settings }: ClassTimetable) => ({
  p_class: classId,
  p_slots: slots.map(fromSlot),
  p_bells: bells.map(fromBell),
  p_settings: {
    include_saturday: settings.includeSaturday,
    include_sunday: settings.includeSunday,
    lunch: settings.lunch ?? {},
    // Left out when this device hasn't loaded them: the server then keeps the class's dates.
    ...(settings.shortDays ? { short_days: settings.shortDays } : {}),
  },
});

/** Numbered periods only: the app's bell schedule has no breaks (lunch is the gap). */
export const toBells = (rows: Row<'bell_periods'>[]): BellPeriod[] =>
  rows
    .filter((r) => r.period_number !== null)
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((r) => ({
      classId: r.class_id,
      periodNumber: r.period_number!,
      start: hhmm(r.starts),
      end: hhmm(r.ends),
    }));

export const toSettings = (r: Row<'timetable_settings'>): TimetableSettings => ({
  classId: r.class_id,
  includeSaturday: r.include_saturday,
  includeSunday: r.include_sunday,
  lunch: Object.fromEntries(
    Object.entries((r.lunch ?? {}) as Record<string, number>).map(([d, p]) => [Number(d), p]),
  ),
  shortDays: r.short_days ?? [],
});

export const toRequest = (r: Row<'co_teacher_requests'>): CoTeacherRequest => ({
  id: r.id,
  classId: r.class_id,
  userId: r.user_id,
  createdAt: r.created_at,
});

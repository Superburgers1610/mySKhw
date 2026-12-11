// Data loading. With the real backend the app loads the signed-in user's rows after sign-in and on
// each visit; row-level security decides what comes back (a student gets only their own
// completions). Changes still go through services/realtime.
import type {
  BellPeriod,
  CoTeacherRequest,
  EntityData,
  ID,
  PlanBlock,
  TimetableSettings,
  TimetableSlot,
} from '@/domain/types';
import { format, subDays } from 'date-fns';
import { all } from '@/lib/all';
import { now } from '@/lib/clock';
import { createClient } from '../supabase';
import * as m from './mappers';

/** Everything the store holds for one user, as the server sees it. */
export interface Snapshot extends EntityData {
  userId: ID;
  isStaff: boolean;
  /** On school_admins: the Admin link and /admin. */
  isAdmin: boolean;
  timetable: Record<ID, TimetableSlot>;
  timetableSettings: Record<ID, TimetableSettings>;
  bellSchedule: BellPeriod[];
  coTeacherRequests: Record<ID, CoTeacherRequest>;
  planBlocks: Record<ID, PlanBlock>;
}

const byId = <T extends { id: ID }>(rows: T[]): Record<ID, T> =>
  Object.fromEntries(rows.map((r) => [r.id, r]));

/**
 * How far back the app loads (the Supabase Free plan's download budget): items due in the last
 * 30 days, everything later and everything undated. Older items stay on the server (and in the
 * calendar feed).
 */
const HISTORY_DAYS = 30;
const recent = () => {
  const from = format(subDays(now(), HISTORY_DAYS), 'yyyy-MM-dd');
  return `due_on.gte.${from},due_on.is.null`;
};

/** The signed-in user's data, or null when nobody is signed in. Any failed read throws, so the
 * caller never adopts half a snapshot. */
export async function loadSnapshot(): Promise<Snapshot | null> {
  const db = createClient();
  const { data: auth } = await db.auth.getUser();
  if (!auth.user) return null;
  const [
    profiles,
    classes,
    subjects,
    memberships,
    assignments,
    stats,
    completions,
    overrides,
    tasks,
    slots,
    settings,
    bells,
    requests,
    plans,
    staff,
    admin,
  ] = await Promise.all([
    // Each list can pass the 1,000-row cap over a school year (a teacher's completions first).
    all((a, b) => db.from('profiles').select().order('id').range(a, b)),
    all((a, b) => db.from('classes').select().order('id').range(a, b)),
    all((a, b) => db.from('subjects').select().order('id').range(a, b)),
    all((a, b) => db.from('memberships').select().order('id').range(a, b)),
    all((a, b) =>
      db.from('assignments').select().is('deleted_at', null).or(recent()).order('id').range(a, b),
    ),
    loadStats(),
    all((a, b) =>
      db
        .from('completions')
        .select('*, assignments!inner(due_on)')
        .or(recent(), { referencedTable: 'assignments' })
        .order('assignment_id')
        .order('user_id')
        .range(a, b),
    ),
    all((a, b) =>
      db.from('personal_overrides').select().order('user_id').order('assignment_id').range(a, b),
    ),
    all((a, b) => db.from('personal_tasks').select().order('id').range(a, b)),
    all((a, b) => db.from('timetable_slots').select().order('id').range(a, b)),
    all((a, b) => db.from('timetable_settings').select().order('class_id').range(a, b)),
    all((a, b) => db.from('bell_periods').select().order('id').range(a, b)),
    all((a, b) => db.from('co_teacher_requests').select().order('id').range(a, b)),
    all((a, b) =>
      db
        .from('plan_blocks')
        .select()
        .gte('day', format(subDays(now(), HISTORY_DAYS), 'yyyy-MM-dd'))
        .order('id')
        .range(a, b),
    ),
    db.rpc('am_i_staff'),
    db.rpc('am_i_admin'),
  ]);
  if (staff.error) throw new Error(staff.error.message);
  const me = auth.user;
  return {
    userId: me.id,
    isStaff: !!staff.data,
    // No answer (no admin functions in this database) means not an admin, not a failed load.
    isAdmin: !admin.error && !!admin.data,
    // Other people's addresses stay private; the app only needs the user's own.
    users: byId(profiles.map((r) => m.toUser(r, r.id === me.id ? (me.email ?? '') : ''))),
    classes: byId(classes.map(m.toClass)),
    subjects: byId(subjects.map(m.toSubject)),
    memberships: byId(memberships.map(m.toMembership)),
    assignments: byId(assignments.map(m.toAssignment)),
    stats,
    completions: byId(completions.map(m.toCompletion)),
    overrides: byId(overrides.map(m.toOverride)),
    personalTasks: byId(tasks.map(m.toPersonalTask)),
    timetable: byId(slots.map(m.toSlot)),
    timetableSettings: Object.fromEntries(settings.map((r) => [r.class_id, m.toSettings(r)])),
    bellSchedule: m.toBells(bells),
    coTeacherRequests: byId(requests.map(m.toRequest)),
    planBlocks: byId(plans.map(m.toPlanBlock)),
  };
}

/** The recent items' completion counts: the light refresh between full loads. */
export async function loadStats(): Promise<Record<ID, number>> {
  const db = createClient();
  const rows = await all((a, b) =>
    db
      .from('assignment_stats')
      .select('assignment_id, completion_count, assignments!inner(due_on)')
      .or(recent(), { referencedTable: 'assignments' })
      .order('assignment_id')
      .range(a, b),
  );
  return Object.fromEntries(rows.map((r) => [r.assignment_id, r.completion_count]));
}

/**
 * The change stamps of the user's classes and their own rows, as one string: when it matches the
 * last full load, nothing but the counts can have changed. Signed out: '' without asking, since the
 * table is members-only.
 */
export async function syncVersions(): Promise<string> {
  const db = createClient();
  if (!(await db.auth.getSession()).data.session) return '';
  const rows = await all((a, b) => db.from('sync_versions').select().order('id').range(a, b));
  return rows.map((r) => `${r.id}@${r.changed_at}`).join(',');
}

/** Who is signed in on this device, from the saved session (no request). Null when nobody is. */
export async function sessionUserId(): Promise<string | null> {
  return (await createClient().auth.getSession()).data.session?.user.id ?? null;
}

// ── Actions the server answers (RPCs, 06a): the store reloads its data after each ──

function must<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

/** The /join preview card: public facts only. Null when no class uses the code. */
export async function previewClass(code: string) {
  const rows = must(await createClient().rpc('preview_class', { p_code: code }));
  const r = rows?.[0];
  if (!r) return null;
  return {
    id: r.class_id,
    name: r.name,
    schoolYear: r.school_year,
    teacher: r.teacher_name ?? '',
    students: r.member_count,
    subjects: r.subject_count,
    dueThisWeek: r.due_this_week,
  };
}

/** Join with a code: students join, staff send a co-teacher request. */
export async function joinClass(code: string) {
  return must(await createClient().rpc('join_class', { p_code: code })) as {
    kind: 'joined' | 'requested' | 'already' | 'notFound';
    classId?: ID;
  };
}

/** Staff only: the server makes the code, the default bells and the owner's membership. */
export async function createClass(
  name: string,
  schoolYear: string,
  subjects: { name: string; color: string }[],
): Promise<ID> {
  const room = must(
    await createClient().rpc('create_class', {
      p_name: name,
      p_school_year: schoolYear,
      p_subjects: subjects,
    }),
  );
  return room!.id;
}

/** Owner adds a staff member by school email. */
export async function addCoTeacher(classId: ID, email: string) {
  return must(await createClient().rpc('add_coteacher', { p_class: classId, p_email: email })) as
    'added' | 'already' | 'notStaff' | 'notSignedUp';
}

/** Owner approves or declines a co-teacher request. */
export async function resolveCoTeacherRequest(requestId: ID, approve: boolean) {
  must(
    await createClient().rpc('resolve_coteacher_request', {
      p_request: requestId,
      p_approve: approve,
    }),
  );
}

type IcsOptions = {
  includePersonal: boolean;
  includeAnnouncements: boolean;
  includeEvents: boolean;
};

/** The calendar link: this user's token and options, made on first use or when reset. */
export async function calendarLink(reset = false): Promise<{ token: string; ics: IcsOptions }> {
  const db = createClient();
  if (reset) must(await db.rpc('reset_calendar_token'));
  const read = async () => must(await db.from('calendar_tokens').select().maybeSingle());
  let row = await read();
  if (!row?.token) {
    must(await db.rpc('reset_calendar_token'));
    row = (await read())!;
  }
  return {
    token: row.token!,
    ics: {
      includePersonal: row.include_personal,
      includeAnnouncements: row.include_announcements,
      includeEvents: row.include_events,
    },
  };
}

/** When a calendar app last fetched the link; null = never. */
export async function calendarLastFetched(): Promise<string | null> {
  const row = must(
    await createClient().from('calendar_tokens').select('last_fetched_at').maybeSingle(),
  );
  return row?.last_fetched_at ?? null;
}

/** What the calendar link includes; row-level security limits it to the user's own row. */
export async function saveIcsOptions(o: IcsOptions) {
  must(
    await createClient()
      .from('calendar_tokens')
      .update({
        include_personal: o.includePersonal,
        include_announcements: o.includeAnnouncements,
        include_events: o.includeEvents,
      })
      .not('user_id', 'is', null),
  );
}

/** Delete account: 'ownsClasses' when active classes must be archived or handed over first. */
export async function deleteAccount(): Promise<'deleted' | 'ownsClasses'> {
  const res = await fetch('/api/account/delete', { method: 'POST' });
  if (res.status === 409) return 'ownsClasses';
  if (!res.ok) throw new Error(`delete failed: ${res.status}`);
  return 'deleted';
}

/** The notices this user hid. Null when the database gives no answer (e.g. the table is missing). */
export async function loadDismissals(): Promise<string[] | null> {
  const { data, error } = await createClient().from('notice_dismissals').select('assignment_id');
  return error ? null : data.map((r) => r.assignment_id);
}

// The single reducer for server-like changes. Pure: returns only the tables that changed.
import type {
  BellPeriod,
  CoTeacherRequest,
  EntityData,
  ID,
  PlanBlock,
  RealtimeEvent,
  TimetableSettings,
  TimetableSlot,
} from '@/domain/types';

type Tables = Pick<
  EntityData,
  | 'users'
  | 'classes'
  | 'assignments'
  | 'completions'
  | 'overrides'
  | 'personalTasks'
  | 'memberships'
  | 'subjects'
  | 'stats'
> & {
  timetable: Record<ID, TimetableSlot>;
  timetableSettings: Record<ID, TimetableSettings>;
  bellSchedule: BellPeriod[];
  coTeacherRequests: Record<ID, CoTeacherRequest>;
  planBlocks: Record<ID, PlanBlock>;
  /** Hidden notices by user; optional for callers that only hold the data tables. */
  dismissedNotices?: Record<ID, ID[]>;
};

/** A known class count moves with the completion rows this client receives. */
const bump = (s: Tables, id: ID, by: 1 | -1): Partial<Tables> =>
  s.stats?.[id] === undefined ? {} : { stats: { ...s.stats, [id]: Math.max(0, s.stats[id] + by) } };

const without = <T>(table: Record<ID, T>, keep: (row: T) => boolean): Record<ID, T> =>
  Object.fromEntries(Object.entries(table).filter(([, row]) => keep(row)));

const byId = <T extends { id: ID }>(rows: T[]): Record<ID, T> =>
  Object.fromEntries(rows.map((r) => [r.id, r]));

/** Replaces one class's rows in a table with `rows`. */
const replaceClass = <T extends { id: ID; classId: ID }>(
  table: Record<ID, T>,
  classId: ID,
  rows: T[],
): Record<ID, T> => ({ ...without(table, (x) => x.classId !== classId), ...byId(rows) });

export function applyEvent(s: Tables, event: RealtimeEvent): Partial<Tables> {
  switch (event.type) {
    case 'ASSIGNMENT_CREATED':
    case 'ASSIGNMENT_UPDATED':
      return { assignments: { ...s.assignments, [event.assignment.id]: event.assignment } };
    case 'ASSIGNMENT_DELETED': {
      // Soft delete: completions and overrides stay, so Undo (re-creating the item) restores the
      // progress without re-sending completions. The server keeps them too.
      const { [event.assignmentId]: _gone, ...assignments } = s.assignments;
      return { assignments };
    }
    case 'TASK_COMPLETED': {
      const { completion: c } = event;
      // One completion per (item, user); re-applying the same event is harmless.
      const rest = without(
        s.completions,
        (x) => !(x.assignmentId === c.assignmentId && x.userId === c.userId),
      );
      const isNew = Object.keys(rest).length === Object.keys(s.completions).length;
      return {
        completions: { ...rest, [c.id]: c },
        ...(isNew && !event.counted ? bump(s, c.assignmentId, 1) : {}),
      };
    }
    case 'TASK_UNCOMPLETED': {
      const completions = without(
        s.completions,
        (x) => !(x.assignmentId === event.assignmentId && x.userId === event.userId),
      );
      const removed = Object.keys(completions).length < Object.keys(s.completions).length;
      return { completions, ...(removed && !event.counted ? bump(s, event.assignmentId, -1) : {}) };
    }
    case 'SUBJECT_CREATED':
      return { subjects: { ...s.subjects, [event.subject.id]: event.subject } };
    case 'MEMBERSHIP_UPDATED':
      return { memberships: { ...s.memberships, [event.membership.id]: event.membership } };
    case 'MEMBERSHIP_REMOVED': {
      const { [event.membershipId]: _gone, ...memberships } = s.memberships;
      return { memberships };
    }
    case 'CLASS_CREATED': {
      const { classRoom: c, membership: m } = event;
      return {
        classes: { ...s.classes, [c.id]: c },
        subjects: replaceClass(s.subjects, c.id, event.subjects),
        memberships: { ...s.memberships, [m.id]: m },
        timetableSettings: {
          ...s.timetableSettings,
          [c.id]: { classId: c.id, includeSaturday: false, includeSunday: false },
        },
      };
    }
    case 'CLASS_UPDATED':
      return { classes: { ...s.classes, [event.classRoom.id]: event.classRoom } };
    case 'COTEACHER_REQUESTED':
      return {
        coTeacherRequests: { ...s.coTeacherRequests, [event.request.id]: event.request },
      };
    case 'COTEACHER_REQUEST_RESOLVED': {
      const { [event.requestId]: _gone, ...coTeacherRequests } = s.coTeacherRequests;
      return { coTeacherRequests };
    }
    case 'USER_UPDATED':
      return { users: { ...s.users, [event.user.id]: event.user } };
    case 'PERSONAL_TASK_UPSERTED':
      return { personalTasks: { ...s.personalTasks, [event.task.id]: event.task } };
    case 'PERSONAL_TASK_DELETED': {
      const { [event.taskId]: _gone, ...personalTasks } = s.personalTasks;
      return { personalTasks };
    }
    case 'OVERRIDE_SET': {
      const o = event.override;
      const rest = without(
        s.overrides,
        (x) => !(x.assignmentId === o.assignmentId && x.userId === o.userId),
      );
      return { overrides: { ...rest, [o.id]: o } };
    }
    case 'NOTICE_DISMISSED': {
      const mine = s.dismissedNotices?.[event.userId] ?? [];
      if (mine.includes(event.assignmentId)) return {};
      return {
        dismissedNotices: { ...s.dismissedNotices, [event.userId]: [...mine, event.assignmentId] },
      };
    }
    case 'OVERRIDE_CLEARED':
      return {
        overrides: without(
          s.overrides,
          (x) => !(x.assignmentId === event.assignmentId && x.userId === event.userId),
        ),
      };
    case 'PLAN_SET':
      return { planBlocks: { ...s.planBlocks, [event.block.id]: event.block } };
    case 'PLAN_REMOVED': {
      const { [event.blockId]: _gone, ...planBlocks } = s.planBlocks;
      return { planBlocks };
    }
    // Class-channel counts with no identities (completion privacy): what students get about classmates.
    case 'STATS_UPDATED':
      return { stats: { ...s.stats, [event.assignmentId]: event.count } };
    case 'TIMETABLE_UPDATED':
      return {
        timetable: replaceClass(s.timetable, event.classId, event.slots),
        bellSchedule: [
          ...s.bellSchedule.filter((b) => b.classId !== event.classId),
          ...event.bells,
        ],
        timetableSettings: { ...s.timetableSettings, [event.classId]: event.settings },
      };
    case 'SUBJECTS_UPDATED':
      return { subjects: replaceClass(s.subjects, event.classId, event.subjects) };
    default: {
      const unreachable: never = event;
      return unreachable;
    }
  }
}

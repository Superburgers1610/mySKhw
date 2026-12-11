// Derived data for components. Selectors that return new arrays are meant for
// useAppStore(useShallow(...)) so components re-render only when the result changes.
// Completion privacy: only selectRoster and selectStudentSummaries map completions to people.
// They check completions.viewRoster themselves, and ESLint lets only components/teacher/ import them.
import { isStaffEmail } from '@/domain/auth';
import { can, effectiveRole, isEligibleRole, type ClassRole } from '@/domain/permissions';
import { buildRoster, overviewStats, studentSummaries, type ClassSnapshot } from '@/domain/roster';
import type { ClassRoom, EntityData, ID, Roster, StudentSummary, Subject } from '@/domain/types';
import type { AppState } from './index';
import { ADMIN_EMAILS, STAFF_EMAILS } from './demo';

type RoleSlices = Pick<AppState, 'memberships' | 'classes' | 'session' | 'dev'>;

/**
 * The signed-in user's role in a class (owner, co-teacher, manager, student), with the Role
 * Simulator's override. Every permission check goes through this and can().
 */
export function roleInClass(s: RoleSlices, classId: ID | null | undefined): ClassRole | null {
  // Archived classes are read-only: no role, so they never count as teaching or managing.
  if (!classId || !s.session.userId || s.classes[classId]?.archived) return null;
  const m = Object.values(s.memberships).find(
    (x) => x.classId === classId && x.userId === s.session.userId,
  );
  return effectiveRole(
    m?.role,
    s.classes[classId]?.ownerId === s.session.userId,
    s.dev.roleOverride[classId],
  );
}

/**
 * Staff may create classes and co-teach. The real backend answers from the database
 * (session.staff); the mock checks its own staff list.
 */
export const selectIsStaff = (s: Pick<AppState, 'session' | 'users'>): boolean =>
  s.session.staff ?? isStaffEmail(s.users[s.session.userId ?? '']?.email ?? '', STAFF_EMAILS);

/** School admins run the school's classes at /admin. The mock checks its own list. */
export const selectIsAdmin = (s: Pick<AppState, 'session' | 'users'>): boolean =>
  s.session.admin ?? ADMIN_EMAILS.includes(s.users[s.session.userId ?? '']?.email ?? '');

/** The signed-in user's non-archived classes. */
export const selectMyClasses = (s: AppState): ClassRoom[] =>
  Object.values(s.memberships)
    .filter((m) => m.userId === s.session.userId)
    .map((m) => s.classes[m.classId])
    .filter((c): c is ClassRoom => c !== undefined && !c.archived);

/** Classes where the user may post class items: managers and teachers, with the Role Simulator. */
export const selectPostableClasses = (s: AppState): ClassRoom[] =>
  selectMyClasses(s).filter((c) => can(roleInClass(s, c.id), 'item.create'));

/**
 * Classes the user teaches, with their student count, for the desktop "Your classes" list. Counts
 * only, no names (completion privacy). It builds new objects, so memoize it over the slices it reads
 * (useShallow on the result would loop).
 */
export const selectTeachingClasses = (
  s: RoleSlices,
): { id: ID; name: string; students: number; owner: boolean }[] =>
  Object.values(s.memberships)
    .filter((m) => m.userId === s.session.userId && can(roleInClass(s, m.classId), 'overview.view'))
    .map((m) => s.classes[m.classId])
    .filter((c): c is ClassRoom => c !== undefined && !c.archived)
    .map((c) => ({
      id: c.id,
      name: c.name,
      owner: c.ownerId === s.session.userId,
      students: Object.values(s.memberships).filter(
        (x) => x.classId === c.id && isEligibleRole(x.role),
      ).length,
    }));

/** Subjects of one class, or of all the user's classes (hub subject chips). */
export const selectMySubjects =
  (classId: ID | null) =>
  (s: AppState): Subject[] => {
    const mine = new Set(selectMyClasses(s).map((c) => c.id));
    return Object.values(s.subjects)
      .filter((x) => (classId ? x.classId === classId : mine.has(x.classId)))
      .sort((a, b) => a.classId.localeCompare(b.classId) || a.sortOrder - b.sortOrder);
  };

/** Weekend days any of the user's classes has enabled, for the workload strip. */
export const selectWeekend = (
  s: AppState,
): { includeSaturday: boolean; includeSunday: boolean } => {
  const settings = selectMyClasses(s).map((c) => s.timetableSettings[c.id]);
  return {
    includeSaturday: settings.some((x) => x?.includeSaturday),
    includeSunday: settings.some((x) => x?.includeSunday),
  };
};

/**
 * The entity tables, for domain functions such as buildFeedItems (which only turns completions into
 * anonymous counts). Components must not read completion rows themselves (completion privacy).
 */
export const selectEntityData = (s: AppState): EntityData => ({
  users: s.users,
  classes: s.classes,
  subjects: s.subjects,
  memberships: s.memberships,
  assignments: s.assignments,
  completions: s.completions,
  overrides: s.overrides,
  personalTasks: s.personalTasks,
  stats: s.stats,
});

/** What the teacher-only selectors read; pick it with useShallow and memoize the result. */
export type TeacherSlices = RoleSlices & Pick<AppState, 'assignments' | 'users' | 'completions'>;
export const selectTeacherSlices = (s: AppState): TeacherSlices => ({
  memberships: s.memberships,
  classes: s.classes,
  session: s.session,
  dev: s.dev,
  assignments: s.assignments,
  users: s.users,
  completions: s.completions,
});

const canSeeRoster = (s: TeacherSlices, classId: ID) =>
  can(roleInClass(s, classId), 'completions.viewRoster');

function snapshot(s: TeacherSlices, classId: ID): ClassSnapshot {
  return {
    classId,
    assignments: Object.values(s.assignments).filter((a) => a.classId === classId),
    memberships: Object.values(s.memberships),
    users: s.users,
    completions: Object.values(s.completions),
  };
}

/** TEACHER-ONLY: who has done an item. Null for anyone who may not see rosters. */
export function selectRoster(s: TeacherSlices, assignmentId: ID, locale: string): Roster | null {
  const a = s.assignments[assignmentId];
  if (!a || !canSeeRoster(s, a.classId)) return null;
  return buildRoster(
    a,
    Object.values(s.memberships),
    s.users,
    Object.values(s.completions).filter((c) => c.assignmentId === assignmentId),
    locale,
  );
}

/** TEACHER-ONLY: the Students tab, most overdue first. Null without the permission. */
export function selectStudentSummaries(
  s: TeacherSlices,
  classId: ID,
  now: Date,
  locale: string,
): StudentSummary[] | null {
  if (!canSeeRoster(s, classId)) return null;
  return studentSummaries(snapshot(s, classId), now, locale).sort(
    (a, b) => b.overdueCount - a.overdueCount,
  );
}

/** Overview tiles: counts only. Null for anyone who can't open the overview. */
export function selectOverviewStats(s: TeacherSlices, classId: ID, now: Date) {
  if (!can(roleInClass(s, classId), 'overview.view')) return null;
  return overviewStats(snapshot(s, classId), now);
}

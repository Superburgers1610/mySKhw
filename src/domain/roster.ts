// TEACHER-ONLY data. Reachable from the UI only through selectRoster /
// selectStudentSummaries, which are gated by 'completions.viewRoster' and importable only in
// components/teacher/. Personal tasks and personal due dates are never used here.
import { subDays, addDays } from 'date-fns';
import { isPastDue, isTask } from './feed';
import { eligibleUserIds } from './progress';
import type { Assignment, Completion, ID, Membership, Roster, StudentSummary, User } from './types';

const byName = (collator: Intl.Collator) => (a: { name: string }, b: { name: string }) =>
  collator.compare(a.name, b.name);

/** Done (with time) and Not yet, both alphabetical. No ordinals anywhere. */
export function buildRoster(
  assignment: Assignment,
  memberships: Membership[],
  users: Record<ID, User>,
  completions: Completion[],
  locale = 'en',
): Roster {
  const eligible = eligibleUserIds(memberships, assignment.classId);
  const doneAt = new Map(
    completions
      .filter((c) => c.assignmentId === assignment.id && eligible.has(c.userId))
      .map((c) => [c.userId, c.completedAt]),
  );
  const sort = byName(new Intl.Collator(locale));
  const name = (id: ID) => users[id]?.fullName ?? '';
  return {
    assignmentId: assignment.id,
    done: [...doneAt]
      .map(([userId, completedAt]) => ({ userId, name: name(userId), completedAt }))
      .sort(sort),
    notYet: [...eligible]
      .filter((id) => !doneAt.has(id))
      .map((userId) => ({ userId, name: name(userId) }))
      .sort(sort),
  };
}

export interface ClassSnapshot {
  classId: ID;
  assignments: Assignment[];
  memberships: Membership[];
  users: Record<ID, User>;
  completions: Completion[];
}

/**
 * Students tab: per student, completion rate for items due in the last 14 days,
 * overdue count (class due date passed, not done) and items due in the next 7 days. Items due
 * before a student joined don't count against them.
 */
export function studentSummaries(s: ClassSnapshot, now: Date, locale = 'en'): StudentSummary[] {
  const tasks = s.assignments.filter((a) => a.classId === s.classId && isTask(a) && a.dueDate);
  const time = (a: Assignment) => new Date(a.dueDate!).getTime();
  const from14 = subDays(now, 14).getTime();
  const to7 = addDays(now, 7).getTime();
  const pastDue = (a: Assignment) => isPastDue(a.dueDate!, a.allDay, now);
  const recent = tasks.filter((a) => time(a) >= from14 && pastDue(a));
  const past = tasks.filter(pastDue);
  const dueSoon = tasks.filter((a) => !pastDue(a) && time(a) <= to7).length;
  const done = new Set(s.completions.map((c) => `${c.assignmentId}|${c.userId}`));

  const joined = new Map(
    s.memberships.filter((m) => m.classId === s.classId).map((m) => [m.userId, m.joinedAt]),
  );
  return [...eligibleUserIds(s.memberships, s.classId)]
    .map((userId) => {
      const has = (a: Assignment) => done.has(`${a.id}|${userId}`);
      const since = new Date(joined.get(userId) ?? 0).getTime();
      const mine = (a: Assignment) => time(a) >= since;
      const due = recent.filter(mine);
      return {
        userId,
        name: s.users[userId]?.fullName ?? '',
        completionRate14d: due.length
          ? Math.round((due.filter(has).length / due.length) * 100)
          : null,
        overdueCount: past.filter((a) => mine(a) && !has(a)).length,
        dueNext7d: dueSoon,
      };
    })
    .sort(byName(new Intl.Collator(locale)));
}

/** Overview tiles: items due this week, average completion of the last 7 days, students behind. */
export function overviewStats(s: ClassSnapshot, now: Date) {
  const tasks = s.assignments.filter((a) => a.classId === s.classId && isTask(a) && a.dueDate);
  const time = (a: Assignment) => new Date(a.dueDate!).getTime();
  const pastDue = (a: Assignment) => isPastDue(a.dueDate!, a.allDay, now);
  const eligible = eligibleUserIds(s.memberships, s.classId);
  const last7 = tasks.filter((a) => pastDue(a) && time(a) >= subDays(now, 7).getTime());
  const rate = (a: Assignment) =>
    eligible.size
      ? s.completions.filter((c) => c.assignmentId === a.id && eligible.has(c.userId)).length /
        eligible.size
      : 0;
  return {
    dueNext7d: tasks.filter((a) => !pastDue(a) && time(a) <= addDays(now, 7).getTime()).length,
    avgCompletion7d: last7.length
      ? Math.round((last7.reduce((sum, a) => sum + rate(a), 0) / last7.length) * 100)
      : null,
    studentsBehind: studentSummaries(s, now).filter((x) => x.overdueCount >= 2).length,
  };
}

// Anonymous completion progress. Returns counts only, never who, when or in what order.
import { isEligibleRole } from './permissions';
import type { ClassProgress, Completion, ID, Membership } from './types';

/** Members counted in the denominator: Students + Student Managers. */
export function eligibleUserIds(memberships: Iterable<Membership>, classId: ID): Set<ID> {
  const ids = new Set<ID>();
  for (const m of memberships)
    if (m.classId === classId && isEligibleRole(m.role)) ids.add(m.userId);
  return ids;
}

/** "12 of 28 done · 43%". Completions by non-members or teachers are ignored. */
export function classProgress(
  completions: Iterable<Pick<Completion, 'userId'>>,
  eligible: ReadonlySet<ID>,
): ClassProgress {
  const done = new Set<ID>();
  for (const c of completions) if (eligible.has(c.userId)) done.add(c.userId);
  const count = done.size;
  return {
    count,
    eligible: eligible.size,
    percent: eligible.size ? Math.round((count / eligible.size) * 100) : 0,
  };
}

/** assignmentId → completing userIds, built once per render instead of scanning per item. */
export function completersByAssignment(completions: Iterable<Completion>): Map<ID, Set<ID>> {
  const map = new Map<ID, Set<ID>>();
  for (const c of completions) {
    let set = map.get(c.assignmentId);
    if (!set) map.set(c.assignmentId, (set = new Set()));
    set.add(c.userId);
  }
  return map;
}

// Capability matrix. The ONLY place roles map to permissions:
// components use can() / <Can> / useCan(), never role strings.
import type { Role } from './types';

/**
 * A member's role in one class: a teacher is either the class's owner or a co-teacher. Stored
 * memberships keep `TEACHER`; ownership is `ownerId`.
 */
export type ClassRole = 'STUDENT' | 'STUDENT_MANAGER' | 'CO_TEACHER' | 'OWNER';

export type Capability =
  | 'item.create'
  | 'item.edit'
  | 'item.delete'
  | 'timetable.edit'
  | 'subjects.manage'
  | 'members.promote'
  | 'coTeachers.manage'
  | 'class.archive'
  | 'class.regenerateCode'
  | 'class.leave'
  | 'item.complete'
  | 'item.override'
  | 'completions.viewRoster'
  | 'overview.view';

const MANAGE: Capability[] = [
  'item.create',
  'item.edit',
  'item.delete',
  'timetable.edit',
  'subjects.manage',
];
// Teachers don't check off or override items; only teachers see rosters.
const TEACH: Capability[] = [
  ...MANAGE,
  'members.promote',
  'completions.viewRoster',
  'overview.view',
];

const MATRIX: Record<ClassRole, readonly Capability[]> = {
  STUDENT: ['item.complete', 'item.override', 'class.leave'],
  STUDENT_MANAGER: ['item.complete', 'item.override', 'class.leave', ...MANAGE],
  CO_TEACHER: [...TEACH, 'class.leave'],
  // The owner can't leave (they archive instead).
  OWNER: [...TEACH, 'coTeachers.manage', 'class.regenerateCode', 'class.archive'],
};

export const can = (role: ClassRole | null | undefined, cap: Capability): boolean =>
  !!role && MATRIX[role].includes(cap);

/** A stored membership role as a class role: a teacher is the owner or a co-teacher. */
export const classRole = (role: Role, isOwner: boolean): ClassRole =>
  role === 'TEACHER' ? (isOwner ? 'OWNER' : 'CO_TEACHER') : role;

/** The Role Simulator override wins for its class. `null` = not a member. */
export const effectiveRole = (
  membershipRole: Role | null | undefined,
  isOwner: boolean,
  override?: ClassRole,
): ClassRole | null => (membershipRole ? (override ?? classRole(membershipRole, isOwner)) : null);

/** Roles counted in the completion denominator. */
export const isEligibleRole = (role: Role): boolean => can(classRole(role, false), 'item.complete');

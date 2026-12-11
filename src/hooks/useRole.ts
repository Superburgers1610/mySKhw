import { can, type Capability, type ClassRole } from '@/domain/permissions';
import type { ID } from '@/domain/types';
import { useAppStore } from '@/store';
import { roleInClass } from '@/store/selectors';

/** The user's role in a class (owner, co-teacher, manager, student), including the Role Simulator. */
export function useEffectiveRole(classId: ID | null | undefined): ClassRole | null {
  return useAppStore((s) => roleInClass(s, classId));
}

/** Permission check for one class. Components never compare role strings. */
export function useCan(cap: Capability, classId: ID | null | undefined): boolean {
  return can(useEffectiveRole(classId), cap);
}

/** True if the user has `cap` in at least one of their classes. */
export function useCanInAnyClass(cap: Capability): boolean {
  return useAppStore((s) =>
    Object.values(s.memberships).some(
      (m) => m.userId === s.session.userId && can(roleInClass(s, m.classId), cap),
    ),
  );
}

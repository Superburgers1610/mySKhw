import type { ID } from '@/domain/types';
import { useAppStore } from '@/store';
import { selectMyClasses } from '@/store/selectors';

/** The class in view (timetable, class page, teacher overview): the active one, else the first. */
export function useActiveClass(): ID | null {
  return useAppStore((s) => {
    const mine = selectMyClasses(s);
    return mine.find((c) => c.id === s.ui.activeClassId)?.id ?? mine[0]?.id ?? null;
  });
}

'use client';

// TEACHER-ONLY hooks: the one place components reach rosters (only a class's teachers see who
// finished what). Every selector here checks completions.viewRoster itself, and ESLint allows
// importing them only in components/teacher/.
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useLocale } from 'next-intl';
import { useCallback, useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import type { ID } from '@/domain/types';
import { useAppStore } from '@/store';
import {
  selectOverviewStats,
  selectRoster,
  selectStudentSummaries,
  selectTeacherSlices,
} from '@/store/selectors';

const useSlices = () => useAppStore(useShallow(selectTeacherSlices));

export function useRoster(assignmentId: ID | null) {
  const slices = useSlices();
  const locale = useLocale();
  return useMemo(
    () => (assignmentId ? selectRoster(slices, assignmentId, locale) : null),
    [slices, assignmentId, locale],
  );
}

export function useStudentSummaries(classId: ID, now: Date) {
  const slices = useSlices();
  const locale = useLocale();
  return useMemo(
    () => selectStudentSummaries(slices, classId, now, locale) ?? [],
    [slices, classId, now, locale],
  );
}

/** Overview tiles per class (the band switcher shows them for every class too). */
export function useOverviewStats(now: Date) {
  const slices = useSlices();
  return useCallback((classId: ID) => selectOverviewStats(slices, classId, now), [slices, now]);
}

/** `?tab=students` and `?roster=<id>` (deep links, and Back closes the roster). */
export function useOverviewParams() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const set = useCallback(
    (key: string, value: string | null, push = false) => {
      const next = new URLSearchParams(params.toString());
      if (value) next.set(key, value);
      else next.delete(key);
      const q = next.toString();
      const href = q ? `${pathname}?${q}` : pathname;
      if (push) router.push(href, { scroll: false });
      else router.replace(href, { scroll: false });
    },
    [params, pathname, router],
  );
  return {
    tab: params.get('tab') === 'students' ? ('students' as const) : ('items' as const),
    rosterId: params.get('roster'),
    setTab: (tab: 'items' | 'students') => set('tab', tab === 'items' ? null : tab),
    openRoster: (id: ID) => set('roster', id, !params.get('roster')),
    closeRoster: () => set('roster', null),
  };
}

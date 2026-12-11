'use client';

import { useActiveClass } from '@/hooks/useActiveClass';
import { useHydrated } from '@/hooks/useHydrated';
import { useCan } from '@/hooks/useRole';
import { StudentHub } from '@/components/hub/StudentHub';
import { TeacherOverview } from '@/components/teacher/TeacherOverview';

/** `/dashboard`: the teacher overview for the class's teachers, the hub for everyone else. */
export function Dashboard() {
  const hydrated = useHydrated();
  const classId = useActiveClass();
  const teacher = useCan('overview.view', classId);
  return hydrated && teacher && classId ? <TeacherOverview classId={classId} /> : <StudentHub />;
}

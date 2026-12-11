import { Suspense } from 'react';
import { Planner } from '@/components/planner/Planner';

export default function PlanPage() {
  return (
    <Suspense>
      <Planner />
    </Suspense>
  );
}

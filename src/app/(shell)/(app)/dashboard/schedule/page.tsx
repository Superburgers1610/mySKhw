import { Suspense } from 'react';
import { Schedule } from '@/components/schedule/Schedule';

export default function SchedulePage() {
  return (
    <Suspense>
      <Schedule />
    </Suspense>
  );
}

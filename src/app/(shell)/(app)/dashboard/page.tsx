import { Suspense } from 'react';
import { Dashboard } from '@/components/shell/Dashboard';

export default function DashboardPage() {
  return (
    <Suspense>
      <Dashboard />
    </Suspense>
  );
}

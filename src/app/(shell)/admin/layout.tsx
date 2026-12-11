import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AdminShell } from '@/components/admin/AdminShell';
import { GateSkeleton } from '@/components/shell/AuthGate';

export const metadata: Metadata = { robots: { index: false } };

// The school admin panel. Static pages like the app's: the gate reads the URL.
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<GateSkeleton />}>
      <AdminShell>{children}</AdminShell>
    </Suspense>
  );
}

import { Suspense } from 'react';
import { AppNav } from '@/components/shell/AppNav';
import { AuthGate, GateSkeleton, OfflineBanner } from '@/components/shell/AuthGate';

// App shell, behind the route guard. Its pages are static: the guard reads the
// URL (useSearchParams), so their prerendered HTML is this fallback, the same band the guard shows.
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Suspense fallback={<GateSkeleton />}>
        <AuthGate>
          <OfflineBanner />
          <div className="app-ground min-h-dvh pb-(--nav-h) lg:pl-60">{children}</div>
          <AppNav />
        </AuthGate>
      </Suspense>
    </>
  );
}

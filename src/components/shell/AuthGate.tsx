'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, type ReactNode } from 'react';
import { useHydrated } from '@/hooks/useHydrated';
import { useAppStore } from '@/store';
import { selectIsAdmin, selectMyClasses } from '@/store/selectors';

/**
 * Where a signed-in user belongs: their class pages, or onboarding without a class. An admin
 * without a class (the support account) goes to /admin. A class link (/join?code=…) opens after
 * sign-in either way; a bare /join adds nothing, so someone already placed in a class skips the code.
 */
export function useForward() {
  const router = useRouter();
  const hasClass = useAppStore((s) => selectMyClasses(s).length > 0);
  const admin = useAppStore(selectIsAdmin);
  return (raw: string | null) => {
    const join = raw?.startsWith('/join');
    const next = join && !raw?.includes('code=') ? null : raw;
    router.replace(
      join && next
        ? next
        : hasClass
          ? (next ?? '/dashboard')
          : admin
            ? next?.startsWith('/admin')
              ? next
              : '/admin'
            : '/onboarding',
    );
  };
}

/**
 * Route protection for /dashboard/** and /settings/**: no session goes to /login?next=…, no class
 * goes to /onboarding. Until the persisted store has loaded it shows the band, never the wrong page.
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const hydrated = useHydrated();
  const signedIn = useAppStore((s) => s.session.userId !== null);
  const hasClass = useAppStore((s) => selectMyClasses(s).length > 0);
  const allowed = hydrated && signedIn && hasClass;

  useEffect(() => {
    if (!hydrated || allowed) return;
    const here = search ? `${pathname}?${search}` : pathname;
    router.replace(signedIn ? '/onboarding' : `/login?next=${encodeURIComponent(here)}`);
  }, [hydrated, allowed, signedIn, pathname, search, router]);

  if (allowed) return children;
  return <GateSkeleton />;
}

/** The band while the store loads; also the static HTML of every app page ((app)/layout.tsx). */
export function GateSkeleton() {
  const t = useTranslations('shell');
  return (
    <div aria-busy="true" aria-label={t('loading')} className="min-h-dvh">
      <div className="h-36 bg-band lg:hidden" />
    </div>
  );
}

/** "Offline" banner: in the page flow at the top, never floating at the bottom. */
export function OfflineBanner() {
  const t = useTranslations('shell');
  const offline = useAppStore((s) => !s.dev.online);
  if (!offline) return null;
  return (
    <p
      role="status"
      className="bg-big-bg px-4 py-2 pt-[calc(8px+env(safe-area-inset-top))] text-center text-small font-medium text-big-fg lg:pl-62"
    >
      {t('offline')}
    </p>
  );
}

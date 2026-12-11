'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  BackIcon,
  ClassIcon,
  ClockIcon,
  HubIcon,
  PersonIcon,
  ShieldIcon,
} from '@/components/icons';
import { GateSkeleton } from '@/components/shell/AuthGate';
import { NotFound } from '@/components/shell/NotFound';
import { Wordmark } from '@/components/shell/Wordmark';
import { Button } from '@/components/ui/Button';
import { cx } from '@/components/ui/cx';
import { useHydrated } from '@/hooks/useHydrated';
import { SCHOOL_EMAIL_DOMAINS } from '@/lib/brand';
import { seedMockAdmin, type AdminError } from '@/services/admin';
import { USE_SUPABASE } from '@/services/supabase';
import { useAppStore } from '@/store';
import { ADMIN_EMAILS, STAFF_EMAILS } from '@/store/demo';
import { selectIsAdmin, selectMyClasses } from '@/store/selectors';
import { useToasts } from '@/store/toasts';

const TABS = [
  ['/admin', 'classes', ClassIcon],
  ['/admin/people', 'people', PersonIcon],
  ['/admin/import', 'import', HubIcon],
  ['/admin/settings', 'settings', ShieldIcon],
  ['/admin/log', 'log', ClockIcon],
] as const;

/**
 * /admin: school admins only. Signed out goes to sign-in and back; signed in but not an admin gets
 * the 404 page. The database refuses them anyway: every admin function checks school_admins.
 */
export function AdminShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const hydrated = useHydrated();
  const signedIn = useAppStore((s) => s.session.userId !== null);
  const admin = useAppStore(selectIsAdmin);
  // The real flag arrives with the first load after sign-in; until then, wait.
  const known = useAppStore((s) => !USE_SUPABASE || s.session.admin !== undefined);
  useEffect(() => {
    if (!hydrated || signedIn) return;
    const here = search ? `${pathname}?${search}` : pathname;
    router.replace(`/login?next=${encodeURIComponent(here)}`);
  }, [hydrated, signedIn, pathname, search, router]);

  if (!hydrated || !signedIn || !known) return <GateSkeleton />;
  if (!admin) return <NotFound />;
  // The mock takes its copy of the demo here, before any page asks it (once; later calls are no-ops).
  if (!USE_SUPABASE) {
    const s = useAppStore.getState();
    seedMockAdmin({
      me: s.users[s.session.userId ?? '']?.email ?? '',
      classes: Object.values(s.classes),
      users: Object.values(s.users),
      memberships: Object.values(s.memberships),
      subjects: Object.values(s.subjects),
      slots: Object.values(s.timetable),
      bells: s.bellSchedule,
      timetableSettings: Object.values(s.timetableSettings),
      items: Object.values(s.assignments).reduce<Record<string, number>>((n, a) => {
        if (a.subjectId) n[a.subjectId] = (n[a.subjectId] ?? 0) + 1;
        return n;
      }, {}),
      staff: STAFF_EMAILS,
      admins: ADMIN_EMAILS,
      domains: SCHOOL_EMAIL_DOMAINS,
    });
  }
  return <AdminFrame>{children}</AdminFrame>;
}

function AdminFrame({ children }: { children: ReactNode }) {
  const t = useTranslations('admin');
  const router = useRouter();
  const pathname = usePathname();
  const hasClass = useAppStore((s) => selectMyClasses(s).length > 0);
  const signOut = useAppStore((s) => s.signOut);
  const active = (href: string) =>
    href === '/admin'
      ? pathname === href || pathname.startsWith('/admin/class')
      : pathname.startsWith(href);
  const signOutNow = () => {
    signOut();
    router.replace('/login');
  };
  return (
    <div className="app-ground min-h-dvh lg:pl-60">
      {/* Phones and tablets: the band with tabs. Desktop: the app's floating sidebar card, with
          content as wide as the app's. */}
      <header className="bg-band pt-[env(safe-area-inset-top)] text-band-ink lg:hidden">
        <div className="mx-auto flex h-16 max-w-5xl items-center gap-3 px-4 lg:px-8">
          <Wordmark onBand className="text-h3" />
          <span className="text-body font-semibold text-band-text-2">{t('title')}</span>
          <span className="ml-auto flex items-center gap-1">
            {hasClass && (
              <Link
                href="/dashboard"
                className="hidden h-11 items-center rounded-chip px-3 text-small font-medium text-band-text-2 hover:text-band-ink sm:flex"
              >
                {t('backToApp')}
              </Link>
            )}
            <button
              type="button"
              onClick={signOutNow}
              className="h-11 cursor-pointer rounded-chip px-3 text-small font-medium text-band-text-2 hover:text-band-ink"
            >
              {t('signOut')}
            </button>
          </span>
        </div>
        <nav aria-label={t('title')} className="mx-auto max-w-5xl overflow-x-auto px-2 lg:px-6">
          <ul className="flex gap-1 pb-2">
            {TABS.map(([href, key]) => (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={active(href) ? 'page' : undefined}
                  className="flex h-11 items-center rounded-chip px-3 text-small font-medium whitespace-nowrap text-band-text-2 hover:text-band-ink aria-[current=page]:bg-band-control aria-[current=page]:font-semibold aria-[current=page]:text-band-ink"
                >
                  {t(`nav.${key}`)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      <nav
        aria-label={t('title')}
        className="fixed top-6 bottom-4 left-4 z-(--z-nav) hidden w-56 flex-col overflow-y-auto rounded-panel border border-card-border bg-surface px-2 pt-5 pb-2 text-ink shadow-card lg:flex"
      >
        <span className="mb-6 flex items-baseline gap-2 px-3">
          <Wordmark className="text-h3" />
          <span className="text-small font-semibold text-text-2">{t('title')}</span>
        </span>
        <ul className="flex flex-col gap-0.5">
          {TABS.map(([href, key, Icon]) => (
            <li key={href}>
              <Link
                href={href}
                aria-current={active(href) ? 'page' : undefined}
                className="flex h-11 items-center gap-3 rounded-field px-3 text-body font-medium text-text-2 hover:bg-surface-2 hover:text-ink aria-[current=page]:bg-accent-soft aria-[current=page]:font-semibold aria-[current=page]:text-accent"
              >
                <Icon size={20} />
                {t(`nav.${key}`)}
              </Link>
            </li>
          ))}
        </ul>
        <div className="mt-auto flex flex-col gap-0.5 border-t border-line pt-2">
          {hasClass && (
            <Link
              href="/dashboard"
              className="flex h-11 items-center gap-3 rounded-field px-3 text-body font-medium text-text-2 hover:bg-surface-2 hover:text-ink"
            >
              <BackIcon size={20} />
              {t('backToApp')}
            </Link>
          )}
          <button
            type="button"
            onClick={signOutNow}
            className="flex h-11 cursor-pointer items-center rounded-field px-3 text-left text-body font-medium text-text-2 hover:bg-surface-2 hover:text-ink"
          >
            {t('signOut')}
          </button>
        </div>
      </nav>
      <main className="mx-auto max-w-5xl px-4 pt-6 pb-16 lg:mx-0 lg:max-w-none lg:px-8">
        {children}
      </main>
    </div>
  );
}

/** A page heading plus its optional action. */
export function AdminTitle({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="mb-4 flex min-h-11 flex-wrap items-center justify-between gap-3">
      <h1 className="text-h2 font-semibold tracking-[-0.01em]">{title}</h1>
      {action}
    </div>
  );
}

/** A white card section with an optional heading. */
export function AdminCard({
  title,
  note,
  className,
  children,
}: {
  title?: string;
  note?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className={cx('rounded-card border border-card-border bg-surface p-4 shadow-card', className)}
    >
      {title && <h2 className="text-body font-semibold">{title}</h2>}
      {note && <p className="mt-0.5 text-small text-text-2">{note}</p>}
      <div className={cx((title || note) && 'mt-3')}>{children}</div>
    </section>
  );
}

/** Native select in the input style: 48px tall, 16px text. */
export function AdminSelect({
  label,
  className,
  ...rest
}: React.ComponentProps<'select'> & { label: string }) {
  return (
    <select
      aria-label={label}
      className={cx(
        'h-12 min-w-0 cursor-pointer rounded-field border border-field-border bg-surface px-3 text-body text-ink focus:border-(--field-focus) focus:shadow-field-ring focus:outline-none',
        className,
      )}
      {...rest}
    />
  );
}

/** Load something from the admin service; `reload` after a change. */
export function useAdminData<T>(load: () => Promise<T>) {
  const [state, setState] = useState<{ data?: T; failed?: boolean }>({});
  const reload = useCallback(() => {
    load().then(
      (data) => setState({ data }),
      () => setState((s) => ({ ...s, failed: true })),
    );
  }, [load]);
  useEffect(reload, [reload]);
  return { ...state, reload };
}

/** Loading and failed states for useAdminData. */
export function AdminLoading({ failed, retry }: { failed?: boolean; retry: () => void }) {
  const t = useTranslations('admin');
  return failed ? (
    <div role="alert" className="flex items-center gap-3 py-6 text-body text-text-2">
      {t('loadFailed')}
      <Button variant="secondary" onClick={retry}>
        {t('retry')}
      </Button>
    </div>
  ) : (
    <p role="status" className="py-6 text-body text-text-2">
      {t('loading')}
    </p>
  );
}

const ERRORS: AdminError[] = [
  'forbidden',
  'notTeacher',
  'lastAdmin',
  'noDomains',
  'badPattern',
  'badEmail',
  'subjectInUse',
];

/** A short message after a change: with the check tile when it worked. */
export const toast = (message: string, success = false) =>
  useToasts.getState().push({ message, success });

/** Run a change; a refusal the UI knows ('lastAdmin', …) becomes its message, anything else generic. */
export function useAdminAction() {
  const t = useTranslations('admin');
  return useCallback(
    async <T,>(change: () => Promise<T>, success?: (result: T) => string | null) => {
      try {
        const result = await change();
        const message = success?.(result);
        if (message) toast(message, true);
        return result;
      } catch (e) {
        const known = ERRORS.find((r) => e instanceof Error && e.message === r);
        // The database's own reason, for whoever opens the console; the toast stays plain.
        if (!known) console.error('admin change failed:', e instanceof Error ? e.message : e);
        toast(known ? t(`errors.${known}`) : t('errors.generic'));
        return undefined;
      }
    },
    [t],
  );
}

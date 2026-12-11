'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';
import { LanguageToggle } from '@/components/auth/EntryPage';
import { cx } from '@/components/ui/cx';

const SECTIONS = ['how', 'teachers', 'faq'] as const;

/**
 * The header's right side. Signed out: "Sign in" (desktop) and "Join your class". Signed in: the
 * user's initials and first name (linking to their profile) in place of "Sign in", and "Open
 * dashboard" (on phones it moves into the menu). The store loads when the browser is idle, not
 * before the first paint. Links here don't prefetch, so the hero image comes first; the dashboard
 * is prefetched once the page has loaded.
 */
export function HeaderCta() {
  const t = useTranslations('landing.nav');
  const router = useRouter();
  const [user, setUser] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    const check = () =>
      void import('@/store').then(async ({ useAppStore }) => {
        if (!useAppStore.persist.hasHydrated()) await useAppStore.persist.rehydrate();
        const s = useAppStore.getState();
        const id = s.session.userId;
        if (!live) return;
        setUser(id ? (s.users[id]?.fullName ?? '') : null);
        if (document.readyState === 'complete') router.prefetch('/dashboard');
        else addEventListener('load', () => router.prefetch('/dashboard'), { once: true });
      });
    // Idle callback where the browser has one (Safari doesn't), else a short timeout.
    const idle = typeof requestIdleCallback === 'function';
    const id = idle ? requestIdleCallback(check, { timeout: 2000 }) : window.setTimeout(check, 300);
    return () => {
      live = false;
      if (idle) cancelIdleCallback(id);
      else clearTimeout(id);
    };
  }, [router]);
  const signedIn = user !== null;
  const initials = (user ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
  return (
    <>
      {signedIn ? (
        <Link
          prefetch={false}
          href="/settings"
          className="flex items-center gap-2 rounded-full pr-1 font-semibold"
        >
          <span
            aria-hidden
            className="flex size-9 items-center justify-center rounded-full border border-band-control-border bg-band-control text-small"
          >
            {initials}
          </span>
          <span className="hidden max-w-40 truncate lg:inline">{user?.split(' ')[0]}</span>
          <span className="sr-only lg:hidden">{user}</span>
        </Link>
      ) : (
        // A saved session hides the signed-out buttons until the store says who it is.
        <Link
          prefetch={false}
          href="/login"
          className="hidden rounded-chip font-semibold signed-in:invisible lg:block"
        >
          {t('signIn')}
        </Link>
      )}
      <Link
        prefetch={false}
        href={signedIn ? '/dashboard' : '/login'}
        aria-label={signedIn ? t('open') : t('join')}
        className={cx(
          'relative h-11 items-center rounded-row bg-band-ink px-4 font-semibold text-toast-bg lg:flex lg:px-5',
          signedIn ? 'hidden' : 'flex signed-in:invisible',
        )}
      >
        <span aria-hidden className="lg:hidden">
          {t('joinShort')}
        </span>
        <span aria-hidden className="hidden lg:inline">
          {signedIn ? t('open') : t('join')}
        </span>
      </Link>
      <MobileMenu signedIn={signedIn} />
    </>
  );
}

/**
 * Phones and tablets: the menu button (three lines that fold into an X) and a panel that drops in
 * from it (180 ms, opacity and transform; instant with reduced motion). It closes on a link, a tap
 * outside, or Esc (focus back on the button).
 */
function MobileMenu({ signedIn }: { signedIn: boolean }) {
  const t = useTranslations('landing.nav');
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const close = () => setOpen(false);
  const line =
    'absolute left-1/2 h-0.5 w-5 -translate-x-1/2 rounded-full bg-current transition-[transform,opacity] duration-200 ease-out motion-reduce:transition-none';
  const item = 'flex h-11 items-center rounded-chip px-3 font-medium hover:bg-surface-2';

  return (
    <div ref={root} className="relative lg:hidden">
      <button
        ref={button}
        type="button"
        aria-label={t('menu')}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className="relative flex size-11 cursor-pointer items-center justify-center rounded-row border border-band-control-border bg-band-control"
      >
        <span
          aria-hidden
          className={cx(line, 'top-[14px]', open && 'translate-y-[7px] rotate-45')}
        />
        <span aria-hidden className={cx(line, 'top-[21px]', open && 'opacity-0')} />
        <span
          aria-hidden
          className={cx(line, 'top-[28px]', open && '-translate-y-[7px] -rotate-45')}
        />
      </button>
      <div
        id={id}
        className={cx(
          'absolute top-full right-0 z-(--z-overlay) mt-2 w-60 origin-top-right rounded-card bg-surface p-2 text-ink shadow-float transition-[opacity,transform,visibility] duration-180 ease-out motion-reduce:transition-none',
          open ? 'visible scale-100 opacity-100' : 'invisible -translate-y-1 scale-95 opacity-0',
        )}
      >
        {signedIn && (
          <Link
            prefetch={false}
            href="/dashboard"
            onClick={close}
            className={cx(item, 'font-semibold text-accent')}
          >
            {t('open')}
          </Link>
        )}
        {SECTIONS.map((s) => (
          <a key={s} href={`#${s}`} onClick={close} className={item}>
            {t(s)}
          </a>
        ))}
        {!signedIn && (
          <Link prefetch={false} href="/login" onClick={close} className={item}>
            {t('signIn')}
          </Link>
        )}
        <LanguageToggle className="mt-1 border-card-border" />
      </div>
    </div>
  );
}

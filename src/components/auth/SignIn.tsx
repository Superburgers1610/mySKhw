'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { safeNext } from '@/domain/auth';
import { useHydrated } from '@/hooks/useHydrated';
import { AlertIcon, BellIcon, CheckIcon, PlusIcon } from '@/components/icons';
import { useForward } from '@/components/shell/AuthGate';
import { Wordmark } from '@/components/shell/Wordmark';
import { cx } from '@/components/ui/cx';
import { APP_NAME, DEMO_SITE, EMAIL_SIGN_IN, schoolDomains } from '@/lib/brand';
import type { GoogleProfile } from '@/services/auth';
import { USE_SUPABASE } from '@/services/supabase';
import { HeroMotion } from '@/components/landing/HeroMotion';
import { useAppStore } from '@/store';
import { DemoPicker } from './DemoPicker';
import { EmailSignIn } from './EmailSignIn';
import { LanguageToggle } from './EntryPage';
import { ContinueWithGoogle } from './GoogleButton';
import { GooglePicker } from './GooglePicker';

/**
 * Sign-in with Google school accounts only, and a clear state for a personal Gmail. No class code
 * is asked here: a user already in a class goes straight in; others enter a code next (/onboarding),
 * or a class link opens /join.
 */
export function SignIn() {
  const t = useTranslations('auth');
  const locale = useLocale();
  const params = useSearchParams();
  const next = safeNext(params.get('next'));
  const hydrated = useHydrated();
  const signedIn = useAppStore((s) => s.session.userId !== null);
  const signIn = useAppStore((s) => s.signIn);
  const forward = useForward();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [picked, setWrong] = useState<string | null>(null);

  // /login with a session goes forward.
  useEffect(() => {
    if (hydrated && signedIn) forward(next);
  }, [hydrated, signedIn, forward, next]);

  const onSignedIn = (profile: GoogleProfile) => {
    setPickerOpen(false);
    setWrong(signIn(profile) === 'wrongAccount' ? profile.email : null); // the effect forwards
  };

  // Real backend: back from Google (/auth/callback), <Providers> loads the session's data and the
  // effect above forwards. A refused account arrives as ?error=; the account is unknown then, so
  // the message doesn't name it ('').
  const refused = USE_SUPABASE && params.get('error') === 'wrongAccount';
  const failed = USE_SUPABASE && params.get('error') === 'failed';
  const wrong = picked ?? (refused ? '' : null);

  return (
    <div className="relative isolate flex min-h-dvh flex-col overflow-hidden bg-band text-band-ink">
      {/* The front page's slow waves behind everything (a still on touch and reduced motion), so
          signing in feels like the same place. */}
      <HeroMotion />
      <header className="relative mx-auto mt-[calc(12px+env(safe-area-inset-top))] flex h-14 w-full max-w-300 items-center justify-between px-5 lg:mt-5 lg:px-10">
        <Link href="/" prefetch={false} className="rounded-chip">
          <Wordmark onBand className="text-h3" />
        </Link>
        <LanguageToggle className="border-band-control-border bg-band-control" />
      </header>

      {/* Signed in already: just the navy until the effect forwards, so the sign-in card never
          shows for a frame (or takes a tap). */}
      <main className="relative mx-auto flex w-full max-w-300 flex-1 flex-col signed-in:invisible md:max-w-xl md:justify-center md:pb-10 lg:grid lg:max-w-300 lg:grid-cols-[minmax(0,1fr)_minmax(0,28rem)] lg:items-center lg:gap-16 lg:px-10 lg:py-6">
        <div className="px-5 pt-6 pb-8 lg:p-0">
          <h1 className="text-[32px] leading-[38px] font-semibold tracking-[-0.02em] text-balance lg:text-[52px] lg:leading-[58px]">
            {t('headline')}
          </h1>
          <p className="mt-3 max-w-lg text-body text-band-text-2 lg:mt-5 lg:text-lead">
            {t('pitch')}
          </p>
          <Benefits className="mt-10 hidden lg:flex" />
        </div>

        {/* The sign-in card: a sheet rising from the bottom on phones (the app's sheet over the
            band), a floating card under the pitch on tablets and, with a soft light behind it,
            beside it on desktop. */}
        <div className="relative mt-auto md:mt-0 md:px-5 lg:px-0">
          <div aria-hidden className="hero-glow hidden lg:block" />
          <section
            aria-labelledby="sign-in-title"
            className="relative rounded-t-sheet bg-surface px-5 pt-7 pb-[max(20px,env(safe-area-inset-bottom))] text-ink shadow-sheet md:rounded-sheet md:px-7 md:pb-7 md:shadow-float lg:px-9 lg:pt-8 lg:pb-7"
          >
            <h2 id="sign-in-title" className="text-h1 font-semibold tracking-[-0.015em]">
              {DEMO_SITE ? t('demo.title') : t('signInTitle')}
            </h2>
            <p className="mt-1 text-body text-text-2">
              {DEMO_SITE
                ? t('demo.body')
                : t('useSchoolGoogle', { domains: schoolDomains(locale, 'disjunction') })}
            </p>
            {wrong !== null && <WrongAccount email={wrong} onBand={false} />}
            {failed && wrong === null && <WrongAccount email={null} onBand={false} />}
            {DEMO_SITE ? (
              <DemoPicker onSignedIn={onSignedIn} />
            ) : (
              <ContinueWithGoogle onClick={() => setPickerOpen(true)} className="mt-6">
                {wrong !== null ? t('tryAnother') : t('continueGoogle')}
              </ContinueWithGoogle>
            )}
            {EMAIL_SIGN_IN && <EmailSignIn onSignedIn={onSignedIn} />}
            <p className="mt-6 text-small text-text-2 lg:mt-5">
              {!DEMO_SITE && <span>{t('teachersNote')} </span>}
              <Legal />
            </p>
          </section>
        </div>
      </main>

      {!DEMO_SITE && (
        <GooglePicker
          open={pickerOpen}
          onClose={() => setPickerOpen(false)}
          onSignedIn={onSignedIn}
        />
      )}
    </div>
  );
}

/**
 * A personal Gmail: say which account was tried and what works instead. `null`: the sign-in
 * itself failed (an expired or interrupted Google step).
 */
export function WrongAccount({ email, onBand }: { email: string | null; onBand: boolean }) {
  const t = useTranslations('auth');
  const locale = useLocale();
  return (
    <div
      role="alert"
      className={cx(
        'mt-5 flex gap-2.5 rounded-row border px-3.5 py-3 text-small',
        onBand
          ? 'border-band-danger/45 bg-band-danger/14'
          : 'border-danger/30 bg-danger-soft text-ink',
      )}
    >
      <AlertIcon
        size={18}
        className={cx('mt-0.5 shrink-0', onBand ? 'text-band-danger' : 'text-danger')}
      />
      <span>
        {email === null
          ? t('signInFailed')
          : t.rich(email ? 'wrongAccount' : 'wrongAccountAny', {
              email,
              appName: APP_NAME,
              domains: schoolDomains(locale),
              b: (chunks) => <b className="font-semibold">{chunks}</b>,
            })}
      </span>
    </div>
  );
}

function Legal() {
  const t = useTranslations('auth');
  return t.rich('legal', {
    terms: (chunks) => (
      <Link href="/terms" className="underline underline-offset-2">
        {chunks}
      </Link>
    ),
    privacy: (chunks) => (
      <Link href="/privacy" className="underline underline-offset-2">
        {chunks}
      </Link>
    ),
  });
}

/** Desktop: what the app does, in three lines (the front page's steps). */
function Benefits({ className }: { className?: string }) {
  const t = useTranslations('landing.how');
  const items = [
    [PlusIcon, 's1'],
    [BellIcon, 's2'],
    [CheckIcon, 's3'],
  ] as const;
  return (
    <ul className={cx('flex-col gap-5', className)}>
      {items.map(([Icon, k]) => (
        <li key={k} className="flex items-start gap-4">
          <span
            aria-hidden
            className="flex size-11 shrink-0 items-center justify-center rounded-field border border-band-control-border bg-band-control text-band-focus"
          >
            <Icon size={20} />
          </span>
          <span className="pt-0.5">
            <span className="block font-semibold">{t(k)}</span>
            <span className="text-small text-band-text-2">{t(`${k}Body`)}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

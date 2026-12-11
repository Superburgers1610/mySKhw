'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { HeroMotion } from '@/components/landing/HeroMotion';
import { Wordmark } from '@/components/shell/Wordmark';

/**
 * Any unknown URL: the band, what happened, and a way back to the front page. The front page's
 * waves play behind it (a still on touch and reduced motion), as on sign-in.
 */
export function NotFound() {
  const t = useTranslations('notFound');
  return (
    <div className="relative isolate flex min-h-dvh flex-col overflow-hidden bg-band px-5 pt-[calc(12px+env(safe-area-inset-top))] pb-10 text-band-ink sm:px-10">
      <HeroMotion />
      <header className="relative flex h-14 items-center">
        <Link href="/" prefetch={false} className="rounded-chip">
          <Wordmark onBand className="text-h3" />
        </Link>
      </header>
      <main className="relative mx-auto flex w-full max-w-xl flex-1 flex-col justify-center">
        <p className="text-small font-semibold text-band-focus">{t('code')}</p>
        <h1 className="mt-3 text-[34px] leading-10 font-semibold tracking-[-0.02em] sm:text-[44px] sm:leading-[52px]">
          {t('title')}
        </h1>
        <p className="mt-3 text-lead text-band-text-2">{t('body')}</p>
        <Link
          href="/"
          prefetch={false}
          className="mt-8 flex h-13 w-fit items-center rounded-row bg-accent-fill px-6 font-semibold text-accent-fg transition-transform duration-100 active:scale-[.98]"
        >
          {t('home')}
        </Link>
      </main>
    </div>
  );
}

'use client';

import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { LOCALES } from '@/domain/locale';
import type { AppLocale } from '@/domain/types';
import { useSetLocale } from '@/hooks/useSetLocale';
import { BackIcon } from '@/components/icons';
import { HeroMotion } from '@/components/landing/HeroMotion';
import { Wordmark } from '@/components/shell/Wordmark';
import { cx } from '@/components/ui/cx';

/** EN / ไทย on the sign-in screens: a language switch before sign-in. */
export function LanguageToggle({ className }: { className?: string }) {
  const t = useTranslations('auth');
  const locale = useLocale() as AppLocale;
  const setLocale = useSetLocale();
  return (
    <div
      role="radiogroup"
      aria-label={t('language')}
      className={cx('flex gap-0.5 rounded-chip border p-[3px]', className)}
    >
      {LOCALES.map((l) => (
        <button
          key={l}
          type="button"
          role="radio"
          aria-checked={l === locale}
          lang={l}
          onClick={() => setLocale(l)}
          className="hit-44 h-9 min-w-11 cursor-pointer rounded-check px-2.5 text-small font-medium opacity-80 aria-checked:bg-current/15 aria-checked:font-semibold aria-checked:opacity-100"
        >
          {t(`lang.${l}`)}
        </button>
      ))}
    </div>
  );
}

interface EntryPageProps {
  /** A back button to the left of the wordmark. */
  onBack?: () => void;
  /** Over the title ("Step 1 of 2"). */
  step?: string;
  title: string;
  subtitle?: ReactNode;
  /** On the navy under the title (code cells, the class code card). */
  band?: ReactNode;
  /** The sheet's content. */
  children?: ReactNode;
  /** The primary action, kept in view at the sheet's foot on phones. */
  footer?: ReactNode;
}

/**
 * The entry screens, in the sign-in page's language. A navy page with the step, title and band
 * content; the white sheet rises from the bottom on phones, floats as a card on tablets, and sits
 * beside the title from 1024px.
 */
export function EntryPage({
  onBack,
  step,
  title,
  subtitle,
  band,
  children,
  footer,
}: EntryPageProps) {
  const t = useTranslations('common');
  return (
    // overflow-clip, not hidden: it clips the waves without breaking the footer's sticky.
    <div className="relative isolate flex min-h-dvh flex-col overflow-clip bg-band text-band-ink">
      <HeroMotion />
      <header className="relative mx-auto mt-[calc(12px+env(safe-area-inset-top))] flex h-14 w-full max-w-300 items-center gap-1 px-5 lg:mt-5 lg:px-10">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            aria-label={t('back')}
            className="-ml-3 flex size-11 cursor-pointer items-center justify-center rounded-field active:bg-band-control"
          >
            <BackIcon size={20} strokeWidth={1.9} />
          </button>
        )}
        <Link href="/" prefetch={false} className="rounded-chip">
          <Wordmark onBand className="text-h3" />
        </Link>
        <span className="flex-1" />
        <LanguageToggle className="border-band-control-border bg-band-control" />
      </header>

      <main className="relative mx-auto flex w-full max-w-300 flex-1 flex-col md:max-w-xl md:justify-center md:pb-10 lg:grid lg:max-w-300 lg:grid-cols-[minmax(0,1fr)_minmax(0,28rem)] lg:items-center lg:gap-16 lg:px-10 lg:py-6">
        <div className="px-5 pt-4 pb-8 lg:max-w-xl lg:p-0">
          {step && <p className="text-small font-medium text-band-text-2">{step}</p>}
          <h1 className="mt-1 text-h1 font-semibold tracking-[-0.02em] text-balance lg:mt-2 lg:text-[44px] lg:leading-[52px]">
            {title}
          </h1>
          {subtitle && (
            <p className="mt-2 text-body text-band-text-2 lg:mt-4 lg:text-lead">{subtitle}</p>
          )}
          {band && <div className="lg:mt-3 lg:max-w-md">{band}</div>}
        </div>

        <div className="relative mt-auto md:mt-0 md:px-5 lg:px-0">
          <div aria-hidden className="hero-glow hidden lg:block" />
          <section className="relative rounded-t-sheet bg-surface text-ink shadow-sheet md:rounded-sheet md:shadow-float">
            <div
              className={cx(
                'flex flex-col gap-3 px-5 pt-6 md:px-7 md:pt-7 lg:px-9 lg:pt-8',
                footer
                  ? 'pb-4 md:pb-5'
                  : 'pb-[max(20px,env(safe-area-inset-bottom))] md:pb-7 lg:pb-8',
              )}
            >
              {children}
            </div>
            {footer && (
              <div className="sticky bottom-0 border-t border-line bg-surface px-5 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] md:static md:rounded-b-sheet md:border-0 md:px-7 md:pt-0 md:pb-7 lg:px-9 lg:pb-8">
                {footer}
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}

import Image from 'next/image';
import Link from 'next/link';
import { getFormatter, getLocale, getTranslations } from 'next-intl/server';
import { Fragment, type CSSProperties, type ReactNode } from 'react';
import { LanguageToggle } from '@/components/auth/EntryPage';
import { Wordmark } from '@/components/shell/Wordmark';
import { cx } from '@/components/ui/cx';
import type { AppLocale } from '@/domain/types';
import { APP_NAME, ICONS, SCHOOL, SUPPORT_EMAIL, schoolDomains } from '@/lib/brand';
import { DotField } from '@/components/motion/vendor/DotField';
import { MotionAccordion } from '@/components/motion/vendor/MotionAccordion';
import { HeaderCta } from './HeaderCta';
import { HeroMotion } from './HeroMotion';
import { LandingMotion } from './LandingMotion';
import { SHOTS, SHOTS_DARK, type ShotName } from './shots';

/*
 * The front page. Server-rendered and static: the only client parts are the header button (it reads
 * the session) and the language switch. Product visuals are real screenshots (`npm run landing:shots`).
 *
 * Motion: elements carry data-motion="…". The hero plays in CSS from first paint (globals.css, only
 * under the `js-motion` class), so without JavaScript nothing is ever hidden. After load, <HeroMotion>
 * adds the Gradient Waves behind the hero (a still on touch and reduced motion). Everything below the
 * fold plays once as it scrolls in: <LandingMotion> loads GSAP on this page only, at the visitor's
 * first scroll or tap.
 *
 * The hero's navy blends into a soft accent wash (no hard edge), over a faint dot grid that fades in
 * below it; screenshots layer and cast shadows.
 */

const WRAP = 'mx-auto w-full max-w-300 px-4 sm:px-6';
const BAND_BUTTON =
  'relative flex h-13 items-center justify-center rounded-row px-6 font-semibold transition-transform duration-100 active:scale-[.98]';
const PRIMARY = `${BAND_BUTTON} bg-accent-fill text-accent-fg shadow-glow-chip`;
const ON_BAND = `${BAND_BUTTON} border border-band-control-border bg-band-control text-band-ink`;

/**
 * A screenshot in the page's theme. Shots with a dark version render both, and CSS shows the one
 * that matches <html data-theme>; the hidden one is never fetched. `fixed` keeps the light one.
 */
function Shot({
  name,
  locale,
  alt,
  sizes,
  preload,
  eager,
  fixed,
  className,
}: {
  name: ShotName;
  locale: AppLocale;
  alt: string;
  sizes: string;
  preload?: boolean;
  /** Fetched at once, not lazily. Light one only: an eager dark one would download for everyone. */
  eager?: boolean;
  fixed?: boolean;
  className?: string;
}) {
  const dark = fixed ? undefined : SHOTS_DARK[name]?.[locale];
  const img = (src: typeof dark & {}, shown: string, first: boolean) => (
    <Image
      src={src}
      alt={alt}
      sizes={sizes}
      preload={preload && first}
      loading={eager && first ? 'eager' : undefined}
      fetchPriority={(preload || eager) && first ? 'high' : undefined}
      quality={90}
      className={cx('h-auto w-full', shown, className)}
    />
  );
  if (!dark) return img(SHOTS[name][locale], 'block', true);
  return (
    <>
      {img(SHOTS[name][locale], 'block dark:hidden', true)}
      {img(dark, 'hidden dark:block', false)}
    </>
  );
}

/** A phone around a screenshot. The bezel uses the toast ink, dark in both themes. */
function Phone({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cx('rounded-sheet bg-toast-bg p-1.5', className)}>
      <div className="overflow-hidden rounded-card">{children}</div>
    </div>
  );
}

/** The lead and the buttons fade up 100 ms apart, after the Thai heading's fade. */
const after = (thai: boolean, k: number) =>
  ({ '--d': `${(thai ? 300 : 150) + k * 100}ms` }) as CSSProperties;

/**
 * Thai headings break only between the spaced phrases: the browser's Thai dictionary splits loan
 * words like ลิสต์ mid-word. A phrase wider than the line still wraps inside itself, balanced so no
 * word is left alone on a line, instead of running off the edge.
 */
function phrases(text: string, thai: boolean): ReactNode {
  if (!thai) return text;
  return text.split(' ').map((p, i) => (
    <Fragment key={i}>
      {i > 0 && ' '}
      <span className="inline-block max-w-full text-balance">{p}</span>
    </Fragment>
  ));
}

const H2 =
  'mt-2 text-[32px] leading-[38px] font-semibold tracking-[-0.02em] text-balance lg:text-[48px] lg:leading-[56px]';

export async function Landing() {
  const t = await getTranslations('landing');
  const format = await getFormatter();
  const locale = (await getLocale()) as AppLocale;
  const thai = locale === 'th';
  const school = SCHOOL.name?.[locale] ?? null;

  const nav = [
    ['#how', t('nav.how')],
    ['#teachers', t('nav.teachers')],
    ['#faq', t('nav.faq')],
  ] as const;
  // [shown value, label, the number to count up to when it's a real number]
  const stats: [string, string, number | null][] = [];
  if (SCHOOL.stats.classes !== null)
    stats.push([format.number(SCHOOL.stats.classes), t('proof.classes'), SCHOOL.stats.classes]);
  if (SCHOOL.stats.students !== null)
    stats.push([format.number(SCHOOL.stats.students), t('proof.students'), SCHOOL.stats.students]);
  // Question 4 (becoming a class rep) is hidden for now.
  const faqs = [1, 3, 5, 6] as const;

  return (
    <div className="landing overflow-x-clip">
      {/* ── Nav: sticky, solid navy (the hero below is the same navy). Once the page scrolls it
          gets a hairline. ── */}
      <header
        data-motion="nav"
        className="sticky top-0 z-(--z-overlay) bg-band text-band-ink transition-shadow duration-200 data-solid:shadow-[0_1px_0_var(--band-line),0_8px_24px_-16px_rgb(5_12_40/0.6)]"
      >
        <div
          className={cx(WRAP, 'flex h-18 items-center gap-6 pt-[env(safe-area-inset-top)] lg:h-21')}
        >
          <Link prefetch={false} href="/" className="rounded-chip">
            <Wordmark onBand className="text-h3" />
          </Link>
          <nav
            aria-label={t('nav.label')}
            className="hidden gap-7 text-body text-band-text-2 lg:flex"
          >
            {nav.map(([href, label]) => (
              <a key={href} href={href} className="rounded-chip hover:text-band-ink">
                {label}
              </a>
            ))}
          </nav>
          <span className="flex-1" />
          <LanguageToggle className="hidden border-band-control-border bg-band-control lg:flex" />
          <HeaderCta />
        </div>
      </header>

      {/* ── Hero (the band runs up behind the nav) ── */}
      <div data-motion="hero" className="relative bg-band pb-28 text-band-ink lg:pb-40">
        <HeroMotion />
        {/* The navy (and the waves) blend into the page's wash: no hard edge. Before the content
            in the DOM, so the screens sit on top of it. */}
        <div aria-hidden className="hero-fade-out" />
        <div
          className={cx(
            WRAP,
            'relative grid gap-10 pt-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:items-center lg:gap-12 lg:pt-16',
          )}
        >
          <div>
            {school && (
              <p className="mb-5 text-small font-semibold text-band-focus">
                <span className="sm:hidden">{t('hero.eyebrowSchoolShort', { school })}</span>
                <span className="hidden sm:inline">{t('hero.eyebrowSchool', { school })}</span>
              </p>
            )}
            <h1
              className={cx(
                'text-[40px] font-semibold tracking-[-0.03em] text-balance sm:text-[52px] lg:text-[60px]',
                thai ? 'hero-fade leading-[1.35]' : 'leading-[1.08]',
              )}
            >
              {phrases(t('hero.title'), thai)}
            </h1>
            <p
              style={after(thai, 0)}
              className="hero-after mt-5 max-w-120 text-lead text-band-text-2 lg:text-[20px] lg:leading-[31px]"
            >
              {t('hero.lead')}
            </p>
            <div style={after(thai, 1)} className="hero-after mt-8 flex flex-col gap-3 sm:flex-row">
              {/* Sign in first; the code comes after, only for someone not in a class yet. */}
              <Link prefetch={false} href="/login" className={cx(PRIMARY, 'shine shine-hero')}>
                {t('hero.join')}
              </Link>
              <Link prefetch={false} href="/login?mode=signup&intent=teacher" className={ON_BAND}>
                {t('hero.teacher')}
              </Link>
            </div>
          </div>

          {/* Real screens with a soft light behind them: on desktop the hub on a laptop-size
              frame with the phone in front of it; on phones the phone alone. */}
          <div className="relative mx-auto w-full max-w-70 lg:max-w-none lg:pb-10">
            <div aria-hidden className="hero-glow" />
            <div className="relative hidden lg:block">
              <div className="hero-desktop-in overflow-hidden rounded-panel bg-surface shadow-float">
                {/* The desktop LCP. Hidden below lg, where "1px" makes an eager fetch the
                    smallest file instead of a 640px one. Pixels only: a vw size makes Next drop
                    the small widths from the srcset. */}
                <Shot
                  name="hubDesktop"
                  locale={locale}
                  alt={t('hero.altDesktop', { appName: APP_NAME })}
                  sizes="(min-width: 1200px) 640px, (min-width: 1024px) 600px, 1px"
                  eager
                />
              </div>
            </div>
            <div className="relative lg:absolute lg:-right-4 lg:-bottom-6 lg:w-[36%]">
              <Phone className="hero-phone-in shadow-float">
                <Shot
                  name="hubPhone"
                  locale={locale}
                  alt={t('hero.altPhone', { appName: APP_NAME })}
                  sizes="(min-width: 1024px) 250px, 280px"
                  preload
                />
              </Phone>
            </div>
          </div>
        </div>
      </div>

      <main className="landing-ground">
        <div aria-hidden className="landing-dots">
          <DotField className="sticky top-0 block h-dvh w-full" />
        </div>
        {/* ── Proof card, overlapping the hero: only once brand.ts has real school numbers ── */}
        {stats.length > 0 && (
          <div data-motion="proof" className={cx(WRAP, 'relative -mt-12 lg:-mt-16')}>
            <div className="flex flex-col gap-5 rounded-panel bg-surface p-5 shadow-card sm:flex-row sm:items-center sm:px-8 sm:py-6">
              <div className="flex items-center gap-4">
                {/* eslint-disable-next-line @next/next/no-img-element -- a tiny SVG crest or icon */}
                <img
                  src={SCHOOL.crest ?? ICONS.png192}
                  alt={SCHOOL.crest && school ? t('proof.crest', { school }) : ''}
                  width={56}
                  height={56}
                  className="size-14 shrink-0 rounded-card"
                />
                <div>
                  {school && (
                    <p className="text-body text-text-2">{t('proof.madeFor', { school })}</p>
                  )}
                </div>
              </div>
              <dl className="flex flex-wrap gap-x-8 gap-y-3 sm:ml-auto">
                {stats.map(([value, label, count]) => (
                  <div key={label} className="flex flex-col-reverse">
                    <dt className="text-small text-text-2">{label}</dt>
                    <dd
                      data-count={count ?? undefined}
                      className="text-[28px] leading-9 font-light tabular-nums lg:text-[34px] lg:leading-10"
                    >
                      {value}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        )}

        {/* ── How it works: the three steps ── */}
        <section
          id="how"
          aria-labelledby="how-title"
          className={cx(WRAP, 'scroll-mt-8 py-14 lg:scroll-mt-12 lg:py-20')}
        >
          <div className="max-w-160">
            <h2 id="how-title" className={H2}>
              {phrases(t('how.title'), thai)}
            </h2>
            <p className="mt-4 text-lead text-text-2">{t('how.lead', { appName: APP_NAME })}</p>
          </div>
          {/* Three steps side by side (stacked on phones), each with the part of the screen it's
              about in a frame of the same height: the form runs off the bottom, the others fit. */}
          <ol data-motion="steps" className="mt-10 grid gap-5 lg:mt-14 lg:grid-cols-3 lg:gap-6">
            {(
              [
                [1, 'form', 'alt'],
                [2, 'stepHub', 'alt2'],
                [3, 'stepDone', 'alt3'],
              ] as const
            ).map(([n, shot, alt]) => (
              <li
                key={n}
                className="flex flex-col overflow-hidden rounded-panel border border-card-border bg-surface shadow-card"
              >
                <div className="p-6 sm:p-8">
                  <span
                    aria-hidden
                    className="flex size-9 items-center justify-center rounded-full bg-accent-fill text-small font-semibold text-accent-fg shadow-glow-chip"
                  >
                    {n}
                  </span>
                  <h3 className="mt-5 text-h2 font-semibold tracking-[-0.015em]">
                    {t(`how.s${n}`)}
                  </h3>
                  <p className="mt-2 text-body text-text-2">{t(`how.s${n}Body`)}</p>
                </div>
                <div className="step-frame relative mt-auto h-64 overflow-hidden bg-surface-2 px-6 pt-6 sm:h-72 sm:px-8 sm:pt-8">
                  <div className="mx-auto max-w-95 overflow-hidden rounded-card border border-card-border bg-surface shadow-float">
                    <Shot
                      name={shot}
                      locale={locale}
                      alt={t(`how.${alt}`)}
                      sizes="(min-width: 1024px) 340px, (min-width: 640px) 380px, 90vw"
                    />
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </section>

        {/* ── Heavy days ── */}
        <section aria-labelledby="heavy-title" className={WRAP}>
          <div className="overflow-hidden rounded-panel bg-surface p-6 shadow-card sm:p-10 lg:p-16">
            <div className="max-w-160">
              <h2 id="heavy-title" className={H2}>
                {phrases(t('heavy.title'), thai)}
              </h2>
              <p className="mt-4 text-lead text-text-2">{t('heavy.body')}</p>
            </div>
            {/* The band wipes in left to right, then Friday's amber ring lights up once. */}
            <div data-motion="bars-grow" className="relative mt-10 overflow-hidden rounded-panel">
              {/* An amber ring on Friday, the heavy day in both band shots. Placed by percentage on
                  the seeded screenshots; re-place it if they change. */}
              {(
                [
                  ['hidden sm:block', { left: '40.4%', width: '19.2%', top: '50%', height: '43%' }],
                  ['sm:hidden', { left: '40.2%', width: '19.4%', top: '49%', height: '48%' }],
                ] as const
              ).map(([shown, box]) => (
                <span
                  key={shown}
                  aria-hidden
                  data-ring
                  className={cx('pointer-events-none absolute z-1 rounded-field', shown)}
                  style={{
                    ...box,
                    boxShadow: '0 0 0 2px var(--band-heavy), 0 0 18px -2px var(--band-heavy)',
                  }}
                />
              ))}
              <Shot
                name="band"
                locale={locale}
                alt={t('heavy.alt')}
                sizes="(min-width: 1200px) 1070px, calc(100vw - 128px)"
                className="hidden sm:block"
              />
              <Shot
                name="bandPhone"
                locale={locale}
                alt={t('heavy.alt')}
                sizes="calc(100vw - 80px)"
                className="sm:hidden"
              />
            </div>
          </div>
        </section>

        {/* ── For teachers ── */}
        <section
          id="teachers"
          aria-labelledby="teachers-title"
          className={cx(WRAP, 'scroll-mt-5 py-6 lg:scroll-mt-8 lg:py-10')}
        >
          {/* A panel inset from the edges. Title and button on the left, the two points on the
              right; the overview below at near 1:1 so it reads as the real screen. */}
          <div className="rounded-panel border border-card-border bg-surface px-6 py-14 shadow-card sm:px-10 lg:px-16 lg:py-20">
            <div className="grid gap-10 lg:grid-cols-2 lg:gap-16">
              <div>
                <h2 id="teachers-title" className={H2}>
                  {phrases(t('teachers.title'), thai)}
                </h2>
                <Link
                  prefetch={false}
                  href="/login?mode=signup&intent=teacher"
                  className={cx(PRIMARY, 'mt-8 hidden lg:inline-flex')}
                >
                  {t('teachers.cta')}
                </Link>
              </div>
              <ul data-motion="teacher-points" className="flex flex-col gap-6 lg:pt-3">
                {([1, 2] as const).map((n) => (
                  <li key={n}>
                    <h3 className="text-h3 font-semibold">{t(`teachers.p${n}`)}</h3>
                    <p className="mt-1 text-body text-text-2">{t(`teachers.p${n}Body`)}</p>
                  </li>
                ))}
              </ul>
            </div>
            <div data-motion="teacher-shot" className="mt-12 lg:mt-16">
              <div className="hidden overflow-hidden rounded-panel border border-card-border bg-surface shadow-float lg:block">
                <Shot
                  name="teacherDesktop"
                  locale={locale}
                  alt={t('teachers.alt')}
                  sizes="(min-width: 1200px) 1150px, 100vw"
                />
              </div>
              <Phone className="mx-auto max-w-70 shadow-float lg:hidden">
                <Shot
                  name="teacherPhone"
                  locale={locale}
                  alt={t('teachers.altPhone')}
                  sizes="280px"
                />
              </Phone>
            </div>
            <Link
              prefetch={false}
              href="/login?mode=signup&intent=teacher"
              className={cx(PRIMARY, 'mt-10 lg:hidden')}
            >
              {t('teachers.cta')}
            </Link>
          </div>
        </section>

        {/* ── Fits your day: three equal cards ── */}
        <section aria-labelledby="fits-title" className={cx(WRAP, 'py-14 lg:py-20')}>
          <h2 id="fits-title" className={H2}>
            {phrases(t('fits.title'), thai)}
          </h2>
          <div data-motion="rows-slide" className="mt-12 grid gap-6 md:grid-cols-3">
            <FitRow title={t('fits.calendar')} body={t('fits.calendarBody')}>
              {/* The phone is placed, so its tall screenshot doesn't stretch the card. */}
              <div className="relative mt-8 h-72 overflow-hidden bg-surface-2">
                <Phone className="absolute inset-x-6 top-6 mx-auto max-w-60 rounded-b-none pb-0">
                  <Shot name="calendar" locale={locale} alt={t('fits.calendarAlt')} sizes="320px" />
                </Phone>
              </div>
            </FitRow>
            <FitRow title={t('fits.reminders')} body={t('fits.remindersBody')}>
              <div className="p-5 sm:p-8">
                <div className="rounded-panel bg-band p-5 text-band-ink sm:p-6">
                  <p className="text-[44px] leading-none font-light">{t('fits.time')}</p>
                  {/* The notification drops in like a real one. */}
                  <div
                    data-motion="notification"
                    className="mt-5 flex items-center gap-3 rounded-card border border-band-control-border bg-band-control p-3"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- the app icon SVG */}
                    <img
                      src={ICONS.png192}
                      alt=""
                      width={36}
                      height={36}
                      className="size-9 shrink-0 rounded-field"
                    />
                    <div className="min-w-0">
                      <p className="font-semibold">{t('fits.note')}</p>
                      <p className="text-small text-band-text-2">{t('fits.noteMeta')}</p>
                    </div>
                  </div>
                </div>
              </div>
            </FitRow>
            <FitRow title={t('fits.look')} body={t('fits.lookBody')}>
              <div className="mt-8 flex h-72 justify-center gap-3 overflow-hidden bg-surface-2 px-6 pt-6">
                {/* The other language in light, this one in dark: both halves of the title at once. */}
                {(
                  [
                    ['hubPhone', 'altLight', thai ? 'en' : 'th'],
                    ['hubPhoneDark', 'altDark', locale],
                  ] as const
                ).map(([shot, alt, lang]) => (
                  <Phone key={shot} className="w-1/2 max-w-52 rounded-b-none pb-0">
                    <Shot name={shot} locale={lang} alt={t(`fits.${alt}`)} sizes="208px" fixed />
                  </Phone>
                ))}
              </div>
            </FitRow>
          </div>
        </section>

        {/* ── FAQ ── */}
        <section
          id="faq"
          aria-labelledby="faq-title"
          className={cx(WRAP, 'max-w-200 scroll-mt-8 pb-14 lg:scroll-mt-12 lg:pb-20')}
        >
          <h2 id="faq-title" className={cx(H2, 'mb-8')}>
            {phrases(t('faq.title'), thai)}
          </h2>
          <MotionAccordion
            name="faq"
            items={faqs.map((n) => ({
              id: `q${n}`,
              open: n === 1,
              question: t(`faq.q${n}`),
              answer: t.rich(`faq.a${n}`, {
                appName: APP_NAME,
                domains: schoolDomains(locale),
                privacy: (chunks) => (
                  <Link prefetch={false} href="/privacy" className="text-accent underline">
                    {chunks}
                  </Link>
                ),
              }),
            }))}
          />
          <p className="mt-4 text-body text-text-2">
            {t.rich('faq.lead', {
              email: SUPPORT_EMAIL,
              mail: (chunks) => (
                <a href={`mailto:${SUPPORT_EMAIL}`} className="text-accent underline">
                  {chunks}
                </a>
              ),
            })}
          </p>
        </section>

        {/* ── Final call to action ── */}
        <section aria-labelledby="cta-title" className={WRAP}>
          <div className="rounded-panel bg-band px-5 py-12 text-center text-band-ink sm:py-16">
            <h2
              id="cta-title"
              className="text-[30px] leading-9 font-semibold tracking-[-0.02em] sm:text-[44px] sm:leading-[52px]"
            >
              {phrases(t('cta.title'), thai)}
            </h2>
            <p className="mt-2 text-lead text-band-text-2">{t('cta.lead')}</p>
            {/* Sign in first; the code comes after, only for someone not in a class yet. The shine
                sweeps once as the button scrolls in (motionScript.ts). */}
            <Link
              prefetch={false}
              href="/login"
              data-motion="cta"
              className={cx(PRIMARY, 'shine mt-8 inline-flex w-full sm:w-auto')}
            >
              {t('cta.join')}
            </Link>
          </div>
        </section>
      </main>

      {/* ── Footer ── */}
      <footer className="mt-20 border-t border-line">
        <div
          className={cx(
            WRAP,
            'flex flex-col gap-4 py-8 lg:flex-row lg:items-center lg:justify-between',
          )}
        >
          <div>
            <Wordmark className="text-lead" />
            {school && (
              <p className="mt-1 text-small text-text-2">{t('footer.madeFor', { school })}</p>
            )}
          </div>
          <nav
            aria-label={t('footer.label')}
            className="flex flex-wrap items-center gap-x-5 gap-y-2 text-small text-text-2"
          >
            <Link prefetch={false} href="/terms" className="underline">
              {t('footer.terms')}
            </Link>
            <Link prefetch={false} href="/privacy" className="underline">
              {t('footer.privacy')}
            </Link>
            <a href="#faq" className="underline">
              {t('footer.help')}
            </a>
            <LanguageToggle className="border-card-border text-ink" />
          </nav>
        </div>
      </footer>
      <LandingMotion />
    </div>
  );
}

function FitRow({ title, body, children }: { title: string; body: string; children: ReactNode }) {
  return (
    // Desktop: a card lifts a little under the mouse.
    <article className="flex flex-col justify-between overflow-hidden rounded-panel border border-card-border bg-surface shadow-card transition-[transform,box-shadow] duration-200 ease-enter pointer-fine:hover:-translate-y-1 pointer-fine:hover:shadow-float">
      <div className="px-6 pt-8">
        <h3 className="text-h3 font-semibold">{title}</h3>
        <p className="mt-2 text-body text-text-2">{body}</p>
      </div>
      {children}
    </article>
  );
}

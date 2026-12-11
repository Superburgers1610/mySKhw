import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { BackIcon } from '@/components/icons';
import { Markdown } from '@/components/item/Markdown';
import { LEGAL } from '@/content/legal';
import type { AppLocale } from '@/domain/types';
import { APP_NAME } from '@/lib/brand';

/**
 * Public Terms and Privacy pages, reachable signed out. Text lives in src/content/legal/ (one file
 * per page and language): "## " lines start sections; the rest is the markdown subset (paragraphs,
 * lists, bold, links). {appName} is replaced with the app's name.
 */
export async function LegalPage({ kind }: { kind: 'terms' | 'privacy' }) {
  const t = await getTranslations('legal');
  const locale = (await getLocale()) as AppLocale;
  const source = LEGAL[kind][locale].replaceAll('{appName}', APP_NAME);
  const [intro = '', ...sections] = source.split(/^## /m);
  return (
    <main className="mx-auto min-h-dvh max-w-160 px-4 pt-4 pb-10">
      <Link
        href="/"
        aria-label={t('back')}
        className="-ml-2 flex size-11 items-center justify-center rounded-full"
      >
        <BackIcon size={22} />
      </Link>
      <h1 className="mt-2 mb-3 text-h2 font-semibold">{t(`${kind}Title`)}</h1>
      <div className="flex flex-col gap-6 text-body text-text-2">
        {intro.trim() && <Markdown source={intro} />}
        {sections.map((s) => {
          const [heading = '', ...body] = s.split('\n');
          return (
            <section key={heading}>
              <h2 className="mb-2 text-lead font-semibold text-ink">{heading.trim()}</h2>
              <Markdown source={body.join('\n')} />
            </section>
          );
        })}
      </div>
    </main>
  );
}

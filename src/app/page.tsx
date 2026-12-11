import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages, getTranslations } from 'next-intl/server';
import { Landing } from '@/components/landing/Landing';
import { APP_NAME } from '@/lib/brand';

// The front page. The OG image is the hero at 1200×630 (`npm run landing:shots -- --og`).
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('landing');
  const locale = await getLocale();
  const title = t('metaTitle', { appName: APP_NAME });
  const description = t('metaDescription');
  const image = {
    url: `/landing/og-${locale}.jpg`,
    width: 1200,
    height: 630,
    alt: t('ogAlt', { appName: APP_NAME }),
  };
  return {
    title: { absolute: title },
    description,
    openGraph: {
      type: 'website',
      siteName: APP_NAME,
      title,
      description,
      locale: locale === 'th' ? 'th_TH' : 'en_US',
      images: [image],
    },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
  };
}

export default async function Home() {
  const m = await getMessages();
  // Only what the client parts use (the header button, the language switch); the rest renders on
  // the server, so the page doesn't ship the app's ~1,000 messages.
  const client = {
    landing: { nav: m.landing.nav },
    auth: { language: m.auth.language, lang: m.auth.lang },
  };
  return (
    <NextIntlClientProvider messages={client}>
      {/* The front page keeps the school look whatever theme a returning visitor picked; light
          and dark still apply. */}
      <div className="no-palette bg-ground">
        <Landing />
      </div>
    </NextIntlClientProvider>
  );
}

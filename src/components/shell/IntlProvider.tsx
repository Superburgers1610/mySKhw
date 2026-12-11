'use client';

import { NextIntlClientProvider } from 'next-intl';
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { onLocaleChange, readLocale, readPseudo } from '@/lib/locale';
import { pseudoMessages } from '@/lib/pseudo';
import en from '../../../messages/en.json';
import th from '../../../messages/th.json';

const messageSet = () => {
  const locale = readLocale();
  return locale === 'en' && readPseudo() ? 'pseudo' : locale;
};

/**
 * Messages for the app and the 404 page, picked in the browser (lib/locale.ts) so those pages stay
 * static. The static render is English; the app pages show only their skeleton until the store
 * loads anyway, and the sign-in pages get the server's language from (entry)/layout.tsx.
 * Both languages ship (~27 KB gzipped); load the other one lazily if the bundle matters.
 */
export function IntlProvider({ children }: { children: React.ReactNode }) {
  const set = useSyncExternalStore(onLocaleChange, messageSet, () => 'en' as const);
  const locale = set === 'th' ? 'th' : 'en';
  const messages = useMemo(
    () => (set === 'th' ? th : set === 'pseudo' ? pseudoMessages(en) : en),
    [set],
  );
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  return (
    // One school on Asia/Bangkok; dates themselves go through domain/format.ts.
    <NextIntlClientProvider locale={locale} messages={messages} timeZone="Asia/Bangkok">
      {children}
    </NextIntlClientProvider>
  );
}

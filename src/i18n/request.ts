// next-intl without i18n routing: locale from our cookie, else Accept-Language.
import { cookies, headers } from 'next/headers';
import { getRequestConfig } from 'next-intl/server';
import { isLocale, pickLocale } from '@/domain/locale';
import { LOCALE_COOKIE, PSEUDO_COOKIE } from '@/lib/brand';
import { pseudoMessages } from '@/lib/pseudo';

export default getRequestConfig(async () => {
  const jar = await cookies();
  const fromCookie = jar.get(LOCALE_COOKIE)?.value;
  const locale = isLocale(fromCookie)
    ? fromCookie
    : pickLocale((await headers()).get('accept-language'));
  const messages = (await import(`../../messages/${locale}.json`)).default;
  // Dev Tool pseudo-locale: dev builds only, on top of English.
  const pseudo =
    process.env.NEXT_PUBLIC_DEV_TOOLS === 'true' &&
    locale === 'en' &&
    jar.get(PSEUDO_COOKIE)?.value === '1';
  return { locale, messages: pseudo ? pseudoMessages(messages) : messages };
});

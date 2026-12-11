import type { AppLocale } from './types';

export const LOCALES: readonly AppLocale[] = ['en', 'th'];
const DEFAULT_LOCALE: AppLocale = 'en';

export const isLocale = (v: unknown): v is AppLocale => LOCALES.includes(v as AppLocale);

/** First visit: Thai if the browser prefers any `th*` language first among supported ones, else English. */
export function pickLocale(acceptLanguage: string | null | undefined): AppLocale {
  for (const part of (acceptLanguage ?? '').split(',')) {
    const base = part.split(';')[0]?.trim().toLowerCase().split('-')[0];
    if (isLocale(base)) return base;
  }
  return DEFAULT_LOCALE;
}

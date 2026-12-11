import type en from '../messages/en.json';
import type { AppLocale } from '@/domain/types';

// Typed message keys and locales: a missing or misspelled key is a TypeScript error.
declare module 'next-intl' {
  interface AppConfig {
    Locale: AppLocale;
    Messages: typeof en;
  }
}

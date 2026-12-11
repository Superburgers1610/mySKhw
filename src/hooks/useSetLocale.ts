import { useRouter } from 'next/navigation';
import { useCallback } from 'react';
import type { AppLocale } from '@/domain/types';
import { LOCALE_COOKIE } from '@/lib/brand';
import { writeLangCookie } from '@/lib/locale';

/**
 * Switches the UI language at once: sets the cookie (messages and server-rendered pages follow it)
 * and the store. The store loads on demand (the front page's toggle doesn't ship it) and is
 * rehydrated before the write, so saved data is never replaced by defaults.
 */
export function useSetLocale() {
  const router = useRouter();
  return useCallback(
    (locale: AppLocale) => {
      writeLangCookie(LOCALE_COOKIE, locale);
      router.refresh();
      void import('@/store').then(async ({ useAppStore }) => {
        if (!useAppStore.persist.hasHydrated()) await useAppStore.persist.rehydrate();
        useAppStore.getState().updateSettings({ locale });
      });
    },
    [router],
  );
}

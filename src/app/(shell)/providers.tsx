'use client';

import { useEffect } from 'react';
import { APP_SLUG } from '@/lib/brand';
import { listenForInstall } from '@/lib/install';
import { prefersReducedMotion } from '@/lib/motion';
import { applyTheme } from '@/lib/theme';
import { saveIcsOptions } from '@/services/data';
import { savePushPrefs, subscribePush } from '@/services/push';
import { USE_SUPABASE } from '@/services/supabase';
import { refreshFromServer, useAppStore } from '@/store';
import { useToasts } from '@/store/toasts';

export function Providers({ children }: { children: React.ReactNode }) {
  useEffect(() => listenForInstall(), []);

  // Service worker in production builds only; in dev it would serve stale code. A worker left on
  // localhost by an earlier `npm start` is removed in dev, with its caches.
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    if (process.env.NODE_ENV === 'production') {
      void navigator.serviceWorker.register(`/sw.js?slug=${APP_SLUG}`);
      return;
    }
    void navigator.serviceWorker.getRegistrations().then(async (workers) => {
      if (!workers.length) return;
      await Promise.all(workers.map((w) => w.unregister()));
      await Promise.all((await caches.keys()).map((k) => caches.delete(k)));
      location.reload();
    });
  }, []);

  // A new deployment: checked on coming back to the app and every 30 minutes on screen.
  useEffect(() => {
    const mine = process.env.NEXT_PUBLIC_BUILD_ID;
    if (!mine) return;
    const check = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const { build } = await (await fetch('/api/version', { cache: 'no-store' })).json();
        if (build && build !== mine) useToasts.getState().push({ update: true });
      } catch {} // offline: next time
    };
    const every = setInterval(check, 30 * 60_000);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(every);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);

  // Real backend: the Offline banner follows the device. Coming back online sends the changes saved
  // offline and catches up; a push (sw.js) tells the open app to check for changes.
  useEffect(() => {
    if (!USE_SUPABASE) return;
    const follow = () => {
      useAppStore.getState().updateDev({ online: navigator.onLine });
      if (navigator.onLine) void refreshFromServer();
    };
    const onPush = (e: MessageEvent) => e.data === 'myskhw:refresh' && void refreshFromServer();
    useAppStore.getState().updateDev({ online: navigator.onLine });
    window.addEventListener('online', follow);
    window.addEventListener('offline', follow);
    navigator.serviceWorker?.addEventListener('message', onPush);
    return () => {
      window.removeEventListener('online', follow);
      window.removeEventListener('offline', follow);
      navigator.serviceWorker?.removeEventListener('message', onPush);
    };
  }, []);

  useEffect(() => {
    // Theme follows the store only after rehydration; before that the bootstrap script's
    // attributes are already right, and applying defaults would flash.
    let stopFollowingOs = () => {};
    // Rehydration also changes settings; only the user's later changes cross-fade.
    let ready = false;
    const sync = () => {
      const { theme, lightTheme, darkTheme, compact } = useAppStore.getState().settings;
      stopFollowingOs();
      stopFollowingOs = applyTheme(theme, lightTheme, darkTheme, compact);
    };
    let saving: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = useAppStore.subscribe((s, prev) => {
      // The bootstrap script's session mark follows sign-in and sign-out (lib/theme.ts).
      document.documentElement.dataset.session = s.session.userId ? 'in' : 'out';
      const a = s.settings;
      const b = prev.settings;
      if (!ready) return;
      // Real backend: reminder preferences go to the server, which sends the pushes.
      if (USE_SUPABASE && (a.notifications !== b.notifications || a.locale !== b.locale)) {
        clearTimeout(saving);
        saving = setTimeout(() => void savePushPrefs(a.notifications, a.locale), 1000);
      }
      if (USE_SUPABASE && a.ics !== b.ics) void saveIcsOptions(a.ics).catch(() => {});
      if (a.theme !== b.theme || a.lightTheme !== b.lightTheme || a.darkTheme !== b.darkTheme) {
        // Cross-fade the whole page; instant where unsupported or with reduced motion.
        if (document.startViewTransition && !prefersReducedMotion()) {
          document.startViewTransition(sync);
        } else sync();
      } else if (a.compact !== b.compact) sync();
    });
    // After mount, so the first client render matches the server (persist uses skipHydration).
    // Real backend: then load this user's data (or none, when signed out) from the server.
    void Promise.resolve(useAppStore.persist.rehydrate()).then(() => {
      ready = true;
      sync();
      if (USE_SUPABASE) {
        void refreshFromServer(); // a full load only when something changed
        if (useAppStore.getState().settings.notifications.enabled) void subscribePush();
      }
    });
    return () => {
      unsubscribe();
      stopFollowingOs();
    };
  }, []);

  return children;
}

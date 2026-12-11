import { useSyncExternalStore } from 'react';
import { useAppStore } from '@/store';

/** True once the persisted store has loaded. Until then show a skeleton, never the wrong page. */
export const useHydrated = (): boolean =>
  useSyncExternalStore(
    (onChange) => useAppStore.persist.onFinishHydration(onChange),
    () => useAppStore.persist.hasHydrated(),
    () => false,
  );

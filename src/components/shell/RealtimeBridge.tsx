'use client';

import { useEffect } from 'react';
import { useHydrated } from '@/hooks/useHydrated';
import { connectRealtime, useAppStore } from '@/store';

/** Subscribes the store to the user's realtime channels once the persisted store has loaded. */
export function RealtimeBridge() {
  const hydrated = useHydrated();
  // Resubscribe when the user, their classes or a simulated role change (the teacher channel).
  const key = useAppStore(
    (s) =>
      `${s.session.userId}|${Object.values(s.memberships)
        .filter((m) => m.userId === s.session.userId)
        .map((m) => `${m.classId}:${s.dev.roleOverride[m.classId] ?? m.role}`)
        .join(',')}`,
  );
  useEffect(() => (hydrated ? connectRealtime() : undefined), [hydrated, key]);
  // The persisted Dev Tool latency reaches the mock service once the store has loaded.
  useEffect(() => {
    if (hydrated)
      useAppStore.getState().updateDev({ latencyMs: useAppStore.getState().dev.latencyMs });
  }, [hydrated]);
  return null;
}

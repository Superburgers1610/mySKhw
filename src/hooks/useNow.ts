import { useEffect, useMemo, useState } from 'react';
import { now } from '@/lib/clock';
import { useAppStore } from '@/store';

/**
 * The current time, refreshed every `everyMs` (overdue and "Today" move on their own) and at once
 * when the Dev Tool travels in time.
 */
export function useNow(everyMs = 60_000): Date {
  const [tick, setTick] = useState(0);
  const offset = useAppStore((s) => s.dev.clockOffsetMs);
  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), everyMs);
    return () => clearInterval(id);
  }, [everyMs]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- tick and offset are the triggers
  return useMemo(() => now(), [tick, offset]);
}

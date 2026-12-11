import { useTranslations } from 'next-intl';
import { useCallback } from 'react';

/** A length of time in words: "45 min", "2 h", "1 h 30 min" (Thai: นาที, ชม.). */
export function useDuration() {
  const t = useTranslations('planner');
  return useCallback(
    (minutes: number) => {
      const h = Math.floor(minutes / 60);
      const m = minutes % 60;
      return h && m ? t('hoursMinutes', { h, m }) : h ? t('hours', { h }) : t('minutes', { m });
    },
    [t],
  );
}

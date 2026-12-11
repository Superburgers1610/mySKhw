import { useLocale, useTranslations } from 'next-intl';
import { useCallback } from 'react';
import type { DateInput } from '@/domain/dates';
import { formatDate, formatRelative, formatTimeRange, type DateStyle } from '@/domain/format';
import { useAppStore } from '@/store';

/** Date formatting bound to the UI language and the user's year and time settings. */
export function useFormat() {
  const locale = useLocale();
  const t = useTranslations('format');
  const yearFormat = useAppStore((s) => s.settings.yearFormat);
  const timeFormat = useAppStore((s) => s.settings.timeFormat);
  const opts = { locale, yearFormat, timeFormat };
  const date = useCallback(
    (d: DateInput, style: DateStyle) => formatDate(d, style, { locale, yearFormat, timeFormat }),
    [locale, yearFormat, timeFormat],
  );
  const range = useCallback(
    (a: DateInput, b: DateInput) =>
      formatTimeRange(a, b, { locale, yearFormat, timeFormat }, (start, end) =>
        t('timeRange', { start, end }),
      ),
    [locale, yearFormat, timeFormat, t],
  );
  const relative = useCallback(
    (d: DateInput, now: Date) => formatRelative(d, now, { locale }),
    [locale],
  );
  /** A time of day ("HH:mm", bell times) in the user's 12/24-hour format. */
  const clock = useCallback((hhmm: string) => date(`2000-01-03T${hhmm}:00`, 'time'), [date]);
  return { date, range, relative, clock, locale: opts.locale };
}

import { useTranslations } from 'next-intl';
import { useCallback } from 'react';
import { dueLabel, type DueLabel } from '@/domain/feed';
import type { ISODate } from '@/domain/types';
import { useFormat } from '@/hooks/useFormat';

type Translate = ReturnType<typeof useTranslations<'due'>>;
type FormatDate = ReturnType<typeof useFormat>['date'];

/**
 * The due label's words ("Today", "3:30 PM", "Fri, 8:00 AM", "23 Sep"), for rows and the drawer.
 * `long` names the day even for today's times ("Today, 3:30 PM"), as the drawer does.
 */
export function useDueText() {
  const { date } = useFormat();
  const t = useTranslations('due');
  return useCallback(
    (due: ISODate | null, allDay: boolean, now: Date, long = false) => {
      const label = dueLabel(due, allDay, now);
      return long && label.kind === 'time'
        ? t('dayAt', { day: t('today'), time: date(label.at, 'time') })
        : dueText(label, date, t);
    },
    [date, t],
  );
}

function dueText(label: DueLabel, date: FormatDate, t: Translate): string {
  switch (label.kind) {
    case 'none':
      return '';
    case 'today':
      return t('today');
    case 'time':
      return date(label.at, 'time');
    case 'tomorrow':
      return label.time ? t('tomorrowAt', { time: date(label.at, 'time') }) : t('tomorrow');
    case 'weekday':
    case 'date': {
      const day = date(label.at, label.kind === 'weekday' ? 'weekday' : 'date');
      return label.time ? t('dayAt', { day, time: date(label.at, 'time') }) : day;
    }
  }
}

'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { dayKey } from '@/domain/dates';
import { useFeedItems } from '@/hooks/useFeed';
import { useHydrated } from '@/hooks/useHydrated';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useNow } from '@/hooks/useNow';
import { BandPage } from '@/components/shell/BandPage';
import { useDetail } from './Schedule';
import { Timetable, TimetableDays, useTimetableClass } from './Timetable';

/**
 * Timetable tab. No dates, since it's the same every week. Phones pick a weekday in the band and
 * list its periods; from 768px the whole week is one grid.
 */
export function TimetableScreen() {
  const hydrated = useHydrated();
  // Before the store loads: the band (with room for the phone's day picker) and an empty sheet,
  // so nothing jumps.
  return hydrated ? (
    <TimetableBody />
  ) : (
    <BandPage title="" band={<div className="mt-3 h-12 tall:mt-4 md:hidden" />}>
      {null}
    </BandPage>
  );
}

function TimetableBody() {
  const t = useTranslations('schedule');
  const wide = useMediaQuery('(min-width: 768px)');
  const now = useNow();
  const today = dayKey(now);
  const [day, setDay] = useState<string | null>(null);
  const classId = useTimetableClass();
  // A period's due work opens in the same drawer as on the Calendar.
  const detail = useDetail(useFeedItems(), now);
  return (
    <BandPage
      title={t('timetableTitle')}
      band={
        !wide && classId ? (
          <TimetableDays classId={classId} today={today} selected={day ?? today} onPick={setDay} />
        ) : undefined
      }
    >
      <Timetable
        today={today}
        now={now}
        day={wide ? null : (day ?? today)}
        onOpen={detail.onOpen}
      />
      {detail.element}
    </BandPage>
  );
}

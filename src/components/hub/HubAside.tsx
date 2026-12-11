'use client';

import { useTranslations } from 'next-intl';
import type { CSSProperties } from 'react';
import { dayDiff } from '@/domain/dates';
import { comingUp, idOf, titleOf } from '@/domain/feed';
import { useItemParam } from '@/hooks/useItemParam';
import type { FeedItem } from '@/domain/types';
import { useFormat } from '@/hooks/useFormat';
import { AsideCard } from './AsideCard';
import { TodayPlanCard } from '@/components/planner/TodayPlan';
import { NoticesCard } from './Notices';

/**
 * The desktop right column, 1280 px and up: today's plan, Notices and Coming up. Everything here is
 * the user's own data; nothing about classmates' completions.
 */
export function HubAside({
  items,
  now,
  plan = true,
}: {
  items: FeedItem[];
  now: Date;
  /** Teachers don't plan: their overview shows only Notices and Coming up. */
  plan?: boolean;
}) {
  const t = useTranslations('hub');
  return (
    <aside aria-label={t('aside')} className="flex flex-col gap-4">
      {plan && <TodayPlanCard items={items} now={now} />}
      <NoticesCard now={now} />
      <ComingUpCard items={items} now={now} />
    </aside>
  );
}

function ComingUpCard({ items, now }: { items: FeedItem[]; now: Date }) {
  const t = useTranslations();
  const { date } = useFormat();
  const next = comingUp(items, now);
  const { openItem } = useItemParam();
  return (
    <AsideCard title={t('hub.comingUp.title')}>
      {next.length === 0 ? (
        <p className="border-t border-line px-4 py-3 text-small text-text-2">
          {t('hub.comingUp.empty')}
        </p>
      ) : (
        <ul aria-label={t('hub.comingUp.label')}>
          {next.map((i) => {
            if (i.kind !== 'class') return null;
            const due = i.effectiveDue!;
            const subject = i.subject;
            const event = i.assignment.type === 'EVENT';
            const style = subject
              ? ({ '--subject': `var(--subject-${subject.color})` } as CSSProperties)
              : undefined;
            return (
              <li key={idOf(i)} className="border-t border-line">
                <button
                  type="button"
                  onClick={() => openItem(i.assignment.id)}
                  className="flex w-full cursor-pointer justify-between gap-3 px-4 py-2.5 text-left transition-colors duration-150 hover:bg-surface-2 active:scale-[.99]"
                >
                  <span className="flex min-w-0 flex-col">
                    <span className="text-body font-medium">{titleOf(i)}</span>
                    {event || !subject ? (
                      <span className="text-small text-text-2">
                        {event
                          ? (i.assignment.location ?? t('types.EVENT'))
                          : t('filters.classWide')}
                      </span>
                    ) : (
                      <span className="text-small text-text-2" style={style}>
                        <span className="font-medium text-(--subject)">{subject.name}</span>
                        <span aria-hidden className="mx-1.5">
                          ·
                        </span>
                        {t(`types.${i.assignment.type}`)}
                      </span>
                    )}
                  </span>
                  <span className="flex shrink-0 flex-col items-end text-small text-text-2">
                    <span>{date(due, dayDiff(due, now) < 7 ? 'weekday' : 'date')}</span>
                    {!i.allDay && <span>{date(due, 'time')}</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </AsideCard>
  );
}

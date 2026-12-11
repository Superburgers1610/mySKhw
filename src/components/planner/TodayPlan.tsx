'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useMemo, type CSSProperties } from 'react';
import { dayKey } from '@/domain/dates';
import { idOf, isCompletedItem, titleOf } from '@/domain/feed';
import { blockItemId, planHref } from '@/domain/planner';
import { clockOf } from '@/domain/schedule';
import type { FeedItem } from '@/domain/types';
import { useFormat } from '@/hooks/useFormat';
import { ClockIcon } from '@/components/icons';
import { AsideCard } from '@/components/hub/AsideCard';
import { cx } from '@/components/ui/cx';
import { useAppStore } from '@/store';
import type { Planned } from './Timeline';

/** The user's plan for `day`, in time order; blocks whose work is gone are left out. */
export function useDayPlan(items: FeedItem[], day: string): Planned[] {
  const userId = useAppStore((s) => s.session.userId);
  const planBlocks = useAppStore((s) => s.planBlocks);
  return useMemo(() => {
    const byId = new Map(items.map((i) => [idOf(i), i]));
    return Object.values(planBlocks)
      .filter((b) => b.userId === userId && b.day === day)
      .flatMap((block): Planned[] => {
        const item = byId.get(blockItemId(block));
        return item ? [{ block, item }] : [];
      })
      .sort((a, b) => a.block.start - b.block.start);
  }, [items, planBlocks, userId, day]);
}

/**
 * The Hub's way into today's plan, in the band, so the first task row doesn't move. Shows the next
 * planned block's time, or "Plan". Phones get the icon alone, so the date stays whole.
 */
export function TodayPlanButton({ items, now }: { items: FeedItem[]; now: Date }) {
  const t = useTranslations('planner');
  const { clock } = useFormat();
  const today = dayKey(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const next = useDayPlan(items, today).find(
    (p) => p.block.start + p.block.minutes > nowMin && !isCompletedItem(p.item),
  );
  const time = next && clock(clockOf(next.block.start));
  return (
    <Link
      href={planHref(today)}
      aria-label={
        next ? t('nextLabel', { title: titleOf(next.item), time: time! }) : t('todayTitle')
      }
      className="flex h-11 w-11 shrink-0 items-center justify-center gap-1.5 rounded-field border border-band-control-border bg-band-control text-small font-semibold text-band-ink tabular-nums active:opacity-80 sm:w-auto sm:px-3"
    >
      <ClockIcon size={18} />
      <span className="hidden sm:inline">{time ?? t('title')}</span>
    </Link>
  );
}

/** Desktop right column (≥ 1280px): today's plan, each block's time and work. */
export function TodayPlanCard({ items, now }: { items: FeedItem[]; now: Date }) {
  const t = useTranslations('planner');
  const tt = useTranslations('types');
  const { clock } = useFormat();
  const today = dayKey(now);
  const plan = useDayPlan(items, today);
  return (
    <AsideCard title={t('todayTitle')}>
      {plan.length === 0 ? (
        <p className="border-t border-line px-4 py-3 text-small text-text-2">{t('nothingToday')}</p>
      ) : (
        <ul>
          {plan.map(({ block, item }) => {
            const subject = item.kind === 'class' ? item.subject : null;
            const done = isCompletedItem(item);
            return (
              <li key={block.id} className="border-t border-line">
                <Link
                  href={planHref(today)}
                  className="flex w-full justify-between gap-3 px-4 py-2.5 transition-colors duration-150 hover:bg-surface-2"
                >
                  <span className="flex min-w-0 flex-col">
                    <span
                      className={cx(
                        'truncate text-body',
                        done ? 'text-text-2 line-through' : 'font-medium',
                      )}
                    >
                      {titleOf(item)}
                    </span>
                    <span
                      className={cx(
                        'truncate text-small',
                        subject ? 'font-medium text-(--subject)' : 'text-text-2',
                      )}
                      style={
                        subject
                          ? ({ '--subject': `var(--subject-${subject.color})` } as CSSProperties)
                          : undefined
                      }
                    >
                      {subject?.name ?? tt('PERSONAL')}
                    </span>
                  </span>
                  <span className="shrink-0 text-small text-text-2 tabular-nums">
                    {clock(clockOf(block.start))}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <Link
        href={planHref(today)}
        className="flex h-11 items-center border-t border-line px-4 text-small font-semibold text-accent hover:bg-surface-2"
      >
        {t('openPlan')}
      </Link>
    </AsideCard>
  );
}

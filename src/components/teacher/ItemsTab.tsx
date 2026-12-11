'use client';

import { type MotionStyle } from 'motion/react';
import * as motion from 'motion/react-m';
import { useTranslations } from 'next-intl';
import { useState, type CSSProperties, type ReactNode } from 'react';
import { isOverdue, isDueSoon, type ClassFeedItem } from '@/domain/feed';
import type { ID } from '@/domain/types';
import { useFormat } from '@/hooks/useFormat';
import { useDueText } from '@/components/item/useDueText';
import { AnimatedItem } from '@/components/motion/vendor/AnimatedList';
import { Button } from '@/components/ui/Button';
import { cx } from '@/components/ui/cx';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { dur, ease, spring, staggerDelay } from '@/lib/motion';
import { copyText } from '@/lib/share';
import { useToasts } from '@/store/toasts';
import { useRoster } from './useTeacher';

/** Names shown inline before "+N more". */
const INLINE_NAMES = 8;

interface ItemsTabProps {
  items: ClassFeedItem[];
  now: Date;
  /** Desktop: a row opens the docked roster. Phones: a row expands inline. */
  desktop: boolean;
  selectedId: ID | null;
  onOpenRoster: (id: ID) => void;
}

/** Items tab: progress per item, no checkboxes (teachers don't check items off). */
export function ItemsTab({ items, now, desktop, selectedId, onOpenRoster }: ItemsTabProps) {
  const t = useTranslations('teacher.items');
  const [expanded, setExpanded] = useState<ID | null>(null);
  if (items.length === 0)
    return <p className="mt-6 text-center text-body text-text-2">{t('empty')}</p>;
  if (desktop)
    return (
      <ul className="overflow-hidden rounded-card border border-card-border bg-surface shadow-card">
        {items.map((item, i) => (
          <li
            key={item.assignment.id}
            style={{ '--i': i } as CSSProperties}
            className="border-line not-first:border-t"
          >
            <button
              type="button"
              onClick={() => onOpenRoster(item.assignment.id)}
              aria-current={item.assignment.id === selectedId || undefined}
              className="grid min-h-16 w-full cursor-pointer grid-cols-[minmax(0,1fr)_150px_minmax(80px,150px)_64px] items-center gap-4 px-5 py-2.5 text-left hover:bg-surface-2 aria-current:rounded-row aria-current:shadow-[inset_0_0_0_2px_var(--neon)]"
            >
              <Title item={item} />
              <Due item={item} now={now} />
              <Bar item={item} />
              <span className="text-right text-small font-semibold tabular-nums">
                {t('fraction', { done: item.completionCount, total: item.eligibleCount })}
              </span>
            </button>
          </li>
        ))}
      </ul>
    );
  return (
    // Rows in one card, as on desktop and the student hub, so a phone shows twice as many items.
    // An open row grows with layout (spring.soft) and the rows below slide down with it.
    <motion.ul
      layout
      transition={spring.soft}
      style={{ borderRadius: 16 }}
      className="overflow-hidden rounded-card border border-card-border bg-surface shadow-card"
    >
      {items.map((item, i) => {
        const open = expanded === item.assignment.id;
        return (
          <motion.li
            key={item.assignment.id}
            layout
            transition={spring.soft}
            // The open row's ring is rounded like desktop's, not a sharp rectangle; the radius is
            // in style so the layout animation keeps it round while the row grows.
            style={{ '--i': i, borderRadius: open ? 14 : 0 } as MotionStyle}
            className={cx(
              'border-line not-first:border-t',
              open && 'border-transparent shadow-[inset_0_0_0_2px_var(--neon)]',
            )}
          >
            <motion.button
              layout="position"
              type="button"
              aria-expanded={open}
              onClick={() => setExpanded(open ? null : item.assignment.id)}
              className="flex min-h-16 w-full cursor-pointer items-center gap-3 px-4 py-2.5 text-left"
            >
              <Title item={item} due={<Due item={item} now={now} />} />
              <span className="flex w-16 shrink-0 flex-col gap-1.5">
                <span className="text-right text-small font-semibold tabular-nums">
                  {t('fraction', { done: item.completionCount, total: item.eligibleCount })}
                </span>
                <Bar item={item} className="" />
              </span>
            </motion.button>
            {open && <Missing item={item} now={now} onOpenRoster={onOpenRoster} />}
          </motion.li>
        );
      })}
    </motion.ul>
  );
}

/** Title over "Subject · Type", plus the due date on phones (desktop gives it a column). */
function Title({ item, due }: { item: ClassFeedItem; due?: ReactNode }) {
  const t = useTranslations();
  const style = item.subject
    ? ({ '--subject': `var(--subject-${item.subject.color})` } as CSSProperties)
    : undefined;
  const type = item.assignment.type !== 'HOMEWORK' ? t(`types.${item.assignment.type}`) : null;
  const meta = [
    item.subject && (
      <span className="min-w-0 truncate font-medium text-(--subject)">{item.subject.name}</span>
    ),
    type && <span className="shrink-0 whitespace-nowrap">{type}</span>,
    due,
  ].filter(Boolean);
  return (
    <span className="flex min-w-0 flex-1 flex-col" style={style}>
      <span className="truncate text-body font-semibold">{item.assignment.title}</span>
      {/* Wraps whole parts at 320px rather than cutting the subject to "En…". */}
      <span className="flex min-w-0 flex-wrap items-center gap-1.5 text-small text-text-2">
        {meta.map((part, i) => (
          <span key={i} className={cx('flex items-center gap-1.5', i ? 'shrink-0' : 'min-w-0')}>
            {i > 0 && <span aria-hidden>·</span>}
            {part}
          </span>
        ))}
      </span>
    </span>
  );
}

function Due({ item, now }: { item: ClassFeedItem; now: Date }) {
  const t = useTranslations('teacher.items');
  const { date } = useFormat();
  const due = useDueText()(item.effectiveDue, item.allDay, now, true);
  const overdue = isOverdue(item, now, true);
  const soon = isDueSoon({ ...item, completedByMe: false }, now);
  return (
    <span
      className={cx(
        'shrink-0 text-small whitespace-nowrap',
        overdue ? 'font-semibold text-danger' : soon ? 'font-semibold text-accent' : 'text-text-2',
      )}
    >
      {overdue ? t('overdueWhen', { when: date(item.effectiveDue!, 'weekday') }) : due}
    </span>
  );
}

function Bar({ item, className = 'min-w-0 flex-1' }: { item: ClassFeedItem; className?: string }) {
  const t = useTranslations('teacher.items');
  return (
    <ProgressBar
      size="sm"
      value={item.eligibleCount ? item.completionCount / item.eligibleCount : 0}
      label={t('progressLabel', { done: item.completionCount, total: item.eligibleCount })}
      className={className}
    />
  );
}

/** The expanded row: who hasn't done it, "+N more", Open full roster, Copy names. */
function Missing({
  item,
  now,
  onOpenRoster,
}: {
  item: ClassFeedItem;
  now: Date;
  onOpenRoster: (id: ID) => void;
}) {
  const t = useTranslations('teacher.items');
  const toast = useToasts((s) => s.push);
  const roster = useRoster(item.assignment.id);
  if (!roster) return null;
  const names = roster.notYet.map((r) => r.name);
  const overdue = isOverdue(item, now, true);
  return (
    <motion.div
      layout="position"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: { duration: dur.base, ease: ease.out } }}
      className="border-t border-line px-4 pt-3 pb-4"
    >
      {names.length === 0 ? (
        <p className="text-small text-success">{t('allDone')}</p>
      ) : (
        <>
          <p className={cx('text-small font-semibold', overdue && 'text-danger')}>
            {overdue
              ? t('overdueNotDone', { count: names.length })
              : t('notDone', { count: names.length })}
          </p>
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {/* Name tags arrive one after another, staggered. */}
            {names.slice(0, INLINE_NAMES).map((n, i) => (
              <AnimatedItem
                key={n}
                delay={staggerDelay(i)}
                className="rounded-check bg-surface-2 px-2.5 py-1 text-small font-medium"
              >
                {n}
              </AnimatedItem>
            ))}
          </ul>
          {names.length > INLINE_NAMES && (
            <p className="mt-2 text-small text-text-2">
              {t('more', { count: names.length - INLINE_NAMES })}
            </p>
          )}
        </>
      )}
      <div className="mt-3 flex gap-2">
        <Button
          variant="secondary"
          className="flex-1"
          onClick={() => onOpenRoster(item.assignment.id)}
        >
          {t('openRoster')}
        </Button>
        {names.length > 0 && (
          <Button
            className="flex-1"
            onClick={async () => {
              if (await copyText(names.join('\n')))
                toast({ message: t('copied', { count: names.length }) });
            }}
          >
            {t('copyNames')}
          </Button>
        )}
      </div>
    </motion.div>
  );
}

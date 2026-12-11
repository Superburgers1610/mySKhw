'use client';

import { useTranslations } from 'next-intl';
import type { CSSProperties } from 'react';
import { isBigTask, isCompletedItem, isDueSoon, isOverdue, rowType, titleOf } from '@/domain/feed';
import type { FeedItem } from '@/domain/types';
import { useFormat } from '@/hooks/useFormat';
import { useCan } from '@/hooks/useRole';
import { PersonIcon } from '@/components/icons';
import { TypeIcon } from '@/components/item/TypeIcon';
import { useDueText } from '@/components/item/useDueText';
import { Checkbox } from '@/components/ui/Checkbox';
import { cx } from '@/components/ui/cx';

/** Hover and press tint the whole row, so the card's rounded edge clips them: on the body button
 *  alone, a press would show a hard-edged rectangle between the checkbox and the right padding. */
const ROW =
  'flex min-h-14 items-center gap-0.5 pr-3.5 transition-colors duration-150 compact:min-h-11 hover:bg-surface-2/60 has-[>button:active]:bg-surface-2 lg:gap-2 lg:pr-5';
/** The body: the row's tap target. Rounded, so its keyboard focus ring is too. */
const ROW_BUTTON =
  'flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-field py-1.5 text-left compact:py-0.5 focus-visible:-outline-offset-2';

interface FeedRowProps {
  item: FeedItem;
  now: Date;
  /** `from` is the ticked box, where a big task's burst starts. */
  onToggle: (item: FeedItem, from?: Element) => void;
  /** Tapping the row body (not the checkbox): the item drawer, or the personal-task form. */
  onOpen: (item: FeedItem) => void;
}

/**
 * One feed row: checkbox (44×44) · title (≤ 2 lines) · meta line. At least 56 px tall. Phones put
 * "Big task" beside the title and the due in the meta line; desktop moves both to a right-aligned
 * column. Rows never show a completion count.
 */
export function FeedRow({ item, now, onToggle, onOpen }: FeedRowProps) {
  const title = titleOf(item);
  const done = isCompletedItem(item);
  // Teachers never check class items off; their rows have no checkbox.
  const canComplete = useCan(
    'item.complete',
    item.kind === 'class' ? item.assignment.classId : null,
  );

  if (item.kind === 'class' && item.assignment.type === 'EVENT') {
    return <EventRow item={item} onOpen={onOpen} />;
  }

  return (
    <div className={cx(ROW, item.kind === 'class' && !canComplete && 'pl-4')}>
      {(item.kind === 'personal' || canComplete) && (
        <Checkbox
          checked={done}
          onChange={(e) => onToggle(item, e.currentTarget.closest('label') ?? undefined)}
          label={title}
        />
      )}
      <button
        type="button"
        onClick={() => onOpen(item)}
        aria-haspopup="dialog"
        className={ROW_BUTTON}
      >
        <RowText item={item} now={now} done={done} />
      </button>
    </div>
  );
}

function RowText({ item, now, done }: { item: FeedItem; now: Date; done: boolean }) {
  const t = useTranslations();
  const { date } = useFormat();
  const due = useDueText()(item.effectiveDue, item.allDay, now);
  const state = isOverdue(item, now) ? 'overdue' : isDueSoon(item, now) ? 'soon' : 'plain';
  const big = isBigTask(item);
  const type = rowType(item);
  const subject = item.kind === 'class' ? item.subject : null;
  const style = subject
    ? ({ '--subject': `var(--subject-${subject.color})` } as CSSProperties)
    : undefined;
  const bigTag = (
    <span className="shrink-0 rounded-check bg-big-bg px-1.75 text-caption leading-4.5 font-medium whitespace-nowrap text-big-fg">
      {t('hub.bigTask')}
    </span>
  );

  return (
    <>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex min-w-0 items-start gap-2">
          <span
            className={cx(
              'line-clamp-2 min-w-0 text-body',
              done ? 'text-text-2' : 'font-medium text-ink',
            )}
          >
            {titleOf(item)}
          </span>
          {big && <span className="mt-0.75 flex lg:hidden">{bigTag}</span>}
        </span>
        <span className="flex min-w-0 items-center gap-1.5 text-small text-text-2" style={style}>
          {/* The subject name carries its color; data never uses the accent. */}
          <span className={cx('min-w-0 truncate', subject && 'font-medium text-(--subject)')}>
            {item.kind === 'class'
              ? (subject?.name ?? t('filters.classWide'))
              : t('types.PERSONAL')}
          </span>
          {/* The type, as text, only when it isn't Homework. */}
          {type && (
            <>
              <span aria-hidden>·</span>
              <span className="shrink-0 whitespace-nowrap">{t(`types.${type}`)}</span>
            </>
          )}
          {due && (
            <span className="flex min-w-0 shrink-0 items-center gap-1.5 lg:hidden">
              <span aria-hidden>·</span>
              <Due text={due} state={state} />
            </span>
          )}
          {item.kind === 'class' && item.isOverridden && (
            // "Your date": plain text-2 with a person icon; never accent or link styling.
            <span className="flex shrink-0 items-center gap-1 whitespace-nowrap">
              <PersonIcon size={14} className="shrink-0" />
              {t('due.personalDate')}
              {item.assignment.dueDate && (
                <span className="hidden text-text-2 sm:inline">
                  <span aria-hidden className="mx-1.5">
                    ·
                  </span>
                  {t('due.classDate', { date: date(item.assignment.dueDate, 'weekday') })}
                </span>
              )}
            </span>
          )}
        </span>
      </span>
      {/* Desktop: Big task and due on the right. */}
      {(big || due) && (
        <span className="hidden shrink-0 items-center gap-3 lg:flex">
          {big && bigTag}
          <span className="flex w-37.5 justify-end text-small">
            {due && <Due text={due} state={state} />}
          </span>
        </span>
      )}
    </>
  );
}

/** The due label. Overdue uses the danger color; due soon uses the accent, after a dot. */
function Due({ text, state }: { text: string; state: 'overdue' | 'soon' | 'plain' }) {
  const t = useTranslations('due');
  if (state === 'plain') return <span className="truncate whitespace-nowrap">{text}</span>;
  return (
    <span
      className={cx(
        'flex items-center gap-1.25 font-semibold whitespace-nowrap',
        state === 'overdue' ? 'text-danger' : 'text-accent',
      )}
    >
      {state === 'soon' && <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-neon" />}
      <span aria-hidden>{text}</span>
      <span className="sr-only">
        {state === 'overdue' ? t('overdueSr', { due: text }) : t('soonSr', { due: text })}
      </span>
    </span>
  );
}

function EventRow({
  item,
  onOpen,
}: {
  item: FeedItem & { kind: 'class' };
  onOpen: (item: FeedItem) => void;
}) {
  const t = useTranslations();
  const { range } = useFormat();
  const a = item.assignment;
  const when =
    a.allDay || !a.dueDate ? t('due.allDay') : a.endDate ? range(a.dueDate, a.endDate) : '';
  return (
    <div className={ROW}>
      <span className="flex size-11 shrink-0 items-center justify-center text-text-2">
        <TypeIcon type="EVENT" size={18} />
      </span>
      <button
        type="button"
        onClick={() => onOpen(item)}
        aria-haspopup="dialog"
        className={ROW_BUTTON}
      >
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="line-clamp-2 text-body font-medium">
            <span aria-hidden>{a.title}</span>
            <span className="sr-only">{t('item.eventSr', { title: a.title })}</span>
          </span>
          <span className="flex min-w-0 items-center gap-1.5 text-small text-text-2">
            <span className="shrink-0 whitespace-nowrap lg:hidden">{when}</span>
            {a.location && (
              <>
                <span aria-hidden className="lg:hidden">
                  ·
                </span>
                <span className="min-w-0 truncate">{a.location}</span>
              </>
            )}
          </span>
        </span>
        <span className="hidden w-37.5 shrink-0 justify-end text-small whitespace-nowrap text-text-2 lg:flex">
          {when}
        </span>
      </button>
    </div>
  );
}

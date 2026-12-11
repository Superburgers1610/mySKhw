'use client';

import { useTranslations } from 'next-intl';
import { useState, type CSSProperties } from 'react';
import type { ClassFeedItem } from '@/domain/feed';
import { initials } from '@/domain/format';
import { useFormat } from '@/hooks/useFormat';
import { useCan } from '@/hooks/useRole';
import { CloseIcon, CopyIcon, EditIcon } from '@/components/icons';
import { useDueText } from '@/components/item/useDueText';
import { Button } from '@/components/ui/Button';
import { cx } from '@/components/ui/cx';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { Segmented } from '@/components/ui/Segmented';
import { Sheet } from '@/components/ui/Sheet';
import { copyText } from '@/lib/share';
import { useToasts } from '@/store/toasts';
import { useRoster } from './useTeacher';

interface RosterProps {
  item: ClassFeedItem;
  now: Date;
  onClose: () => void;
  onEdit: () => void;
}

type Tab = 'done' | 'notYet';
interface TabProps {
  tab: Tab;
  setTab: (tab: Tab) => void;
}

/** Phones: the roster as a sheet. It always opens on Not yet. */
export function RosterSheet(props: RosterProps & { open: boolean }) {
  const [tab, setTab] = useState<Tab>('notYet');
  const p = { ...props, tab, setTab };
  return (
    <Sheet
      open={props.open}
      onClose={props.onClose}
      title={props.item.assignment.title}
      size="lg"
      footer={<RosterFooter {...p} />}
    >
      <RosterBody {...p} />
    </Sheet>
  );
}

/** Desktop: the roster docked on the right. */
export function RosterPanel(props: RosterProps) {
  const t = useTranslations('teacher.roster');
  const [tab, setTab] = useState<Tab>('notYet');
  const p = { ...props, tab, setTab };
  return (
    <aside
      aria-label={props.item.assignment.title}
      className="flex h-full flex-col overflow-hidden rounded-panel border border-card-border bg-surface shadow-card"
    >
      <div className="flex items-start gap-2 px-5 pt-5">
        <div className="min-w-0 flex-1">
          <Meta {...props} />
          <h2 className="mt-1 text-h3 font-semibold">{props.item.assignment.title}</h2>
        </div>
        <button
          type="button"
          onClick={props.onClose}
          aria-label={t('close')}
          className="-mt-2 -mr-2 flex size-11 cursor-pointer items-center justify-center rounded-full text-text-2 hover:bg-surface-2"
        >
          <CloseIcon size={18} />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-3 pb-4">
        <RosterBody {...p} hideMeta />
      </div>
      <div className="border-t border-line px-5 py-3">
        <RosterFooter {...p} />
      </div>
    </aside>
  );
}

function Meta({ item, now }: RosterProps) {
  const t = useTranslations();
  const due = useDueText()(item.effectiveDue, item.allDay, now, true);
  const style = item.subject
    ? ({ '--subject': `var(--subject-${item.subject.color})` } as CSSProperties)
    : undefined;
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-small" style={style}>
      <span className="rounded-check bg-surface-2 px-2 py-0.5 text-caption font-medium text-text-2">
        {t(`types.${item.assignment.type}`)}
      </span>
      {item.subject && <span className="font-medium text-(--subject)">{item.subject.name}</span>}
      {due && <span className="font-semibold text-accent">{due}</span>}
    </p>
  );
}

function RosterBody(props: RosterProps & TabProps & { hideMeta?: boolean }) {
  const { item, hideMeta, tab, setTab } = props;
  const t = useTranslations('teacher.roster');
  const { date } = useFormat();
  const roster = useRoster(item.assignment.id);
  const [byTime, setByTime] = useState(false);
  if (!roster) return null;
  const total = roster.done.length + roster.notYet.length;
  const pct = total ? Math.round((roster.done.length / total) * 100) : 0;
  const done = byTime
    ? [...roster.done].sort((a, b) => a.completedAt.localeCompare(b.completedAt))
    : roster.done;
  const rows =
    tab === 'done'
      ? done.map((r) => ({
          ...r,
          right: t('doneAt', {
            day: date(r.completedAt, 'weekday'),
            time: date(r.completedAt, 'time'),
          }),
        }))
      : roster.notYet.map((r) => ({ ...r, right: t('notYetTag') }));

  return (
    <>
      {/* Subject colors are AA on the card surface only, so the meta line sits in the card. */}
      <div className="rounded-card border border-card-border bg-surface px-4 pt-3.5 pb-3 shadow-card">
        {!hideMeta && (
          <div className="mb-2">
            <Meta {...props} />
          </div>
        )}
        <div className="flex items-baseline gap-2">
          <span className="text-numeral font-light tabular-nums">{roster.done.length}</span>
          <span className="text-body text-text-2">{t('of', { total })}</span>
          <span className="flex-1" />
          <span className="text-h3 font-medium tabular-nums">{pct}%</span>
        </div>
        <ProgressBar
          value={total ? roster.done.length / total : 0}
          label={t('progressLabel', { done: roster.done.length, total })}
          className="mt-2"
        />
      </div>
      <Segmented
        label={t('tabs')}
        value={tab}
        onChange={setTab}
        className="mt-3"
        options={[
          { value: 'done', label: t('done', { count: roster.done.length }) },
          { value: 'notYet', label: t('notYet', { count: roster.notYet.length }) },
        ]}
      />
      <div className="mt-3 mb-1.5 flex min-h-8 items-center justify-between px-0.5">
        <span className="text-small text-text-2">
          {tab === 'done' && byTime ? t('sortTime') : t('sortName')}
        </span>
        {tab === 'done' && roster.done.length > 1 && (
          <button
            type="button"
            onClick={() => setByTime((v) => !v)}
            className="flex h-11 cursor-pointer items-center text-small font-semibold text-accent"
          >
            {byTime ? t('byName') : t('byTime')}
          </button>
        )}
      </div>
      {rows.length === 0 ? (
        <p className="rounded-card bg-surface px-4 py-6 text-center text-body text-text-2 shadow-card">
          {tab === 'done' ? t('noneDone') : t('allDone')}
        </p>
      ) : (
        <ul className="overflow-hidden rounded-card border border-card-border bg-surface shadow-card">
          {rows.map((r) => (
            <li
              key={r.userId}
              className="flex min-h-14 items-center gap-3 border-line px-4 py-2 not-first:border-t"
            >
              <span
                aria-hidden
                className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-2 text-caption font-semibold text-text-2"
              >
                {initials(r.name)}
              </span>
              <span className="min-w-0 flex-1 truncate text-body font-medium">{r.name}</span>
              <span
                className={cx(
                  'shrink-0 text-small',
                  tab === 'done' ? 'text-text-2 tabular-nums' : 'font-medium text-text-2',
                )}
              >
                {r.right}
              </span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** Copy the list in view; the pencil opens the item form (managers and teachers). */
function RosterFooter({ item, onEdit, tab }: RosterProps & TabProps) {
  const t = useTranslations('teacher.roster');
  const toast = useToasts((s) => s.push);
  const roster = useRoster(item.assignment.id);
  const canEdit = useCan('item.edit', item.classRoom.id);
  if (!roster) return null;
  const names = (tab === 'done' ? roster.done : roster.notYet).map((r) => r.name);
  return (
    <div className="flex gap-2">
      <Button
        size="lg"
        className="flex-1"
        disabled={names.length === 0}
        onClick={async () => {
          if (await copyText(names.join('\n')))
            toast({ message: t('copied', { count: names.length }) });
        }}
      >
        <CopyIcon size={18} />
        {tab === 'done' ? t('copyDone') : t('copyNotYet')}
      </Button>
      {canEdit && (
        <Button
          variant="secondary"
          size="lg"
          onClick={onEdit}
          aria-label={t('edit')}
          className="w-13 px-0"
        >
          <EditIcon size={18} />
        </Button>
      )}
    </div>
  );
}

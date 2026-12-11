'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useState, type CSSProperties, type ReactNode } from 'react';
import { dayKey, fromInputs, sameDay, toInputDate, toInputTime } from '@/domain/dates';
import { isCompletedItem, isDueSoon, isOverdue, isTask } from '@/domain/feed';
import { shortName } from '@/domain/format';
import type { FeedItem, Workload } from '@/domain/types';
import { useFormat } from '@/hooks/useFormat';
import { useCan } from '@/hooks/useRole';
import {
  CheckIcon,
  ClockIcon,
  DeleteIcon,
  EditIcon,
  PersonIcon,
  WorkloadIcon,
} from '@/components/icons';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { RollingNumber } from '@/components/ui/RollingNumber';
import { CloseButton, Sheet } from '@/components/ui/Sheet';
import { cx } from '@/components/ui/cx';
import { useAppStore } from '@/store';
import { selectMyClasses } from '@/store/selectors';
import { useToasts } from '@/store/toasts';
import { ConfirmDialog } from './ConfirmDialog';
import { DateInput } from './DateInput';
import { Markdown } from './Markdown';
import { useDueText } from './useDueText';

export type ClassItem = FeedItem & { kind: 'class' };

interface ItemDetailProps {
  item: ClassItem;
  now: Date;
  onClose: () => void;
  /** Opens the edit form for this item (can manage only). */
  onEdit: () => void;
  /** Check off / un-check, with the hub's toast. */
  onToggle: (item: FeedItem, from?: Element) => void;
}

/**
 * Item detail as a bottom sheet (phones and tablets, and desktop below 1280). Class progress is
 * counts only; nothing here names who completed anything.
 */
export function ItemSheet({ open, ...props }: ItemDetailProps & { open: boolean }) {
  const { canComplete } = useItemActions(props.item);
  return (
    <Sheet
      open={open}
      onClose={props.onClose}
      title={props.item.assignment.title}
      header={(titleId) => <ItemHeader {...props} titleId={titleId} />}
      // Phones keep Edit/Delete in the body, so the bar is only for Check off.
      footer={canComplete ? <ItemFooter {...props} layout="sheet" /> : undefined}
    >
      <ItemBody {...props} layout="sheet" />
    </Sheet>
  );
}

/** Item detail docked on the right from 1280px, replacing the right column. */
export function ItemPanel(props: ItemDetailProps) {
  const t = useTranslations('item');
  const titleId = useId();
  // Not modal, so no focus trap; closing still hands focus back to the row that opened it.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    return () => {
      const lost = !document.activeElement || document.activeElement === document.body;
      if (lost && opener?.isConnected) opener.focus();
    };
  }, []);
  return (
    <aside
      aria-label={t('panel')}
      className="flex h-full flex-col overflow-hidden rounded-panel border border-card-border bg-ground shadow-float"
    >
      <div className="pt-2">
        <ItemHeader {...props} titleId={titleId} />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-6">
        <ItemBody {...props} layout="docked" />
      </div>
      <div className="border-t border-card-border bg-surface px-5 py-3">
        <ItemFooter {...props} layout="docked" />
      </div>
    </aside>
  );
}

type Layout = 'sheet' | 'docked';

/** What this user may do with the item (can(), never role strings). */
function useItemActions(item: ClassItem) {
  const a = item.assignment;
  return {
    // Teachers never check off; events and announcements have no checkbox.
    canComplete: useCan('item.complete', a.classId) && isTask(a),
    canEdit: useCan('item.edit', a.classId),
    canDelete: useCan('item.delete', a.classId),
  };
}

function ItemHeader({ item, onClose, titleId }: ItemDetailProps & { titleId: string }) {
  const t = useTranslations();
  const a = item.assignment;
  // In one class (most students), the class name is left out.
  const classCount = useAppStore((s) => selectMyClasses(s).length);
  const style = item.subject
    ? ({ '--subject': `var(--subject-${item.subject.color})` } as CSSProperties)
    : undefined;
  return (
    <div className="px-4 md:px-5">
      {/* With 2+ classes, the class name wraps to a second line as one piece ("Grade 10,
          Section B"), never cut to "Grade 1…" or broken before a lone "B". */}
      <div className="flex min-h-11 items-center gap-2" style={style}>
        <span className="shrink-0 rounded-check bg-surface-2 px-2 text-caption leading-5.5 font-medium text-text-2">
          {t(`types.${a.type}`)}
        </span>
        <span
          className={cx(
            'line-clamp-2 min-w-0 text-small font-semibold',
            item.subject ? 'text-(--subject)' : 'text-text-2',
          )}
        >
          {item.subject?.name ?? t('item.classWide')}
          {classCount > 1 && (
            <span className="font-normal text-text-2">
              <span aria-hidden className="mx-1.5">
                ·
              </span>
              <span className="inline-block">{item.classRoom.name}</span>
            </span>
          )}
        </span>
        <span className="flex-1" />
        <CloseButton onClick={onClose} label={t('common.close')} />
      </div>
      <h2
        id={titleId}
        className={cx(
          'mt-0.5 mb-4 text-h2 font-semibold tracking-[-0.015em]',
          isCompletedItem(item) ? 'text-text-2' : 'text-ink',
        )}
      >
        {a.title}
      </h2>
    </div>
  );
}

function ItemBody({ item, now, onEdit, onClose, layout }: ItemDetailProps & { layout: Layout }) {
  const t = useTranslations();
  const { date, relative } = useFormat();
  const a = item.assignment;
  const users = useAppStore((s) => s.users);
  const canOverride = useCan('item.override', a.classId);
  const canEdit = useCan('item.edit', a.classId);
  const canDelete = useCan('item.delete', a.classId);
  const event = a.type === 'EVENT';
  const task = isTask(a);

  const poster = users[a.createdBy];
  const editor = a.updatedBy ? users[a.updatedBy] : undefined;

  return (
    <div className="flex flex-col gap-3 text-ink">
      <div className="overflow-hidden rounded-card border border-card-border bg-surface shadow-card">
        {event ? <EventRows item={item} /> : <ClassDueRow item={item} now={now} />}
        {task && canOverride && <YourDueRow item={item} now={now} />}
        {a.workload && <WorkloadRow value={a.workload} />}
      </div>

      {a.description && (
        <div className="rounded-card border border-card-border bg-surface px-4 py-3.5 text-body shadow-card">
          <Markdown source={a.description} />
        </div>
      )}

      {task && <ProgressCard item={item} />}

      {(poster || editor) && (
        <p className="mx-0.5 text-caption text-text-2">
          {poster &&
            t('item.postedBy', {
              name: shortName(poster.fullName),
              date: date(a.createdAt, 'weekdayDate'),
            })}
          {editor && a.updatedAt && (
            <>
              {' '}
              {t('item.editedBy', {
                name: shortName(editor.fullName),
                when: relative(a.updatedAt, now),
              })}
            </>
          )}
        </p>
      )}

      {layout === 'sheet' && (canEdit || canDelete) && (
        <div className="flex gap-2">
          {canEdit && (
            <button
              type="button"
              onClick={onEdit}
              className="h-11 flex-1 cursor-pointer rounded-field border border-card-border bg-surface text-body font-semibold active:bg-surface-2"
            >
              {t('item.edit')}
            </button>
          )}
          {canDelete && <DeleteButton item={item} onDeleted={onClose} />}
        </div>
      )}
    </div>
  );
}

/** One meta row: a 32px tinted icon tile, a caption over a value, and an optional right side. */
function MetaRow({
  icon,
  tile,
  label,
  children,
  aside,
}: {
  icon: ReactNode;
  tile: string;
  label: string;
  children: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <div className="flex min-h-15 items-center gap-3 px-4 py-2 not-first:border-t not-first:border-line">
      <span
        aria-hidden
        className={cx('flex size-8 shrink-0 items-center justify-center rounded-chip', tile)}
      >
        {icon}
      </span>
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="text-caption text-text-2">{label}</span>
        {children}
      </div>
      {aside}
    </div>
  );
}

function ClassDueRow({ item, now }: { item: ClassItem; now: Date }) {
  const t = useTranslations('item');
  const tDue = useTranslations('due');
  const dueText = useDueText();
  const { relative } = useFormat();
  const a = item.assignment;
  // The class's own date (not the user's override), with the same row signals as the hub.
  const asClass = { ...item, effectiveDue: a.dueDate, allDay: a.allDay };
  const state = isOverdue(asClass, now) ? 'overdue' : isDueSoon(asClass, now) ? 'soon' : 'plain';
  const text = a.dueDate ? dueText(a.dueDate, a.allDay, now, true) : t('noDue');
  const future = a.dueDate && !a.allDay && new Date(a.dueDate) > now;
  return (
    <MetaRow
      icon={<ClockIcon size={17} strokeWidth={1.7} />}
      tile="bg-accent-soft text-accent"
      label={t('classDue')}
      aside={
        future ? (
          <span className="shrink-0 text-caption text-text-2">{relative(a.dueDate!, now)}</span>
        ) : undefined
      }
    >
      <span
        className={cx(
          'flex items-center gap-1.75 text-body font-semibold',
          state === 'overdue' ? 'text-danger' : state === 'soon' ? 'text-accent' : 'text-ink',
        )}
      >
        {state === 'soon' && (
          <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-neon" />
        )}
        {state === 'overdue' ? tDue('overdueSr', { due: text }) : text}
      </span>
    </MetaRow>
  );
}

function EventRows({ item }: { item: ClassItem }) {
  const t = useTranslations();
  const { date, range } = useFormat();
  const a = item.assignment;
  const when = a.dueDate
    ? a.allDay || !a.endDate
      ? `${date(a.dueDate, 'weekdayDate')}, ${t('due.allDay')}`
      : `${date(a.dueDate, 'weekdayDate')}, ${range(a.dueDate, a.endDate)}`
    : t('item.noDue');
  return (
    <>
      <MetaRow
        icon={<ClockIcon size={17} strokeWidth={1.7} />}
        tile="bg-accent-soft text-accent"
        label={t('item.when')}
      >
        <span className="text-body font-semibold">{when}</span>
      </MetaRow>
      {a.location && (
        <MetaRow
          icon={<PersonIcon size={17} strokeWidth={1.7} />}
          tile="bg-surface-2 text-text-2"
          label={t('item.where')}
        >
          <span className="text-body font-semibold">{a.location}</span>
        </MetaRow>
      )}
    </>
  );
}

/** The user's own due date. Private; the class record never changes. */
function YourDueRow({ item, now }: { item: ClassItem; now: Date }) {
  const t = useTranslations();
  const { date } = useFormat();
  const dueText = useDueText();
  const ids = useId();
  const setOverride = useAppStore((s) => s.setOverride);
  const toast = useToasts((s) => s.push);
  const a = item.assignment;
  const userId = useAppStore((s) => s.session.userId);
  const override = useAppStore((s) =>
    Object.values(s.overrides).find((o) => o.assignmentId === a.id && o.userId === userId),
  );
  const [editing, setEditing] = useState(false);
  const start = override?.overrideDueDate ?? a.dueDate;
  const [day, setDay] = useState(start ? toInputDate(start) : dayKey(now));
  const [time, setTime] = useState(
    start && !(override?.allDay ?? a.allDay) ? toInputTime(start) : '',
  );

  const save = () => {
    if (!day) return;
    const undo = setOverride(a.id, fromInputs(day, time));
    if (undo) toast({ message: t('toast.overrideSet'), undo });
    setEditing(false);
  };
  const remove = () => {
    const undo = setOverride(a.id, null);
    if (undo) toast({ message: t('toast.overrideRemoved'), undo });
  };
  // The class date moved after the user picked theirs. Compared by day: the server keeps only the
  // date it saw, so a 15:30 due time must not read as a move.
  const classMoved = override && !sameDay(override.seenClassDueDate, a.dueDate);
  const smallButton =
    'hit-44 h-9 shrink-0 cursor-pointer rounded-chip px-3.5 text-small font-semibold active:opacity-80';

  return (
    <div className="border-t border-line">
      <MetaRow
        icon={<PersonIcon size={17} strokeWidth={1.7} />}
        tile="bg-surface-2 text-text-2"
        label={t('item.yourDue')}
        aside={
          editing || override ? undefined : (
            <button
              type="button"
              onClick={() => setEditing(true)}
              className={cx(smallButton, 'border border-card-border bg-surface-2 text-ink')}
            >
              {t('item.set')}
            </button>
          )
        }
      >
        {override ? (
          <>
            <span className="text-body font-semibold">
              {dueText(override.overrideDueDate, override.allDay, now, true)}
            </span>
            {a.dueDate && (
              <span className="text-caption text-text-2">
                {t('item.onlyYou', { date: dueText(a.dueDate, a.allDay, now, true) })}
              </span>
            )}
            {classMoved && a.dueDate && (
              <span role="status" className="text-caption font-medium text-warn">
                {t('item.classChanged', { date: date(a.dueDate, 'weekdayDate') })}
              </span>
            )}
            {!editing && (
              <span className="-ml-3.5 flex">
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  className={cx(smallButton, 'text-accent')}
                >
                  {t('item.change')}
                </button>
                <button type="button" onClick={remove} className={cx(smallButton, 'text-accent')}>
                  {t('item.remove')}
                </button>
              </span>
            )}
          </>
        ) : (
          <span className="text-body text-text-2">{t('item.notSet')}</span>
        )}
      </MetaRow>
      {editing && (
        <div className="flex flex-col gap-2 px-4 pb-3">
          <div className="flex flex-wrap gap-2">
            <label htmlFor={`${ids}-d`} className="sr-only">
              {t('item.yourDate')}
            </label>
            <DateInput
              id={`${ids}-d`}
              value={day}
              onChange={(e) => setDay(e.target.value)}
              className="min-w-36 flex-1"
            />
            <label htmlFor={`${ids}-t`} className="sr-only">
              {t('item.yourTime')}
            </label>
            <Input
              id={`${ids}-t`}
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              className="max-w-36"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setEditing(false)}>
              {t('common.cancel')}
            </Button>
            <Button onClick={save} disabled={!day}>
              {t('item.save')}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function WorkloadRow({ value }: { value: Workload }) {
  const t = useTranslations();
  return (
    <MetaRow
      icon={<WorkloadIcon size={17} strokeWidth={1.7} />}
      tile="bg-big-bg text-big-fg"
      label={t('workload.label')}
      aside={
        <span
          role="meter"
          aria-valuemin={1}
          aria-valuemax={5}
          aria-valuenow={value}
          aria-label={t('workload.meter', { value })}
          className="flex shrink-0 gap-1"
        >
          {[1, 2, 3, 4, 5].map((n) => (
            <span
              key={n}
              className={cx(
                'h-2 w-3.5 rounded-full',
                n <= value ? 'bg-accent-fill' : 'bg-surface-2',
              )}
            />
          ))}
        </span>
      }
    >
      <span className="text-body font-semibold">
        {t('item.workloadValue', { label: t(`workload.${value}`), level: value })}
      </span>
    </MetaRow>
  );
}

/**
 * "12 of 28 done · 43%": counts from the feed item only, never identities. Teachers get a link to
 * the roster (gated there). Live updates roll the numbers and move the bar.
 */
function ProgressCard({ item }: { item: ClassItem }) {
  const t = useTranslations('item');
  const seeWho = useCan('completions.viewRoster', item.assignment.classId);
  const { completionCount: count, eligibleCount: total } = item;
  const percent = total ? Math.round((count / total) * 100) : 0;
  return (
    <div className="rounded-card border border-card-border bg-surface px-4 pt-3.5 pb-4 shadow-card">
      <div className="flex items-baseline justify-between text-caption text-text-2">
        <span>{t('progress')}</span>
        {seeWho && (
          <Link
            href={`/dashboard?roster=${item.assignment.id}`}
            className="-my-3 flex h-11 items-center text-small font-semibold text-accent"
          >
            {t('seeWho')}
          </Link>
        )}
      </div>
      <div aria-hidden className="mt-1 flex items-baseline gap-2">
        <RollingNumber value={count} className="text-numeral font-light" />
        <span className="text-body text-text-2">{t('progressOf', { total })}</span>
        <span className="flex-1" />
        <span className="flex text-h3 font-medium tabular-nums">
          <RollingNumber value={percent} />%
        </span>
      </div>
      <ProgressBar
        value={total ? count / total : 0}
        label={t('progressLabel', { count, total, percent })}
        className="mt-2.5"
      />
    </div>
  );
}

function DeleteButton({
  item,
  onDeleted,
  icon = false,
}: {
  item: ClassItem;
  onDeleted: () => void;
  icon?: boolean;
}) {
  const t = useTranslations();
  const [confirming, setConfirming] = useState(false);
  const remove = useAppStore((s) => s.deleteAssignment);
  const toast = useToasts((s) => s.push);
  const a = item.assignment;
  const confirm = () => {
    setConfirming(false);
    const undo = remove(a.id);
    if (undo) toast({ message: t('toast.itemDeleted'), undo });
    onDeleted();
  };
  return (
    <>
      <button
        type="button"
        onClick={() => setConfirming(true)}
        aria-label={icon ? t('item.delete') : undefined}
        className={cx(
          'flex h-11 cursor-pointer items-center justify-center rounded-field border border-danger/35 text-body font-semibold text-danger active:bg-danger-soft',
          icon ? 'w-11 shrink-0' : 'flex-1',
        )}
      >
        {icon ? <DeleteIcon size={18} /> : t('item.delete')}
      </button>
      <ConfirmDialog
        open={confirming}
        title={t('item.deleteTitle', { title: a.title })}
        body={t('item.deleteBody')}
        confirmLabel={t('item.delete')}
        onConfirm={confirm}
        onCancel={() => setConfirming(false)}
      />
    </>
  );
}

function ItemFooter({
  item,
  onToggle,
  onEdit,
  onClose,
  layout,
}: ItemDetailProps & { layout: Layout }) {
  const t = useTranslations();
  const { canComplete, canEdit, canDelete } = useItemActions(item);
  const docked = layout === 'docked';
  const done = isCompletedItem(item);
  if (!canComplete && !(docked && (canEdit || canDelete))) return null;

  return (
    <div className="flex gap-2">
      {canComplete &&
        (done ? (
          <button
            type="button"
            aria-pressed
            onClick={(e) => onToggle(item, e.currentTarget)}
            className="flex h-13 flex-1 cursor-pointer items-center justify-center gap-2.5 rounded-row border border-card-border bg-surface-2 text-body font-semibold active:scale-[.98]"
          >
            <span className="flex size-5 items-center justify-center rounded-check bg-accent-fill text-accent-fg">
              <CheckIcon size={12} strokeWidth={3.4} />
            </span>
            {t('item.checkedOff')}
            <span className="font-medium text-accent">{t('common.undo')}</span>
          </button>
        ) : (
          <Button
            size="lg"
            className="flex-1 gap-2.5"
            onClick={(e) => onToggle(item, e.currentTarget)}
          >
            <span aria-hidden className="size-5 rounded-check border-2 border-accent-fg/90" />
            {t('item.checkOff')}
          </Button>
        ))}
      {docked && canEdit && (
        <button
          type="button"
          onClick={onEdit}
          aria-label={t('item.edit')}
          className={cx(
            'flex h-13 cursor-pointer items-center justify-center gap-2 rounded-row border border-card-border bg-surface text-body font-semibold active:bg-surface-2',
            canComplete ? 'w-13 shrink-0' : 'flex-1',
          )}
        >
          <EditIcon size={18} />
          {!canComplete && t('item.edit')}
        </button>
      )}
      {docked && canDelete && <DeleteButton item={item} onDeleted={onClose} icon={canComplete} />}
    </div>
  );
}

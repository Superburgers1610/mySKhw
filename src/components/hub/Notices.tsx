'use client';

import { AnimatePresence } from 'motion/react';
import * as motion from 'motion/react-m';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { CloseIcon, EditIcon, MegaphoneIcon } from '@/components/icons';
import { ItemForm } from '@/components/item/ItemForm';
import { can } from '@/domain/permissions';
import { activeNotices } from '@/domain/notices';
import type { Assignment } from '@/domain/types';
import { useFormat } from '@/hooks/useFormat';
import { AsideCard } from './AsideCard';
import { AnimatedItem } from '@/components/motion/vendor/AnimatedList';
import { Sheet } from '@/components/ui/Sheet';
import { cx } from '@/components/ui/cx';
import { ease, spring } from '@/lib/motion';
import { useAppStore } from '@/store';
import { roleInClass } from '@/store/selectors';

/** A dismissed notice slides 16px right and fades (140 ms); the space closes with layout. */
const LEAVE = { opacity: 0, x: 16, transition: { duration: 0.14, ease: ease.in } };

/** The user's current notices, which of them they dismissed, and a subject-name lookup. */
function useNotices(now: Date) {
  const userId = useAppStore((s) => s.session.userId);
  const assignments = useAppStore((s) => s.assignments);
  const memberships = useAppStore((s) => s.memberships);
  const subjects = useAppStore((s) => s.subjects);
  const dismissed = useAppStore((s) => (userId ? s.dismissedNotices[userId] : undefined));
  const dismissNotice = useAppStore((s) => s.dismissNotice);
  // Classes where this user may edit items (teachers and managers): their notices get an edit button.
  const editable = useAppStore(
    useShallow((s) =>
      Object.values(s.memberships)
        .filter((m) => m.userId === userId && can(roleInClass(s, m.classId), 'item.edit'))
        .map((m) => m.classId),
    ),
  );
  const [editing, setEditing] = useState<Assignment | null>(null);

  const notices = useMemo(() => {
    const classIds = new Set(
      Object.values(memberships)
        .filter((m) => m.userId === userId)
        .map((m) => m.classId),
    );
    return activeNotices(Object.values(assignments), classIds, now);
  }, [assignments, memberships, userId, now]);
  const isDismissed = (n: Assignment) => dismissed?.includes(n.id) ?? false;
  const visible = notices.filter((n) => !isDismissed(n));
  const subjectName = (n: Assignment) => (n.subjectId ? subjects[n.subjectId]?.name : undefined);
  const canEdit = (n: Assignment) => editable.includes(n.classId);
  const form = (
    <ItemForm
      open={!!editing}
      target={editing ? { kind: 'class', assignment: editing } : { kind: 'new' }}
      onClose={() => setEditing(null)}
    />
  );
  return { notices, visible, isDismissed, subjectName, dismissNotice, canEdit, setEditing, form };
}

/**
 * Pinned notices: one 44 px row with the newest undismissed announcement ("N more"); tapping it
 * opens a sheet listing all current notices, dismissed ones included.
 */
export function Notices({ now, className }: { now: Date; className?: string }) {
  const t = useTranslations('notices');
  const { date } = useFormat();
  const [open, setOpen] = useState(false);
  const { notices, visible, isDismissed, subjectName, dismissNotice, canEdit, setEditing, form } =
    useNotices(now);

  const newest = visible[0];
  return (
    <>
      <AnimatePresence initial={false} mode="popLayout">
        {newest && (
          // A new notice arrives as an animated list item; dismissing slides it out.
          <AnimatedItem
            as="div"
            key={newest.id}
            layout="position"
            exit={LEAVE}
            className={cx(
              // A press on the body tints the whole rounded row, not a square-ended part of it.
              'flex h-11 items-center rounded-row border border-card-border bg-surface shadow-card-sm has-[>button:first-child:active]:bg-surface-2',
              className,
            )}
          >
            <button
              type="button"
              aria-haspopup="dialog"
              aria-label={t('openLabel', { count: visible.length, title: newest.title })}
              onClick={() => setOpen(true)}
              className="flex h-11 min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-row pl-3.5 text-small focus-visible:-outline-offset-2"
            >
              <MegaphoneIcon size={18} className="shrink-0 text-text-2" />
              {/* Title in semibold, then its context in text-2: "No lab tomorrow, Chemistry". */}
              <span className="min-w-0 truncate text-text-2">
                {subjectName(newest) ? (
                  t.rich('withContext', {
                    title: newest.title,
                    context: subjectName(newest)!,
                    b: (chunks) => <b className="font-semibold text-ink">{chunks}</b>,
                  })
                ) : (
                  <b className="font-semibold text-ink">{newest.title}</b>
                )}
              </span>
              {visible.length > 1 && (
                <span className="shrink-0 text-caption font-medium whitespace-nowrap text-text-2">
                  {t('more', { count: visible.length - 1 })}
                </span>
              )}
            </button>
            <DismissButton onClick={() => dismissNotice(newest.id)} />
          </AnimatedItem>
        )}
      </AnimatePresence>

      <Sheet open={open} onClose={() => setOpen(false)} title={t('title')}>
        {notices.length === 0 ? (
          <p className="text-body text-text-2">{t('empty')}</p>
        ) : (
          <ul className="divide-y divide-line">
            {notices.map((n) => (
              <li key={n.id} className="flex items-start gap-2 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-body font-medium">{n.title}</p>
                  <p className="text-small text-text-2">
                    {[
                      subjectName(n),
                      n.dueDate && date(n.dueDate, 'weekdayDate'),
                      isDismissed(n) && t('dismissed'),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  {n.description && (
                    <p className="mt-1 text-small whitespace-pre-line">{n.description}</p>
                  )}
                </div>
                {canEdit(n) && (
                  <EditButton
                    title={n.title}
                    onClick={() => {
                      setOpen(false);
                      setEditing(n);
                    }}
                  />
                )}
                {/* Each notice has its own dismiss; dismissed ones stay listed here. */}
                {!isDismissed(n) && <DismissButton onClick={() => dismissNotice(n.id)} />}
              </li>
            ))}
          </ul>
        )}
      </Sheet>
      {form}
    </>
  );
}

/** Desktop right column: every current notice, undismissed, in a card. */
export function NoticesCard({ now }: { now: Date }) {
  const t = useTranslations('notices');
  const { date } = useFormat();
  const { visible, subjectName, dismissNotice, canEdit, setEditing, form } = useNotices(now);
  return (
    <AsideCard title={t('title')}>
      {form}
      {visible.length === 0 ? (
        <p className="border-t border-line px-4 py-3 text-small text-text-2">{t('empty')}</p>
      ) : (
        <ul className="relative">
          <AnimatePresence initial={false} mode="popLayout">
            {visible.map((n) => (
              <motion.li
                key={n.id}
                layout="position"
                exit={LEAVE}
                transition={spring.soft}
                className="flex gap-3 border-t border-line bg-surface py-1.5 pr-2 pl-4"
              >
                <MegaphoneIcon size={18} className="mt-2.5 shrink-0 text-text-2" />
                <span className="flex min-w-0 flex-1 flex-col py-1">
                  <span className="text-body font-medium">{n.title}</span>
                  <span className="text-small text-text-2">
                    {[subjectName(n), n.dueDate && date(n.dueDate, 'weekdayDate')]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </span>
                {canEdit(n) && <EditButton title={n.title} onClick={() => setEditing(n)} />}
                <DismissButton onClick={() => dismissNotice(n.id)} />
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
    </AsideCard>
  );
}

/** The 44px edit pencil: for the class's teachers and managers (item.edit). */
function EditButton({ title, onClick }: { title: string; onClick: () => void }) {
  const t = useTranslations('notices');
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={t('edit', { title })}
      className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-text-2 focus-visible:-outline-offset-2 active:bg-surface-2"
    >
      <EditIcon size={18} />
    </button>
  );
}

/** The 44px dismiss ×: hides a notice for this user only. */
function DismissButton({ onClick }: { onClick: () => void }) {
  const t = useTranslations('notices');
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={t('dismiss')}
      className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-text-2 focus-visible:-outline-offset-2 active:bg-surface-2"
    >
      <CloseIcon size={18} />
    </button>
  );
}

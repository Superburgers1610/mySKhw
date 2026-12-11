'use client';

import { useTranslations } from 'next-intl';
import {
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { useShallow } from 'zustand/react/shallow';
import type { ID, Subject, SubjectColor } from '@/domain/types';
import { useCan } from '@/hooks/useRole';
import { CheckIcon, DragIcon, PlusIcon } from '@/components/icons';
import { Button } from '@/components/ui/Button';
import { cx } from '@/components/ui/cx';
import { TextField } from '@/components/ui/Input';
import { Menu } from '@/components/ui/Menu';
import { Sheet } from '@/components/ui/Sheet';
import { newId } from '@/lib/id';
import { useAppStore } from '@/store';
import { SUBJECT_PALETTE } from '@/domain/subjects';
import { useToasts } from '@/store/toasts';

const COLORS: SubjectColor[] = [...SUBJECT_PALETTE, 'neutral'];
const SHOWN = 5;
const color = (c: SubjectColor): CSSProperties =>
  ({ '--subject': `var(--subject-${c})` }) as CSSProperties;

/** Saves the whole list; removed subjects' items move to `moveTo`. `message` is the toast's. */
export type SaveSubjects = (next: Subject[], message: string, moveTo?: ID) => void;

/**
 * Subjects: everyone sees the list; managers and teachers add, rename, recolor, reorder (drag the
 * handle, or arrow keys on it) and remove.
 */
export function Subjects({ classId }: { classId: ID }) {
  const toast = useToasts((s) => s.push);
  const canManage = useCan('subjects.manage', classId);
  const saveSubjects = useAppStore((s) => s.saveSubjects);
  const stored = useAppStore(
    useShallow((s) =>
      Object.values(s.subjects)
        .filter((x) => x.classId === classId)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    ),
  );
  const counts = useAppStore(
    useShallow((s) =>
      stored.map((x) => Object.values(s.assignments).filter((a) => a.subjectId === x.id).length),
    ),
  );
  return (
    <SubjectList
      classId={classId}
      subjects={stored}
      counts={counts}
      canManage={canManage}
      onSave={(next, message, moveTo) => {
        const undo = saveSubjects(classId, next, moveTo);
        if (undo) toast({ message, undo });
      }}
    />
  );
}

/**
 * The list and its editor, for the Class page (the store, above) and the admin panel (the admin
 * service). `counts[i]` is how many items use `subjects[i]`.
 */
export function SubjectList({
  classId,
  subjects: stored,
  counts: openCounts,
  canManage,
  onSave,
}: {
  classId: ID;
  subjects: Subject[];
  counts: number[];
  canManage: boolean;
  onSave: SaveSubjects;
}) {
  const t = useTranslations('classPage');
  const [showAll, setShowAll] = useState(false);
  const [editing, setEditing] = useState<Subject | 'new' | null>(null);
  const [dragOrder, setDragOrder] = useState<Subject[] | null>(null);
  const [dragId, setDragId] = useState<ID | null>(null);
  const list = dragOrder ?? stored;
  const shown = showAll || dragOrder || stored.length <= SHOWN + 1 ? list : list.slice(0, SHOWN);

  const commit = (next: Subject[], message: string) => onSave(next, message);
  const move = (from: number, to: number) => {
    if (to < 0 || to >= stored.length || from === to) return;
    const next = [...stored];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item!);
    commit(next, t('subjectsSaved'));
  };

  // Drag to reorder: the handle captures the pointer; rows swap as it passes their middle.
  const drag = useRef<{ from: number; startY: number; rowH: number; order: Subject[] } | null>(
    null,
  );
  const onDown = (e: PointerEvent<HTMLButtonElement>, index: number) => {
    const row = e.currentTarget.closest('li');
    drag.current = {
      from: index,
      startY: e.clientY,
      rowH: row?.offsetHeight ?? 56,
      order: [...stored],
    };
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragOrder([...stored]);
    setDragId(stored[index]?.id ?? null);
  };
  const onMove = (e: PointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d) return;
    const to = Math.max(
      0,
      Math.min(stored.length - 1, d.from + Math.round((e.clientY - d.startY) / d.rowH)),
    );
    const next = [...d.order];
    const [item] = next.splice(d.from, 1);
    next.splice(to, 0, item!);
    setDragOrder(next);
  };
  const onUp = () => {
    const next = dragOrder;
    drag.current = null;
    setDragOrder(null);
    setDragId(null);
    if (next && next.some((x, i) => x.id !== stored[i]?.id)) commit(next, t('subjectsSaved'));
  };
  const onKey = (e: KeyboardEvent, index: number) => {
    const step = { ArrowUp: -1, ArrowDown: 1 }[e.key];
    if (!step) return;
    e.preventDefault();
    move(index, index + step);
  };

  return (
    <section aria-labelledby="subjects-h">
      <div className="mb-1.5 flex min-h-11 items-center justify-between">
        <h2
          id="subjects-h"
          className="mx-0.5 flex items-center gap-2 text-body font-semibold lg:text-lead"
        >
          {t('subjects')}
          <span className="rounded-full bg-surface-2 px-1.75 text-caption leading-5 font-semibold text-text-2">
            {stored.length}
          </span>
        </h2>
        {canManage && (
          <Button
            variant="card"
            onClick={() => setEditing('new')}
            className="hit-44 h-9 rounded-chip px-3 text-small"
          >
            <PlusIcon size={14} strokeWidth={2} />
            {t('add')}
          </Button>
        )}
      </div>
      {/* No empty card (a new class from the admin panel has no subjects yet). Not clipped: a
          row's "…" menu opens below it, past the card for the last row (clipping hid the menu,
          and focusing it scrolled the card, hiding the row's name). */}
      <div
        className={cx(
          'rounded-card border border-card-border bg-surface shadow-card',
          stored.length === 0 && 'hidden',
        )}
      >
        <ul>
          {shown.map((subject) => {
            const index = list.indexOf(subject);
            const count = openCounts[stored.indexOf(subject)] ?? 0;
            return (
              <li
                key={subject.id}
                style={color(subject.color)}
                className={cx(
                  'flex min-h-13 items-center gap-2.5 border-line py-1 pr-2 pl-3.5 not-first:border-t',
                  dragId === subject.id && 'relative z-1 rounded-row bg-surface shadow-float',
                )}
              >
                {canManage && (
                  <button
                    type="button"
                    aria-label={t('reorder', { name: subject.name })}
                    onPointerDown={(e) => onDown(e, index)}
                    onPointerMove={onMove}
                    onPointerUp={onUp}
                    onPointerCancel={onUp}
                    onKeyDown={(e) => onKey(e, index)}
                    className="-ml-2 flex h-11 w-7 shrink-0 cursor-grab touch-none items-center justify-center text-text-2 active:cursor-grabbing"
                  >
                    <DragIcon size={16} />
                  </button>
                )}
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-body font-medium text-(--subject)">
                    {subject.name}
                  </span>
                  {(subject.teacherName || subject.room) && (
                    <span className="truncate text-caption text-text-2">
                      {[subject.teacherName, subject.room].filter(Boolean).join(' · ')}
                    </span>
                  )}
                </span>
                <span className="hidden shrink-0 text-small text-text-2 lg:inline">
                  {count ? t('itemsCount', { count }) : t('noItems')}
                </span>
                {canManage && (
                  <Menu
                    label={t('subjectOptions', { name: subject.name })}
                    items={[
                      { label: t('edit'), onSelect: () => setEditing(subject) },
                      ...(index > 0
                        ? [{ label: t('moveUp'), onSelect: () => move(index, index - 1) }]
                        : []),
                      ...(index < stored.length - 1
                        ? [{ label: t('moveDown'), onSelect: () => move(index, index + 1) }]
                        : []),
                    ]}
                  />
                )}
              </li>
            );
          })}
        </ul>
        {stored.length > SHOWN + 1 && (
          <button
            type="button"
            onClick={() => setShowAll((v) => !v)}
            aria-expanded={showAll}
            className="h-12 w-full cursor-pointer border-t border-line text-small font-semibold text-accent"
          >
            {showAll ? t('showFewer') : t('showAll', { count: stored.length })}
          </button>
        )}
      </div>
      {editing && (
        <SubjectSheet
          classId={classId}
          subject={editing === 'new' ? null : editing}
          all={stored}
          itemCount={editing === 'new' ? 0 : (openCounts[stored.indexOf(editing)] ?? 0)}
          onSave={onSave}
          onClose={() => setEditing(null)}
        />
      )}
    </section>
  );
}

/** Add or edit a subject: name, subject teacher, room, color; removing one moves its items first. */
function SubjectSheet({
  classId,
  subject,
  all,
  itemCount,
  onSave,
  onClose,
}: {
  classId: ID;
  subject: Subject | null;
  all: Subject[];
  itemCount: number;
  onSave: SaveSubjects;
  onClose: () => void;
}) {
  const t = useTranslations('classPage');
  const used = useMemo(() => new Set(all.map((x) => x.color)), [all]);
  const [name, setName] = useState(subject?.name ?? '');
  const [teacher, setTeacher] = useState(subject?.teacherName ?? '');
  const [room, setRoom] = useState(subject?.room ?? '');
  const [pick, setPick] = useState<SubjectColor>(
    subject?.color ?? SUBJECT_PALETTE.find((c) => !used.has(c)) ?? 'neutral',
  );
  const [removing, setRemoving] = useState(false);
  const others = all.filter((x) => x.id !== subject?.id);
  const [moveTo, setMoveTo] = useState(others[0]?.id ?? '');
  const duplicate = all.some(
    (x) => x.id !== subject?.id && x.name.toLowerCase() === name.trim().toLowerCase(),
  );
  const invalid = !name.trim() || duplicate;

  const save = () => {
    if (invalid) return;
    const row: Subject = {
      id: subject?.id ?? newId(),
      classId,
      name: name.trim(),
      color: pick,
      sortOrder: subject?.sortOrder ?? all.length,
      ...(teacher.trim() ? { teacherName: teacher.trim() } : {}),
      ...(room.trim() ? { room: room.trim() } : {}),
    };
    const next = subject ? all.map((x) => (x.id === subject.id ? row : x)) : [...all, row];
    onSave(next, t('subjectsSaved'));
    onClose();
  };
  const remove = () => {
    if (!subject) return;
    // Always pass a target: the server also moves items this device never loaded (older than a
    // month, or deleted), and refuses a removal without one.
    onSave(others, t('subjectRemoved', { name: subject.name }), moveTo || undefined);
    onClose();
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={subject ? t('editSubject') : t('addSubject')}
      footer={
        removing ? (
          <div className="flex gap-2">
            <Button
              variant="secondary"
              size="lg"
              className="flex-1"
              onClick={() => setRemoving(false)}
            >
              {t('cancel')}
            </Button>
            <Button
              variant="danger"
              size="lg"
              className="flex-1"
              onClick={remove}
              disabled={others.length > 0 && !moveTo}
            >
              {t('remove')}
            </Button>
          </div>
        ) : (
          <Button size="lg" block onClick={save} disabled={invalid}>
            {subject ? t('save') : t('addSubject')}
          </Button>
        )
      }
    >
      {removing ? (
        <div className="flex flex-col gap-3">
          <p className="text-body text-text-2">
            {itemCount
              ? t('removeWithItems', { name: subject!.name, count: itemCount })
              : t('removeEmpty', { name: subject!.name })}
          </p>
          {others.length > 0 && (
            <label className="flex flex-col gap-1.5 text-small font-medium">
              {itemCount ? t('moveItemsTo') : t('moveOlderTo')}
              <select
                value={moveTo}
                onChange={(e) => setMoveTo(e.target.value)}
                className="h-12 w-full min-w-0 rounded-field border border-field-border bg-surface px-3 text-body font-normal"
              >
                {others.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <TextField
            label={t('subjectName')}
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={40}
            data-autofocus
            error={duplicate ? t('duplicate') : undefined}
          />
          <TextField
            label={t('subjectTeacher')}
            hint={t('optional')}
            value={teacher}
            onChange={(e) => setTeacher(e.target.value)}
            maxLength={40}
          />
          <TextField
            label={t('subjectRoom')}
            hint={t('optional')}
            value={room}
            onChange={(e) => setRoom(e.target.value)}
            placeholder={t('subjectRoomPlaceholder')}
            maxLength={40}
          />
          <fieldset>
            <legend className="mb-2 text-small font-medium">{t('color')}</legend>
            <div role="radiogroup" aria-label={t('color')} className="flex flex-wrap gap-1">
              {COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={pick === c}
                  aria-label={t(`colors.${c}`)}
                  onClick={() => setPick(c)}
                  style={color(c)}
                  className="flex size-11 cursor-pointer items-center justify-center"
                >
                  <span
                    className={cx(
                      'flex size-8 items-center justify-center rounded-full bg-(--subject) text-surface',
                      pick === c && 'ring-2 ring-accent ring-offset-2 ring-offset-ground',
                    )}
                  >
                    {pick === c && <CheckIcon size={16} strokeWidth={2.4} />}
                  </span>
                </button>
              ))}
            </div>
          </fieldset>
          {subject && (
            <Button
              variant="ghost"
              onClick={() => setRemoving(true)}
              className="self-start text-danger"
            >
              {t('removeSubject')}
            </Button>
          )}
        </div>
      )}
    </Sheet>
  );
}

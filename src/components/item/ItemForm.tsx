'use client';

import { useTranslations } from 'next-intl';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
  type Ref,
} from 'react';
import { useShallow } from 'zustand/react/shallow';
import { dayKey, dayKeyFrom, fromInputs, toInputDate, toInputTime } from '@/domain/dates';
import { isTask } from '@/domain/feed';
import type { Assignment, ItemType, PersonalTask, Workload } from '@/domain/types';
import { stripDays } from '@/domain/workload';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useScrub } from '@/hooks/useScrub';
import { useFormat } from '@/hooks/useFormat';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Segmented } from '@/components/ui/Segmented';
import { Sheet } from '@/components/ui/Sheet';
import { Switch } from '@/components/ui/Switch';
import { cx } from '@/components/ui/cx';
import { now as clockNow } from '@/lib/clock';
import { useCan } from '@/hooks/useRole';
import { PlusIcon } from '@/components/icons';
import { useAppStore } from '@/store';
import { selectPostableClasses, selectWeekend } from '@/store/selectors';
import { useToasts } from '@/store/toasts';
import { ConfirmDialog } from './ConfirmDialog';
import { DateInput } from './DateInput';

const MAX_TITLE = 120;
const WORKLOADS: Workload[] = [1, 2, 3, 4, 5];
const TYPES: ItemType[] = ['HOMEWORK', 'TEST', 'QUIZ', 'PROJECT', 'EVENT', 'ANNOUNCEMENT'];
/** Due time defaults to 23:59; tests and quizzes happen in class, so 8:00. */
const defaultTime = (type: ItemType) => (type === 'TEST' || type === 'QUIZ' ? '08:00' : '23:59');

export type ItemFormTarget =
  | { kind: 'new' }
  | { kind: 'class'; assignment: Assignment }
  | { kind: 'personal'; task: PersonalTask };

interface ItemFormProps {
  open: boolean;
  onClose: () => void;
  target: ItemFormTarget;
}

/**
 * Create or edit an item. People who can post in a class get a "Class item | Personal task" switch;
 * students only ever see the personal form.
 */
export function ItemForm({ open, onClose, target }: ItemFormProps) {
  // Remount per target so the fields start from its values.
  const key =
    target.kind === 'class'
      ? target.assignment.id
      : target.kind === 'personal'
        ? target.task.id
        : 'new';
  return open ? <FormSheet key={key} target={target} onClose={onClose} /> : null;
}

type Kind = 'class' | 'personal';

function FormSheet({ target, onClose }: { target: ItemFormTarget; onClose: () => void }) {
  const t = useTranslations();
  const ids = useId();
  const now = useMemo(() => clockNow(), []);
  const { date: fmt } = useFormat();
  const postable = useAppStore(useShallow(selectPostableClasses));
  const activeClassId = useAppStore((s) => s.ui.activeClassId);
  const allSubjects = useAppStore((s) => s.subjects);
  const weekend = useAppStore(useShallow(selectWeekend));
  const saveAssignment = useAppStore((s) => s.saveAssignment);
  const savePersonal = useAppStore((s) => s.savePersonalTask);
  const deletePersonal = useAppStore((s) => s.deletePersonalTask);
  const deleteAssignment = useAppStore((s) => s.deleteAssignment);
  const toast = useToasts((s) => s.push);

  const a = target.kind === 'class' ? target.assignment : undefined;
  const task = target.kind === 'personal' ? target.task : undefined;
  const canPost = postable.length > 0;
  // Announcements have no drawer, so they're deleted here; other class items are deleted there.
  const canDelete = useCan('item.delete', a?.classId) && a?.type === 'ANNOUNCEMENT';
  const due = a?.dueDate ?? task?.dueDate ?? null;
  const dueAllDay = a?.allDay ?? task?.allDay ?? false;

  const initial = {
    kind: (target.kind === 'personal' || (target.kind === 'new' && !canPost)
      ? 'personal'
      : 'class') as Kind,
    classId:
      a?.classId ?? postable.find((c) => c.id === activeClassId)?.id ?? postable[0]?.id ?? null,
    title: a?.title ?? task?.title ?? '',
    type: a?.type ?? ('HOMEWORK' as ItemType),
    subjectId: a ? a.subjectId : null,
    noDue: target.kind !== 'new' && !due,
    date: due ? toInputDate(due) : dayKey(now),
    time: due
      ? dueAllDay
        ? ''
        : toInputTime(due)
      : target.kind === 'new'
        ? defaultTime('HOMEWORK')
        : '',
    endTime: a?.endDate ? toInputTime(a.endDate) : '',
    allDay: a ? a.allDay : false,
    workload: (a?.workload ?? task?.workload ?? 1) as Workload,
    location: a?.location ?? '',
    pinned: a?.pinned ?? false,
    details: a?.description ?? task?.notes ?? '',
  };
  const [f, setF] = useState(initial);
  const set = <K extends keyof typeof initial>(k: K, v: (typeof initial)[K]) =>
    setF((x) => ({ ...x, [k]: v }));
  const [touched, setTouched] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const dateRef = useRef<HTMLInputElement>(null);

  const isClass = f.kind === 'class';
  const event = isClass && f.type === 'EVENT';
  // Announcements get a "Show on" date (or none) and no time.
  const announcement = isClass && f.type === 'ANNOUNCEMENT';
  const pickType = (type: ItemType) =>
    setF((x) => ({
      ...x,
      type,
      // Follow the type's default time unless the user changed it.
      time: x.time === defaultTime(x.type) ? defaultTime(type) : x.time,
      // A new announcement starts undated: most are "until further notice".
      noDue: type === 'ANNOUNCEMENT' && !a ? true : type === 'EVENT' ? false : x.noDue,
    }));
  const hasWorkload = !isClass || isTask({ type: f.type });
  const subjects = Object.values(allSubjects)
    .filter((x) => x.classId === f.classId)
    .sort((x, y) => x.sortOrder - y.sortOrder);
  const subjectOptional = isClass && !isTask({ type: f.type });

  const errors = {
    title: !f.title.trim()
      ? t('task.titleRequired')
      : f.title.length > MAX_TITLE
        ? t('task.titleTooLong')
        : null,
    subject: isClass && !subjectOptional && !f.subjectId ? t('form.subjectRequired') : null,
    date: (event || !f.noDue) && !f.date ? t('form.dateRequired') : null,
    end:
      event && !f.allDay && f.time && f.endTime && f.endTime <= f.time
        ? t('form.endBeforeStart')
        : null,
  };
  const invalid = Object.values(errors).some(Boolean);
  const dirty = JSON.stringify(f) !== JSON.stringify(initial);

  const requestClose = () => (dirty ? setDiscarding(true) : onClose());

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (invalid) return;
    const when =
      f.noDue && !event
        ? null
        : fromInputs(f.date, (event && f.allDay) || announcement ? '' : f.time);
    if (isClass && f.classId) {
      const undo = saveAssignment({
        id: a?.id,
        classId: f.classId,
        title: f.title.trim(),
        type: f.type,
        subjectId: f.subjectId,
        description: f.details,
        dueDate: when?.due ?? null,
        allDay: when?.allDay ?? true,
        workload: hasWorkload ? f.workload : null,
        ...(event
          ? {
              location: f.location,
              endDate: !f.allDay && f.endTime ? fromInputs(f.date, f.endTime).due : undefined,
            }
          : { endDate: undefined, location: undefined }),
        pinned: announcement && f.noDue ? f.pinned : undefined,
      });
      const subject = f.subjectId ? allSubjects[f.subjectId]?.name : undefined;
      if (undo?.type === 'ASSIGNMENT_DELETED') announcePosted(undo.assignmentId);
      if (undo)
        toast({
          message: a
            ? t('toast.taskSaved')
            : subject
              ? t('toast.posted', { subject })
              : t('toast.postedClass'),
          undo,
        });
    } else {
      const undo = savePersonal({
        id: task?.id,
        title: f.title.trim(),
        dueDate: when?.due ?? null,
        allDay: when?.allDay ?? true,
        workload: f.workload,
        notes: f.details,
      });
      if (undo?.type === 'PERSONAL_TASK_DELETED') announcePosted(undo.taskId);
      if (undo) toast({ message: task ? t('toast.taskSaved') : t('toast.taskAdded'), undo });
    }
    onClose();
  };

  const onDelete = () => {
    const undo = task ? deletePersonal(task.id) : a ? deleteAssignment(a.id) : null;
    if (undo) toast({ message: task ? t('toast.taskDeleted') : t('toast.noticeDeleted'), undo });
    onClose();
  };

  const title = isClass
    ? a
      ? t('form.editClass')
      : t('form.newClass')
    : task
      ? t('task.edit')
      : t('task.new');
  const submitLabel =
    a || task
      ? t('task.save')
      : announcement
        ? t('form.postAnnouncement')
        : isClass
          ? t('form.post')
          : t('task.add');

  // Due shortcuts: Today, Tomorrow, then the next two school days.
  const tomorrow = dayKeyFrom(now, 1);
  const quickDays = [
    { day: dayKey(now), label: t('due.today') },
    { day: tomorrow, label: t('due.tomorrow') },
    ...(announcement
      ? []
      : stripDays(now, weekend)
          .days.filter((d) => d > tomorrow)
          .slice(0, 2)
          .map((d) => ({ day: d, label: fmt(`${d}T12:00:00`, 'stripDay') }))),
  ];
  const noDueChip = !event && (
    <Chip radio pressed={f.noDue} onClick={() => set('noDue', true)}>
      {announcement ? t('form.noDate') : t('task.noDue')}
    </Chip>
  );
  const quickPicked = !f.noDue && quickDays.some((q) => q.day === f.date);
  const show = (k: keyof typeof errors) => (touched ? errors[k] : null);

  return (
    <Sheet
      open
      onClose={requestClose}
      title={title}
      size="lg"
      footer={
        <div className="flex gap-2">
          {task && (
            <Button variant="danger" size="lg" onClick={onDelete}>
              {t('task.delete')}
            </Button>
          )}
          {canDelete && (
            <Button variant="danger" size="lg" onClick={() => setDeleting(true)}>
              {t('item.delete')}
            </Button>
          )}
          <Button
            variant="secondary"
            size="lg"
            onClick={requestClose}
            className="border border-card-border bg-surface max-md:hidden md:ml-auto"
          >
            {t('common.cancel')}
          </Button>
          <Button type="submit" form={`${ids}-form`} size="lg" className="flex-1 md:flex-none">
            {submitLabel}
          </Button>
        </div>
      }
    >
      <form id={`${ids}-form`} onSubmit={submit} noValidate className="flex flex-col gap-4 pt-1">
        {canPost && target.kind === 'new' && (
          <Segmented
            label={t('form.kind')}
            value={f.kind}
            onChange={(v) => set('kind', v)}
            options={[
              { value: 'class', label: t('form.classItem') },
              { value: 'personal', label: t('form.personal') },
            ]}
          />
        )}

        {isClass && !a && postable.length > 1 && (
          <ChipGroup label={t('form.class')}>
            {postable.map((c) => (
              <Chip
                key={c.id}
                radio
                pressed={f.classId === c.id}
                onClick={() => setF((x) => ({ ...x, classId: c.id, subjectId: null }))}
              >
                {c.name}
              </Chip>
            ))}
          </ChipGroup>
        )}

        <Field label={t('task.title')} htmlFor={`${ids}-title`} error={show('title')}>
          <Input
            id={`${ids}-title`}
            value={f.title}
            onChange={(e) => set('title', e.target.value)}
            placeholder={
              isClass ? t('form.titlePlaceholderClass') : t('form.titlePlaceholderPersonal')
            }
            data-autofocus={target.kind === 'new' || undefined}
            invalid={!!show('title')}
            aria-describedby={show('title') ? `${ids}-title-error` : undefined}
          />
        </Field>

        {isClass && (
          <ChipGroup label={t('form.type')}>
            {TYPES.map((type) => (
              <Chip key={type} radio pressed={f.type === type} onClick={() => pickType(type)}>
                {t(`types.${type}`)}
              </Chip>
            ))}
          </ChipGroup>
        )}

        {isClass && (
          <ChipGroup label={t('form.subject')} error={show('subject')}>
            {subjectOptional && (
              <Chip radio pressed={f.subjectId === null} onClick={() => set('subjectId', null)}>
                {t('item.classWide')}
              </Chip>
            )}
            {subjects.map((s) => (
              <Chip
                key={s.id}
                radio
                pressed={f.subjectId === s.id}
                onClick={() => set('subjectId', s.id)}
              >
                {s.name}
              </Chip>
            ))}
            {f.classId && <AddSubject classId={f.classId} onAdded={(id) => set('subjectId', id)} />}
          </ChipGroup>
        )}

        <div className="flex flex-col gap-2">
          <ChipGroup
            label={event ? t('form.date') : announcement ? t('form.showOn') : t('form.due')}
            error={show('date')}
          >
            {/* Announcements lead with "No date". */}
            {announcement && noDueChip}
            {quickDays.map((q) => (
              <Chip
                key={q.day}
                radio
                pressed={!f.noDue && f.date === q.day}
                onClick={() => setF((x) => ({ ...x, noDue: false, date: q.day }))}
              >
                {q.label}
              </Chip>
            ))}
            <Chip
              radio
              pressed={!f.noDue && !quickPicked}
              onClick={() => {
                set('noDue', false);
                // Opens the native picker where supported; otherwise focuses the field.
                requestAnimationFrame(() => {
                  dateRef.current?.focus();
                  try {
                    dateRef.current?.showPicker();
                  } catch {
                    /* not supported: the focused field is enough */
                  }
                });
              }}
            >
              {t('form.pickDate')}
            </Chip>
            {!announcement && noDueChip}
          </ChipGroup>
          {(event || !f.noDue) && (
            <div className="flex gap-2">
              <LabelledInput
                label={t('form.date')}
                ref={dateRef}
                type="date"
                value={f.date}
                onChange={(v) => set('date', v)}
                className="min-w-0 flex-1"
              />
              {!(event && f.allDay) && !announcement && (
                <LabelledInput
                  label={event ? t('form.start') : t('form.time')}
                  type="time"
                  value={f.time}
                  onChange={(v) => set('time', v)}
                  className="min-w-0 flex-1"
                />
              )}
              {event && !f.allDay && (
                <LabelledInput
                  label={t('form.end')}
                  type="time"
                  value={f.endTime}
                  onChange={(v) => set('endTime', v)}
                  className="min-w-0 flex-1"
                />
              )}
            </div>
          )}
          {show('end') && <p className="text-small text-danger">{errors.end}</p>}
          {event && (
            <label className="flex items-center justify-between gap-3 text-body">
              {t('form.allDay')}
              <Switch checked={f.allDay} onChange={(v) => set('allDay', v)} />
            </label>
          )}
          {announcement && f.noDue && (
            <label className="flex items-center justify-between gap-3 text-body">
              <span className="flex flex-col">
                {t('form.pin')}
                <span className="text-small text-text-2">{t('form.pinHint')}</span>
              </span>
              <Switch checked={f.pinned} onChange={(v) => set('pinned', v)} />
            </label>
          )}
        </div>

        {event && (
          <Field label={t('form.location')} htmlFor={`${ids}-where`} optional>
            <Input
              id={`${ids}-where`}
              value={f.location}
              onChange={(e) => set('location', e.target.value)}
              maxLength={120}
              placeholder={t('form.locationPlaceholder')}
            />
          </Field>
        )}

        {hasWorkload && (
          <WorkloadPicker
            value={f.workload}
            onChange={(w) => set('workload', w)}
            hint={t(isClass ? 'form.workloadHint' : 'form.workloadHintPersonal')}
          />
        )}

        <Field
          label={isClass ? t('form.details') : t('task.notes')}
          htmlFor={`${ids}-details`}
          optional
        >
          <textarea
            id={`${ids}-details`}
            value={f.details}
            onChange={(e) => set('details', e.target.value)}
            // The database's limits: 5,000 for a class item, 2,000 for notes.
            maxLength={isClass ? 5000 : 2000}
            rows={3}
            placeholder={isClass ? t('form.detailsPlaceholder') : t('form.notesPlaceholder')}
            className="w-full rounded-field border border-field-border bg-surface px-3.5 py-3 text-body placeholder:text-text-2 focus:border-(--field-focus) focus:shadow-field-ring focus:outline-none"
          />
        </Field>
      </form>

      <ConfirmDialog
        open={discarding}
        title={t('form.discardTitle')}
        body={t('form.discardBody')}
        confirmLabel={t('form.discard')}
        onConfirm={onClose}
        onCancel={() => setDiscarding(false)}
      />
      <ConfirmDialog
        open={deleting}
        title={t('item.deleteTitle', { title: a?.title ?? '' })}
        body={t('notices.deleteBody')}
        confirmLabel={t('item.delete')}
        onConfirm={onDelete}
        onCancel={() => setDeleting(false)}
      />
    </Sheet>
  );
}

/**
 * "+ Add subject": for anyone who can manage the class's subjects. It opens an inline field; the
 * new subject gets the next free color slot and is selected.
 */
function AddSubject({ classId, onAdded }: { classId: string; onAdded: (id: string) => void }) {
  const t = useTranslations('form');
  const allowed = useCan('subjects.manage', classId);
  const addSubject = useAppStore((s) => s.addSubject);
  const [name, setName] = useState<string | null>(null);
  if (!allowed) return null;
  if (name === null)
    return (
      <button
        type="button"
        onClick={() => setName('')}
        className="flex h-11 cursor-pointer items-center"
      >
        <span className="flex h-9 items-center gap-1.5 rounded-chip border border-card-border px-3 text-small font-medium text-text-2 active:bg-surface-2">
          <PlusIcon size={14} strokeWidth={2} />
          {t('addSubject')}
        </span>
      </button>
    );
  const add = () => {
    const subject = addSubject(classId, name);
    if (subject) onAdded(subject.id);
    setName(null);
  };
  return (
    <div className="flex w-full items-center gap-2 py-1">
      <Input
        aria-label={t('newSubject')}
        placeholder={t('newSubject')}
        value={name}
        autoFocus
        maxLength={40}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          // Enter adds the subject instead of submitting the whole form.
          if (e.key === 'Enter') {
            e.preventDefault();
            add();
          }
        }}
        className="min-w-0 flex-1"
      />
      <Button onClick={add} disabled={!name.trim()}>
        {t('add')}
      </Button>
    </div>
  );
}

/** A semibold label over a control, "Optional" on the right, an error below. */
function Field({
  label,
  htmlFor,
  optional,
  error,
  children,
}: {
  label: string;
  htmlFor: string;
  optional?: boolean;
  error?: string | null;
  children: ReactNode;
}) {
  const t = useTranslations('form');
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={htmlFor} className="text-body font-semibold">
          {label}
        </label>
        {optional && <span className="text-small text-text-2">{t('optional')}</span>}
      </div>
      {children}
      {error && (
        <p id={`${htmlFor}-error`} className="text-small text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** A labelled single-choice chip row (radio group). Chips wrap. */
function ChipGroup({
  label,
  error,
  children,
}: {
  label: string;
  error?: string | null;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <span id={id} className="text-body font-semibold">
        {label}
      </span>
      <div role="radiogroup" aria-labelledby={id} className="-mx-0.5 flex flex-wrap gap-x-2">
        {children}
      </div>
      {error && <p className="text-small text-danger">{error}</p>}
    </div>
  );
}

/**
 * A date or time field with a small caption above. The caption sits above rather than inside, since
 * native date and time inputs need the room (they truncate "09/23/2026" and Thai labels).
 */
function LabelledInput({
  label,
  className,
  onChange,
  ref,
  ...rest
}: {
  label: string;
  type: 'date' | 'time';
  value: string;
  onChange: (v: string) => void;
  className?: string;
  ref?: Ref<HTMLInputElement>;
}) {
  return (
    <label className={cx('flex flex-col gap-1 text-caption text-text-2', className)}>
      {label}
      {rest.type === 'date' ? (
        <DateInput ref={ref} value={rest.value} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <Input ref={ref} {...rest} onChange={(e) => onChange(e.target.value)} className="px-3" />
      )}
    </label>
  );
}

/**
 * 1–5 workload as an effort bar: blocks light up to the level, springing as they do; press and drag
 * picks a level (useScrub). At 5 a shine sweeps across and a glow breathes under (`.effort-max`).
 * Five radios ("3, Solid") serve keyboards and screen readers. Reduced motion: colors only.
 */
function WorkloadPicker({
  value,
  onChange,
  hint,
}: {
  value: Workload;
  onChange: (w: Workload) => void;
  hint: string;
}) {
  const t = useTranslations();
  const id = useId();
  const reduced = useReducedMotion();
  const { preview, rowProps } = useScrub(WORKLOADS.length, (i) => onChange(WORKLOADS[i]!));
  const shown: Workload = preview !== null ? WORKLOADS[preview]! : value;
  const bar = useRef<HTMLDivElement>(null);
  const blocks = useRef<(HTMLSpanElement | null)[]>([]);
  const prevShown = useRef(shown);

  // The shine is one gradient twice the bar's width, offset per block, so it crosses the gaps as one.
  useLayoutEffect(() => {
    const el = bar.current;
    if (!el) return;
    const measure = () => {
      el.style.setProperty('--bw', `${el.clientWidth * 2}px`);
      blocks.current.forEach((b) => b?.style.setProperty('--x', `${b.offsetLeft}px`));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Newly lit blocks spring up one after another; blocks that go dark dip; 5 sends a wave across.
  useEffect(() => {
    const prev = prevShown.current;
    prevShown.current = shown;
    if (reduced || prev === shown) return;
    const up = [
      { transform: 'scaleY(1)' },
      { transform: 'translateY(-3px) scaleY(1.3)', offset: 0.35 },
      { transform: 'scaleY(0.94)', offset: 0.7 },
      { transform: 'scaleY(1)' },
    ];
    if (shown > prev)
      for (let i = prev; i < shown; i++)
        blocks.current[i]?.animate(up, {
          duration: 420,
          delay: (i - prev) * 40,
          easing: 'ease-out',
        });
    else
      for (let i = shown; i < prev; i++)
        blocks.current[i]?.animate(
          [{ transform: 'scaleY(1)' }, { transform: 'scaleY(0.8)' }, { transform: 'scaleY(1)' }],
          {
            duration: 260,
            easing: 'ease-out',
          },
        );
    if (shown === 5)
      blocks.current.forEach((b, i) =>
        b?.animate(up, { duration: 460, delay: 110 + i * 50, easing: 'ease-out' }),
      );
  }, [shown, reduced]);

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-baseline justify-between gap-3">
        <span id={id} className="text-body font-semibold">
          {t('form.workload')}
        </span>
        <span
          className={cx('text-small', shown === 5 ? 'font-semibold text-accent' : 'text-text-2')}
        >
          {t(`workload.${shown}`)}
        </span>
      </div>
      <div
        ref={bar}
        role="radiogroup"
        aria-labelledby={id}
        {...rowProps}
        className={cx(
          'effort relative grid grid-cols-5 gap-1.5 pt-2 select-none',
          shown === 5 && 'effort-max',
        )}
      >
        {WORKLOADS.map((w, i) => (
          <label key={w} className="flex cursor-pointer flex-col gap-1.5">
            <input
              type="radio"
              name={id}
              className="peer sr-only"
              checked={value === w}
              onChange={() => onChange(w)}
              aria-label={t('form.workloadOption', { level: w, label: t(`workload.${w}`) })}
            />
            <span
              ref={(el) => {
                blocks.current[i] = el;
              }}
              className={cx(
                'effort-block h-6.5 origin-bottom rounded-check outline-offset-2 transition-colors duration-150 peer-focus-visible:outline-2 peer-focus-visible:outline-accent',
                i < shown ? 'bg-accent' : 'bg-control-border',
              )}
            />
            <span
              className={cx(
                'text-center text-small tabular-nums',
                w === value ? 'font-semibold text-ink' : 'text-text-2',
              )}
            >
              {w}
            </span>
          </label>
        ))}
      </div>
      <p className="text-small text-text-2">{hint}</p>
    </div>
  );
}

/**
 * A new item was posted (its undo deletes it): the hub lands it with a flash and turns the + into a
 * check for a moment. A DOM event, since it is only a visual cue.
 */
export const POSTED_EVENT = 'myskhw:posted';
function announcePosted(id: string) {
  window.dispatchEvent(new CustomEvent(POSTED_EVENT, { detail: id }));
}

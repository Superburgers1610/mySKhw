'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useCallback, useState, type FormEvent } from 'react';
import { SubjectList, type SaveSubjects } from '@/components/class/Subjects';
import { BackIcon } from '@/components/icons';
import { TimetableEditor } from '@/components/schedule/Timetable';
import { Button } from '@/components/ui/Button';
import { Input, TextField } from '@/components/ui/Input';
import { Sheet } from '@/components/ui/Sheet';
import { formatCode } from '@/domain/classCode';
import type { Role, Subject } from '@/domain/types';
import { APP_NAME } from '@/lib/brand';
import { admin, type AdminClassDetail, type PlaceResult } from '@/services/admin';
import {
  AdminCard,
  AdminLoading,
  AdminSelect,
  toast,
  useAdminAction,
  useAdminData,
} from './AdminShell';

/** Role picker values: the three roles, plus Owner (a teacher who owns the class). */
export type RoleChoice = Role | 'OWNER';
export const ROLE_CHOICES: RoleChoice[] = ['STUDENT', 'STUDENT_MANAGER', 'TEACHER', 'OWNER'];
/** Results that put someone in the class (or on its waiting list). */
export const PLACED: PlaceResult[] = ['added', 'updated', 'pending'];
export const fromChoice = (c: RoleChoice) => ({
  role: (c === 'OWNER' ? 'TEACHER' : c) as Role,
  owner: c === 'OWNER',
});

/** The toast for a placement's result: a check for done or waiting, plain text for a refusal. */
export function usePlaceMessage() {
  const t = useTranslations('admin.results');
  return (result: PlaceResult, email: string) =>
    t(result, { email: email.trim().toLowerCase(), appName: APP_NAME });
}

/**
 * /admin/class?id=: members (never their completions), waiting placements (their role can change
 * before they sign in), subjects, timetable and actions.
 */
export function AdminClass() {
  const t = useTranslations('admin');
  const id = useSearchParams().get('id') ?? '';
  const { data, failed, reload } = useAdminData(useCallback(() => admin.classDetail(id), [id]));
  if (data === undefined) return <AdminLoading failed={failed} retry={reload} />;
  if (data === null) return <p className="py-6 text-body text-text-2">{t('class.notFound')}</p>;
  return <ClassBody c={data} reload={reload} />;
}

function ClassBody({ c, reload }: { c: AdminClassDetail; reload: () => void }) {
  const t = useTranslations('admin');
  const act = useAdminAction();
  const message = usePlaceMessage();
  const ts = useTranslations('schedule');
  const [renaming, setRenaming] = useState(false);
  const place = async (email: string, choice: RoleChoice, waiting = false) => {
    const result = await act(() => admin.place({ email, classId: c.id, ...fromChoice(choice) }));
    if (!result) return false;
    const placed = PLACED.includes(result);
    // Someone still waiting stays waiting: say their role changed, not that they'll join.
    toast(message(waiting && result === 'pending' ? 'updated' : result, email), placed);
    reload();
    return placed;
  };
  const subjects: Subject[] = c.subjects.map(({ items: _, ...x }) => ({ ...x, classId: c.id }));
  const saveSubjects: SaveSubjects = (next, done, moveTo) =>
    void act(
      () => admin.saveSubjects(c.id, next, moveTo ?? null),
      () => done,
    ).then(reload);

  return (
    <>
      <Link
        href="/admin"
        className="-ml-2 mb-2 flex h-11 w-fit items-center gap-1 rounded-chip px-2 text-small font-medium text-accent"
      >
        <BackIcon size={18} />
        {t('class.back')}
      </Link>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-h2 font-semibold tracking-[-0.01em]">{c.name}</h1>
          <p className="text-small text-text-2 tabular-nums">
            {[c.schoolYear, t('class.code', { code: formatCode(c.code) })]
              .filter(Boolean)
              .join(' · ')}
          </p>
          {c.archived && <p className="mt-1 text-small text-text-2">{t('class.archivedNote')}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="card" onClick={() => setRenaming(true)}>
            {t('class.edit')}
          </Button>
          <Button
            variant="card"
            onClick={async () => {
              const code = await act(() => admin.regenerateCode(c.id));
              if (code) {
                toast(t('class.newCodeDone', { code: formatCode(code) }), true);
                reload();
              }
            }}
          >
            {t('class.newCode')}
          </Button>
          <Button
            variant={c.archived ? 'card' : 'danger'}
            onClick={async () => {
              await act(
                () => admin.setArchived(c.id, !c.archived),
                () => t('saved'),
              );
              reload();
            }}
          >
            {c.archived ? t('class.restore') : t('class.archive')}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <div className="flex flex-col gap-4">
          <AdminCard title={t('class.members')}>
            {c.members.length === 0 ? (
              <p className="text-body text-text-2">{t('class.noMembers')}</p>
            ) : (
              <ul className="-mx-4 -mb-4">
                {c.members.map((m) => (
                  <li
                    key={m.userId}
                    className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line px-4 py-2.5"
                  >
                    <span className="flex min-w-0 flex-1 basis-48 flex-col">
                      <span className="truncate text-body font-medium">{m.name}</span>
                      <span className="truncate text-small text-text-2">{m.email}</span>
                    </span>
                    <AdminSelect
                      label={t('class.role')}
                      value={m.owner ? 'OWNER' : m.role}
                      onChange={(e) => void place(m.email, e.target.value as RoleChoice)}
                    >
                      {ROLE_CHOICES.map((r) => (
                        <option key={r} value={r}>
                          {t(`roles.${r}`)}
                        </option>
                      ))}
                    </AdminSelect>
                    <Button
                      variant="ghost"
                      className="text-danger"
                      onClick={async () => {
                        await act(
                          () => admin.removeMember(c.id, m.userId),
                          () => t('saved'),
                        );
                        reload();
                      }}
                    >
                      {t('class.remove')}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </AdminCard>
          {c.pending.length > 0 && (
            <AdminCard
              title={t('class.waiting')}
              note={t('class.waitingNote', { appName: APP_NAME })}
            >
              <ul className="-mx-4 -mb-4">
                {c.pending.map((p) => (
                  <li
                    key={p.email}
                    className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line px-4 py-2.5"
                  >
                    <span className="min-w-0 flex-1 basis-48 truncate text-body">{p.email}</span>
                    <AdminSelect
                      label={t('class.role')}
                      value={p.owner ? 'OWNER' : p.role}
                      onChange={(e) => void place(p.email, e.target.value as RoleChoice, true)}
                    >
                      {ROLE_CHOICES.map((r) => (
                        <option key={r} value={r}>
                          {t(`roles.${r}`)}
                        </option>
                      ))}
                    </AdminSelect>
                    <Button
                      variant="ghost"
                      onClick={async () => {
                        await act(
                          () => admin.cancelPlacement(p.email, c.id),
                          () => t('saved'),
                        );
                        reload();
                      }}
                    >
                      {t('class.cancel')}
                    </Button>
                  </li>
                ))}
              </ul>
            </AdminCard>
          )}
          <SubjectList
            classId={c.id}
            subjects={subjects}
            counts={c.subjects.map((x) => x.items)}
            canManage
            onSave={saveSubjects}
          />
          <TimetableEditor
            timetable={c.timetable}
            subjects={subjects}
            onSave={(next) =>
              void act(
                () => admin.saveTimetable(c.id, next),
                () => ts('saved'),
              ).then(reload)
            }
          />
        </div>
        <AddPerson onAdd={place} />
      </div>
      <RenameSheet c={c} open={renaming} onClose={() => setRenaming(false)} onSaved={reload} />
    </>
  );
}

function AddPerson({ onAdd }: { onAdd: (email: string, c: RoleChoice) => Promise<boolean> }) {
  const t = useTranslations('admin');
  const [email, setEmail] = useState('');
  const [choice, setChoice] = useState<RoleChoice>('STUDENT');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.includes('@') || busy) return;
    setBusy(true);
    if (await onAdd(email, choice)) setEmail('');
    setBusy(false);
  };
  return (
    <AdminCard title={t('class.add')}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Input
          type="email"
          aria-label={t('class.email')}
          placeholder={t('class.email')}
          autoComplete="off"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <AdminSelect
          label={t('class.role')}
          value={choice}
          onChange={(e) => setChoice(e.target.value as RoleChoice)}
        >
          {ROLE_CHOICES.map((r) => (
            <option key={r} value={r}>
              {t(`roles.${r}`)}
            </option>
          ))}
        </AdminSelect>
        <Button type="submit" disabled={!email.includes('@') || busy}>
          {t('class.place')}
        </Button>
      </form>
    </AdminCard>
  );
}

function RenameSheet({
  c,
  open,
  onClose,
  onSaved,
}: {
  c: AdminClassDetail;
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations('admin');
  const act = useAdminAction();
  const [name, setName] = useState(c.name);
  const [year, setYear] = useState(c.schoolYear ?? '');
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 3) return;
    await act(
      () => admin.updateClass(c.id, name, year),
      () => t('saved'),
    );
    onClose();
    onSaved();
  };
  return (
    <Sheet open={open} onClose={onClose} title={t('class.edit')}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <TextField
          label={t('classes.name')}
          value={name}
          maxLength={60}
          onChange={(e) => setName(e.target.value)}
        />
        <TextField
          label={t('classes.year')}
          value={year}
          maxLength={40}
          onChange={(e) => setYear(e.target.value)}
        />
        <Button type="submit" size="lg" block disabled={name.trim().length < 3}>
          {t('class.save')}
        </Button>
      </form>
    </Sheet>
  );
}

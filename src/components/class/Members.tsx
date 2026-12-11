'use client';

import { useTranslations } from 'next-intl';
import { useMemo, useState, type ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { initials } from '@/domain/format';
import type { ClassRoom, Membership, User } from '@/domain/types';
import { useCan } from '@/hooks/useRole';
import { CloseIcon, PlusIcon, SearchIcon } from '@/components/icons';
import { ConfirmDialog } from '@/components/item/ConfirmDialog';
import { Button } from '@/components/ui/Button';
import { cx } from '@/components/ui/cx';
import { Input } from '@/components/ui/Input';
import { Menu, type MenuItem } from '@/components/ui/Menu';
import { serverActions, useAppStore } from '@/store';
import { useToasts } from '@/store/toasts';
import { AvatarPhoto } from '@/components/ui/AvatarPhoto';
import { AddCoTeacherSheet } from './AddCoTeacherSheet';

type Kind = 'owner' | 'coTeacher' | 'manager' | 'student';
interface Person {
  m: Membership;
  user: User;
  kind: Kind;
}
const SHOWN = 4;

/**
 * Members: teachers, co-teacher requests (owner only), student managers and students.
 * Co-teachers and the owner promote, demote and remove students; only the owner adds, removes and
 * approves co-teachers. Phones use a row menu; desktop shows the actions inline.
 */
export function Members({ room }: { room: ClassRoom }) {
  const t = useTranslations('classPage');
  const me = useAppStore((s) => s.session.userId);
  const canPromote = useCan('members.promote', room.id);
  const canCoTeach = useCan('coTeachers.manage', room.id);
  const setManager = useAppStore((s) => s.setManager);
  const toast = useToasts((s) => s.push);
  const { memberships, users, requests } = useAppStore(
    useShallow((s) => ({
      memberships: s.memberships,
      users: s.users,
      requests: s.coTeacherRequests,
    })),
  );
  const [query, setQuery] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<Person | null>(null);

  const people = useMemo(() => {
    const collator = new Intl.Collator();
    return Object.values(memberships)
      .filter((m) => m.classId === room.id && users[m.userId])
      .map((m): Person => ({
        m,
        user: users[m.userId]!,
        kind:
          m.role === 'TEACHER'
            ? m.userId === room.ownerId
              ? 'owner'
              : 'coTeacher'
            : m.role === 'STUDENT_MANAGER'
              ? 'manager'
              : 'student',
      }))
      .filter((p) => !query || p.user.fullName.toLowerCase().includes(query.trim().toLowerCase()))
      .sort(
        (a, b) =>
          Number(b.kind === 'owner') - Number(a.kind === 'owner') ||
          collator.compare(a.user.fullName, b.user.fullName),
      );
  }, [memberships, users, room, query]);
  const pending = Object.values(requests).filter((r) => r.classId === room.id);
  const total = Object.values(memberships).filter((m) => m.classId === room.id).length;

  const actions = (p: Person): MenuItem[] => {
    const name = p.user.fullName;
    if (p.kind === 'coTeacher')
      return canCoTeach
        ? [{ label: t('removeCoTeacher'), onSelect: () => setRemoving(p), danger: true }]
        : [];
    if (p.kind === 'owner' || !canPromote) return [];
    return [
      {
        label: p.kind === 'manager' ? t('removeManager') : t('makeManager'),
        onSelect: () => {
          const undo = setManager(p.m.id, p.kind !== 'manager');
          if (undo)
            toast({
              message:
                p.kind === 'manager' ? t('managerRemoved', { name }) : t('managerMade', { name }),
              undo,
            });
        },
      },
      { label: t('removeFromClass'), onSelect: () => setRemoving(p), danger: true },
    ];
  };

  const groups: { key: string; title: string; list: Person[]; action?: ReactNode }[] = [
    {
      key: 'teachers',
      title: t('teachers', {
        count: people.filter((p) => p.kind === 'owner' || p.kind === 'coTeacher').length,
      }),
      list: people.filter((p) => p.kind === 'owner' || p.kind === 'coTeacher'),
      action: canCoTeach ? (
        <Button
          variant="card"
          onClick={() => setAdding(true)}
          className="hit-44 h-9 rounded-chip px-2.5 text-small text-accent"
        >
          <PlusIcon size={13} strokeWidth={2.2} />
          {t('addCoTeacher')}
        </Button>
      ) : undefined,
    },
    {
      key: 'managers',
      title: t('managers', { count: people.filter((p) => p.kind === 'manager').length }),
      list: people.filter((p) => p.kind === 'manager'),
    },
    {
      key: 'students',
      title: t('studentsGroup', { count: people.filter((p) => p.kind === 'student').length }),
      list: people.filter((p) => p.kind === 'student'),
    },
  ];

  return (
    <section aria-labelledby="members-h">
      <div className="mb-1.5 flex min-h-11 items-center justify-between gap-2">
        <h2
          id="members-h"
          className="mx-0.5 flex items-center gap-2 text-body font-semibold lg:text-lead"
        >
          {t('members')}
          <span className="rounded-full bg-surface-2 px-1.75 text-caption leading-5 font-semibold text-text-2">
            {total}
          </span>
        </h2>
        {query === null ? (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label={t('searchMembers')}
            className="flex size-11 cursor-pointer items-center justify-center"
          >
            <span className="flex h-9 w-11 items-center justify-center rounded-chip border border-card-border bg-surface">
              <SearchIcon size={16} />
            </span>
          </button>
        ) : (
          <div className="flex min-w-0 flex-1 items-center justify-end gap-1">
            <label htmlFor="member-search" className="sr-only">
              {t('searchMembers')}
            </label>
            <Input
              id="member-search"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('searchMembers')}
              className="h-11 max-w-72"
            />
            <button
              type="button"
              onClick={() => setQuery(null)}
              aria-label={t('closeSearch')}
              className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-text-2"
            >
              <CloseIcon size={18} />
            </button>
          </div>
        )}
      </div>

      {canCoTeach && pending.length > 0 && <Requests room={room} ids={pending.map((r) => r.id)} />}

      {groups.map((g) => {
        if (g.list.length === 0 && !g.action) return null;
        const limited = g.key === 'students' && !showAll && !query && g.list.length > SHOWN + 1;
        const list = limited ? g.list.slice(0, SHOWN) : g.list;
        return (
          <div key={g.key} className="mb-3">
            <div className="mx-0.5 mb-1.5 flex min-h-11 items-center justify-between">
              <h3 className="text-caption font-semibold text-text-2">{g.title}</h3>
              {g.action}
            </div>
            {list.length > 0 && (
              <ul className="rounded-card border border-card-border bg-surface shadow-card">
                {list.map((p) => (
                  <MemberRow key={p.m.id} person={p} you={p.user.id === me} actions={actions(p)} />
                ))}
                {limited && (
                  <li className="border-t border-line">
                    <button
                      type="button"
                      onClick={() => setShowAll(true)}
                      className="h-12 w-full cursor-pointer text-small font-semibold text-accent"
                    >
                      {t('showAll', { count: g.list.length })}
                    </button>
                  </li>
                )}
              </ul>
            )}
          </div>
        );
      })}

      {adding && <AddCoTeacherSheet classId={room.id} onClose={() => setAdding(false)} />}
      {removing && <RemoveDialog person={removing} onClose={() => setRemoving(null)} />}
    </section>
  );
}

function MemberRow({
  person: p,
  you,
  actions,
}: {
  person: Person;
  you: boolean;
  actions: MenuItem[];
}) {
  const t = useTranslations('classPage');
  const teacher = p.kind === 'owner' || p.kind === 'coTeacher';
  return (
    <li className="flex min-h-14 items-center gap-3 border-line py-1.5 pr-1.5 pl-3.5 not-first:border-t lg:pr-3">
      {/* Avatars are neutral; managers get the soft accent (they post for the class). */}
      <span
        aria-hidden
        className={cx(
          'relative flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full text-caption font-semibold',
          teacher
            ? 'bg-surface-2 text-ink'
            : p.kind === 'manager'
              ? 'bg-accent-soft text-accent'
              : 'bg-surface-2 text-text-2',
        )}
      >
        {initials(p.user.fullName)}
        <AvatarPhoto src={p.user.avatarUrl} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col lg:flex-row lg:items-center lg:gap-3">
        <span className="truncate text-body font-medium">
          {p.user.fullName}
          {you && <span className="font-normal text-text-2"> {t('you')}</span>}
        </span>
        {/* The group heading already names the role, so only phones get the manager's one-line
            job, and only teachers get a pill (owner or co-teacher). No join dates on this list. */}
        {p.kind === 'manager' && (
          <span className="text-caption text-text-2 lg:hidden">{t('sub.manager')}</span>
        )}
        {teacher && (
          <>
            <span className="text-caption text-text-2 lg:hidden">{t(`sub.${p.kind}`)}</span>
            <span className="hidden shrink-0 rounded-full bg-surface-2 px-2 text-caption leading-5 font-medium text-text-2 lg:inline">
              {t(`roles.${p.kind}`)}
            </span>
          </>
        )}
      </span>
      {/* One "⋯" menu per row at every width, so no row shows a strip of buttons. */}
      {actions.length > 0 && (
        <Menu label={t('options', { name: p.user.fullName })} items={actions} />
      )}
    </li>
  );
}

/** Co-teacher requests: the owner approves or declines each. */
function Requests({ room, ids }: { room: ClassRoom; ids: string[] }) {
  const t = useTranslations('classPage');
  const resolve = serverActions.resolveCoTeacherRequest;
  const toast = useToasts((s) => s.push);
  const rows = useAppStore(
    useShallow((s) =>
      ids.map((id) => s.users[s.coTeacherRequests[id]?.userId ?? '']?.fullName ?? ''),
    ),
  );
  return (
    <div className="mb-3">
      <h3 className="mx-0.5 mb-1.5 flex min-h-8 items-center text-caption font-semibold text-text-2">
        {t('requests', { count: ids.length })}
      </h3>
      <ul className="rounded-card border border-neon/35 bg-surface shadow-[var(--glow-focus),var(--shadow-card)]">
        {ids.map((id, i) => (
          <li
            key={id}
            className="flex flex-wrap items-center gap-3 border-line px-3.5 py-2.5 not-first:border-t"
          >
            <span
              aria-hidden
              className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-2 text-caption font-semibold text-ink"
            >
              {initials(rows[i]!)}
            </span>
            {/* The buttons wrap under the name on phones rather than squeezing it. */}
            <span className="flex min-w-40 flex-1 flex-col">
              <span className="truncate text-body font-medium">{rows[i]}</span>
              <span className="text-caption text-text-2">
                {t('requestSub', { name: room.name })}
              </span>
            </span>
            <span className="ml-auto flex gap-2">
              <Button
                variant="secondary"
                onClick={async () =>
                  (await resolve(id, false)) &&
                  toast({ message: t('declined', { name: rows[i]! }) })
                }
                className="hit-44 h-9 rounded-chip px-3 text-small"
              >
                {t('decline')}
              </Button>
              <Button
                onClick={async () =>
                  (await resolve(id, true)) && toast({ message: t('approved', { name: rows[i]! }) })
                }
                className="hit-44 h-9 rounded-chip px-3 text-small"
              >
                {t('approve')}
              </Button>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function RemoveDialog({ person, onClose }: { person: Person; onClose: () => void }) {
  const t = useTranslations('classPage');
  const removeMember = useAppStore((s) => s.removeMember);
  const toast = useToasts((s) => s.push);
  const name = person.user.fullName;
  const co = person.kind === 'coTeacher';
  return (
    <ConfirmDialog
      open
      title={co ? t('removeCoTeacherTitle', { name }) : t('removeTitle', { name })}
      body={co ? t('removeCoTeacherBody') : t('removeBody')}
      confirmLabel={co ? t('removeCoTeacher') : t('removeFromClass')}
      onCancel={onClose}
      onConfirm={() => {
        onClose();
        const undo = removeMember(person.m.id);
        if (undo) toast({ message: t('removed', { name }), undo });
      }}
    />
  );
}

'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { admin, type AdminClass, type AdminPeople as People } from '@/services/admin';
import { fromChoice, PLACED, ROLE_CHOICES, usePlaceMessage, type RoleChoice } from './AdminClass';
import {
  AdminCard,
  AdminSelect,
  AdminTitle,
  toast,
  useAdminAction,
  useAdminData,
} from './AdminShell';

/** /admin/people: find anyone by name or email, see their classes and roles, add them to one. */
export function AdminPeople() {
  const t = useTranslations('admin');
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<People | null>(null);
  const classes = useAdminData(admin.classes).data ?? [];

  const search = useCallback(
    () => admin.findPeople(query).then(setFound, () => setFound(null)),
    [query],
  );
  useEffect(() => {
    if (query.trim().length < 2) return;
    const id = setTimeout(() => void search(), 250);
    return () => clearTimeout(id);
  }, [query, search]);

  return (
    <>
      <AdminTitle title={t('nav.people')} />
      <Input
        type="search"
        aria-label={t('people.search')}
        placeholder={t('people.search')}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        className="mb-4 max-w-md"
      />
      {query.trim().length < 2 ? (
        <p className="text-body text-text-2">{t('people.hint')}</p>
      ) : found && found.people.length === 0 && found.pending.length === 0 ? (
        <p className="text-body text-text-2">{t('people.none')}</p>
      ) : (
        <div className="flex flex-col gap-3">
          {found?.people.map((p) => (
            <AdminCard key={p.userId}>
              <div className="flex flex-wrap items-baseline gap-x-2">
                <h2 className="text-body font-semibold">{p.name}</h2>
                <span className="text-small text-text-2">{p.email}</span>
                {p.staff && (
                  <span className="text-small font-medium text-accent">{t('people.staff')}</span>
                )}
                {p.admin && (
                  <span className="text-small font-medium text-accent">{t('people.admin')}</span>
                )}
              </div>
              {p.classes.length === 0 ? (
                <p className="mt-1 text-small text-text-2">{t('people.noClasses')}</p>
              ) : (
                <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
                  {p.classes.map((c) => (
                    <li key={c.classId} className="text-small">
                      <Link
                        href={`/admin/class?id=${c.classId}`}
                        className="font-medium text-accent underline-offset-2 hover:underline"
                      >
                        {c.className}
                      </Link>{' '}
                      <span className="text-text-2">
                        {t(`roles.${c.owner ? 'OWNER' : c.role}`)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <AddToClass email={p.email} classes={classes} onDone={search} />
            </AdminCard>
          ))}
          {found && found.pending.length > 0 && (
            <AdminCard title={t('people.waiting')}>
              <ul className="flex flex-col gap-1">
                {found.pending.map((p) => (
                  <li key={`${p.email} ${p.classId}`} className="text-small">
                    <span className="font-medium">{p.email}</span>{' '}
                    <Link
                      href={`/admin/class?id=${p.classId}`}
                      className="text-accent underline-offset-2 hover:underline"
                    >
                      {p.className}
                    </Link>{' '}
                    <span className="text-text-2">{t(`roles.${p.owner ? 'OWNER' : p.role}`)}</span>
                  </li>
                ))}
              </ul>
            </AdminCard>
          )}
        </div>
      )}
    </>
  );
}

function AddToClass({
  email,
  classes,
  onDone,
}: {
  email: string;
  classes: AdminClass[];
  onDone: () => void;
}) {
  const t = useTranslations('admin');
  const act = useAdminAction();
  const message = usePlaceMessage();
  const [classId, setClassId] = useState('');
  const [choice, setChoice] = useState<RoleChoice>('STUDENT');
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (!classId) return;
        const result = await act(() => admin.place({ email, classId, ...fromChoice(choice) }));
        if (result) {
          toast(message(result, email), PLACED.includes(result));
          onDone();
        }
      }}
      className="mt-3 flex flex-wrap gap-2"
    >
      <AdminSelect
        label={t('people.addTo')}
        value={classId}
        onChange={(e) => setClassId(e.target.value)}
        className="flex-1 basis-40"
      >
        <option value="">{t('people.pickClass')}</option>
        {classes
          .filter((c) => !c.archived)
          .map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
      </AdminSelect>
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
      <Button type="submit" variant="secondary" className="h-12" disabled={!classId}>
        {t('people.addTo')}
      </Button>
    </form>
  );
}

'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { ChevronIcon, PlusIcon } from '@/components/icons';
import { Button } from '@/components/ui/Button';
import { Input, TextField } from '@/components/ui/Input';
import { Sheet } from '@/components/ui/Sheet';
import { Switch } from '@/components/ui/Switch';
import { admin } from '@/services/admin';
import { AdminLoading, AdminTitle, useAdminAction, useAdminData } from './AdminShell';

/** /admin: every class in the school, a search, and "New class" (an empty class, no owner yet). */
export function AdminClasses() {
  const t = useTranslations('admin');
  const router = useRouter();
  const { data, failed, reload } = useAdminData(admin.classes);
  const [query, setQuery] = useState('');
  const [archived, setArchived] = useState(false);
  const [creating, setCreating] = useState(false);
  const q = query.trim().toLowerCase();
  const shown = (data ?? []).filter(
    (c) => (archived || !c.archived) && (!q || c.name.toLowerCase().includes(q)),
  );

  return (
    <>
      <AdminTitle
        title={t('nav.classes')}
        action={
          <Button onClick={() => setCreating(true)}>
            <PlusIcon size={18} />
            {t('classes.new')}
          </Button>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Input
          type="search"
          aria-label={t('classes.search')}
          placeholder={t('classes.search')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="max-w-sm flex-1"
        />
        <label className="flex min-h-11 cursor-pointer items-center gap-2 text-small text-text-2">
          <Switch checked={archived} onChange={setArchived} />
          {t('classes.showArchived')}
        </label>
      </div>
      {!data ? (
        <AdminLoading failed={failed} retry={reload} />
      ) : shown.length === 0 ? (
        <p className="py-6 text-body text-text-2">
          {data.length === 0 ? t('classes.empty') : t('classes.noMatch')}
        </p>
      ) : (
        <ul className="overflow-hidden rounded-card border border-card-border bg-surface shadow-card">
          {shown.map((c) => (
            <li key={c.id} className="border-line not-first:border-t">
              <Link
                href={`/admin/class?id=${c.id}`}
                className="group flex min-h-17 items-center gap-3 px-4 py-2.5 hover:bg-surface-2"
              >
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="flex flex-wrap items-baseline gap-x-2 text-body font-semibold">
                    {c.name}
                    {c.schoolYear && (
                      <span className="text-small font-normal text-text-2">{c.schoolYear}</span>
                    )}
                    {c.archived && (
                      <span className="text-small font-medium text-text-2">
                        {t('classes.archived')}
                      </span>
                    )}
                  </span>
                  <span className="text-small text-text-2">
                    {c.ownerName ? t('classes.owner', { name: c.ownerName }) : t('classes.noOwner')}
                  </span>
                  <span className="text-small text-text-2 tabular-nums">
                    {t('classes.counts', {
                      students: c.students,
                      managers: c.managers,
                      teachers: c.teachers,
                    })}
                    {c.pending > 0 && ` · ${t('classes.waiting', { count: c.pending })}`}
                  </span>
                </span>
                <ChevronIcon
                  size={18}
                  className="shrink-0 text-text-2 transition-transform duration-200 group-hover:translate-x-1"
                />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <NewClassSheet
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={(id) => router.push(`/admin/class?id=${id}`)}
      />
    </>
  );
}

function NewClassSheet({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const t = useTranslations('admin.classes');
  const act = useAdminAction();
  const [name, setName] = useState('');
  const [year, setYear] = useState('');
  const [busy, setBusy] = useState(false);
  const ok = name.trim().length >= 3;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ok || busy) return;
    setBusy(true);
    const id = await act(
      () => admin.createClass(name, year),
      () => t('created', { name: name.trim() }),
    );
    setBusy(false);
    if (id) {
      onClose();
      setName('');
      setYear('');
      onCreated(id);
    }
  };
  return (
    <Sheet open={open} onClose={onClose} title={t('new')}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <TextField
          label={t('name')}
          placeholder={t('namePlaceholder')}
          value={name}
          maxLength={60}
          onChange={(e) => setName(e.target.value)}
          autoFocus
        />
        <TextField
          label={t('year')}
          placeholder={t('yearPlaceholder')}
          value={year}
          maxLength={40}
          onChange={(e) => setYear(e.target.value)}
        />
        <Button type="submit" size="lg" block disabled={!ok || busy}>
          {t('create')}
        </Button>
      </form>
    </Sheet>
  );
}

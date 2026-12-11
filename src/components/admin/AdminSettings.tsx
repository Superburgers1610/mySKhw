'use client';

import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { CloseIcon } from '@/components/icons';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { admin, type AdminSettings as Settings } from '@/services/admin';
import { AdminCard, AdminLoading, AdminTitle, useAdminAction, useAdminData } from './AdminShell';

/** /admin/settings: who is an admin, who is staff, and which domains may sign in. */
export function AdminSettings() {
  const t = useTranslations('admin');
  const { data, failed, reload } = useAdminData(admin.settings);
  if (!data) return <AdminLoading failed={failed} retry={reload} />;
  return (
    <>
      <AdminTitle title={t('nav.settings')} />
      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        <EmailList
          title={t('settings.admins')}
          note={t('settings.adminsNote')}
          emails={data.admins}
          set={(email, on) => admin.setAdmin(email, on)}
          reload={reload}
        />
        <EmailList
          title={t('settings.staff')}
          note={t('settings.staffNote')}
          emails={data.staff}
          set={(email, on) => admin.setStaff(email, on)}
          reload={reload}
        />
        <OneField
          title={t('settings.pattern')}
          note={t('settings.patternNote')}
          value={data.staffPattern ?? ''}
          save={(v) => admin.setStaffPattern(v)}
          reload={reload}
        />
        <OneField
          title={t('settings.domains')}
          note={t('settings.domainsNote')}
          value={data.domains.join(', ')}
          save={(v) => admin.setDomains(v.split(/[,\s]+/).filter(Boolean))}
          reload={reload}
        />
      </div>
    </>
  );
}

function EmailList({
  title,
  note,
  emails,
  set,
  reload,
}: {
  title: string;
  note: string;
  emails: Settings['admins'];
  set: (email: string, on: boolean) => Promise<void>;
  reload: () => void;
}) {
  const t = useTranslations('admin');
  const act = useAdminAction();
  const [email, setEmail] = useState('');
  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.includes('@')) return;
    await act(
      () => set(email, true),
      () => t('saved'),
    );
    setEmail('');
    reload();
  };
  return (
    <AdminCard title={title} note={note}>
      <ul className="mb-3 flex flex-col">
        {emails.map((e) => (
          <li key={e} className="flex min-h-11 items-center gap-2 border-b border-line">
            <span className="min-w-0 flex-1 truncate text-body">{e}</span>
            <button
              type="button"
              aria-label={t('settings.remove', { email: e })}
              onClick={async () => {
                await act(
                  () => set(e, false),
                  () => t('saved'),
                );
                reload();
              }}
              className="flex size-11 cursor-pointer items-center justify-center rounded-chip text-text-2 hover:bg-surface-2 hover:text-danger"
            >
              <CloseIcon size={18} />
            </button>
          </li>
        ))}
      </ul>
      <form onSubmit={add} className="flex gap-2">
        <Input
          type="email"
          aria-label={`${title}: ${t('settings.email')}`}
          placeholder={t('settings.email')}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Button type="submit" variant="secondary" className="h-12" disabled={!email.includes('@')}>
          {t('settings.add')}
        </Button>
      </form>
    </AdminCard>
  );
}

function OneField({
  title,
  note,
  value,
  save,
  reload,
}: {
  title: string;
  note: string;
  value: string;
  save: (v: string) => Promise<void>;
  reload: () => void;
}) {
  const t = useTranslations('admin');
  const act = useAdminAction();
  const [draft, setDraft] = useState(value);
  return (
    <AdminCard title={title} note={note}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          await act(
            () => save(draft),
            () => t('saved'),
          );
          reload();
        }}
        className="flex gap-2"
      >
        <Input aria-label={title} value={draft} onChange={(e) => setDraft(e.target.value)} />
        <Button
          type="submit"
          variant="secondary"
          className="h-12"
          disabled={draft.trim() === value.trim()}
        >
          {t('settings.save')}
        </Button>
      </form>
    </AdminCard>
  );
}

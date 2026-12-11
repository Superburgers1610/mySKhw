'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { useFormat } from '@/hooks/useFormat';
import { admin, type AdminLogEntry } from '@/services/admin';
import { AdminCard, AdminLoading, AdminTitle, useAdminData } from './AdminShell';

// The admin_log actions, as message keys.
const ACTIONS = [
  'class_create',
  'class_update',
  'class_archive',
  'class_restore',
  'class_code',
  'class_owner',
  'class_subjects',
  'class_timetable',
  'person_place',
  'person_import',
  'person_remove',
  'person_cancel',
  'admin_add',
  'admin_remove',
  'staff_add',
  'staff_remove',
  'settings_staffPattern',
  'settings_domains',
] as const;

/** /admin/log: what each admin changed, newest first (every admin function writes admin_log). */
export function AdminLog() {
  const t = useTranslations('admin');
  const { date } = useFormat();
  const { data, failed, reload } = useAdminData(admin.log);
  const [older, setOlder] = useState<AdminLogEntry[]>([]);
  const [end, setEnd] = useState(false);
  if (!data) return <AdminLoading failed={failed} retry={reload} />;
  const entries = [...data, ...older];
  const line = (e: AdminLogEntry) => {
    const action = ACTIONS.find((a) => a === e.action.replace('.', '_'));
    const d = e.detail;
    const text = (k: string) => (d[k] === undefined || d[k] === null ? '' : String(d[k]));
    return action
      ? t(`log.actions.${action}`, {
          class: text('class'),
          email: text('email'),
          rows: text('rows'),
          placed: text('placed'),
        })
      : e.action;
  };
  return (
    <>
      <AdminTitle title={t('nav.log')} />
      {entries.length === 0 ? (
        <p className="text-body text-text-2">{t('log.empty')}</p>
      ) : (
        <AdminCard>
          <ul className="-mx-4 -my-4">
            {entries.map((e, i) => (
              <li key={`${e.at} ${i}`} className="border-line px-4 py-2.5 not-first:border-t">
                <p className="text-body">{line(e)}</p>
                <p className="text-small text-text-2">
                  {t('log.when', { date: date(e.at, 'dateYear'), time: date(e.at, 'time') })}
                  {' · '}
                  {e.actor}
                </p>
              </li>
            ))}
          </ul>
        </AdminCard>
      )}
      {entries.length >= 50 && !end && (
        <Button
          variant="card"
          className="mt-4"
          onClick={async () => {
            const more = await admin.log(entries.at(-1)!.at);
            setOlder((o) => [...o, ...more]);
            if (more.length < 50) setEnd(true);
          }}
        >
          {t('log.more')}
        </Button>
      )}
    </>
  );
}

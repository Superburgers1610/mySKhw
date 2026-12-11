'use client';

import { useTranslations } from 'next-intl';
import { useId, useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { cx } from '@/components/ui/cx';
import { missingClasses, parseClassList } from '@/domain/adminImport';
import { admin, type PlaceResult } from '@/services/admin';
import { PLACED, usePlaceMessage } from './AdminClass';
import { AdminCard, AdminTitle, toast, useAdminAction, useAdminData } from './AdminShell';

/**
 * /admin/import: paste a class list, see each line checked against the school's classes,
 * create the classes it names that don't exist yet, then place everyone at once. People without
 * an account wait for their first sign-in.
 */
export function AdminImport() {
  const t = useTranslations('admin');
  const act = useAdminAction();
  const message = usePlaceMessage();
  const fieldId = useId();
  const { data: classes, reload } = useAdminData(admin.classes);
  const [text, setText] = useState('');
  const [checked, setChecked] = useState('');
  const [results, setResults] = useState<Record<number, PlaceResult>>({});
  const [busy, setBusy] = useState(false);
  const rows = useMemo(() => parseClassList(checked, classes ?? []), [checked, classes]);
  const ready = rows.filter((r) => !r.problem && !results[r.line]);
  const missing = missingClasses(rows);

  const createMissing = async () => {
    setBusy(true);
    for (const name of missing) await act(() => admin.createClass(name, ''));
    setBusy(false);
    reload();
  };
  const placeAll = async () => {
    setBusy(true);
    const out = await act(() =>
      admin.placeMany(
        ready.map((r) => ({ email: r.email, classId: r.classId!, role: r.role, owner: r.owner })),
      ),
    );
    setBusy(false);
    if (!out) return;
    const next = { ...results };
    out.forEach((o, i) => (next[ready[i]!.line] = o.result));
    setResults(next);
    toast(
      t('import.done', {
        placed: out.filter((o) => PLACED.includes(o.result)).length,
        total: out.length,
      }),
      true,
    );
  };

  return (
    <>
      <AdminTitle title={t('nav.import')} />
      <AdminCard>
        <p className="text-body text-text-2">{t('import.intro')}</p>
        <label htmlFor={fieldId} className="mt-4 block text-small font-medium">
          {t('import.label')}
        </label>
        <textarea
          id={fieldId}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t('import.placeholder')}
          rows={8}
          spellCheck={false}
          className="mt-1.5 w-full rounded-field border border-field-border bg-surface px-3.5 py-3 text-body text-ink placeholder:text-text-2 focus:border-(--field-focus) focus:shadow-field-ring focus:outline-none"
        />
        <Button
          className="mt-3"
          disabled={!text.trim() || !classes}
          onClick={() => {
            setChecked(text);
            setResults({});
          }}
        >
          {t('import.check')}
        </Button>
      </AdminCard>

      {rows.length > 0 && (
        <AdminCard className="mt-4">
          <div className="flex flex-wrap items-center gap-3">
            <p className="flex-1 text-body font-semibold tabular-nums">
              {t('import.ready', {
                ok: rows.filter((r) => !r.problem).length,
                total: rows.length,
              })}
            </p>
            {missing.length > 0 && (
              <Button variant="card" disabled={busy} onClick={createMissing}>
                {t('import.createMissing', { count: missing.length })}
              </Button>
            )}
            <Button disabled={busy || ready.length === 0} onClick={placeAll}>
              {t('import.placeAll', { count: ready.length })}
            </Button>
          </div>
          <ul className="-mx-4 -mb-4 mt-3">
            {rows.map((r) => {
              const result = results[r.line];
              return (
                <li
                  key={r.line}
                  className="flex flex-wrap items-baseline gap-x-3 border-t border-line px-4 py-2 text-small"
                >
                  <span className="w-16 shrink-0 text-text-2 tabular-nums">
                    {t('import.line', { line: r.line })}
                  </span>
                  <span className="min-w-0 flex-1 basis-48 truncate font-medium">{r.email}</span>
                  <span className="text-text-2">{r.className}</span>
                  <span className="text-text-2">{t(`roles.${r.owner ? 'OWNER' : r.role}`)}</span>
                  <span
                    className={cx(
                      'basis-full sm:basis-auto',
                      r.problem || (result && !PLACED.includes(result))
                        ? 'text-danger'
                        : 'text-success',
                    )}
                  >
                    {r.problem
                      ? t(`import.problems.${r.problem}`)
                      : result
                        ? message(result, r.email)
                        : null}
                  </span>
                </li>
              );
            })}
          </ul>
        </AdminCard>
      )}
    </>
  );
}

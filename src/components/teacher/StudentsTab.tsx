'use client';

import { useTranslations } from 'next-intl';
import { useState, type CSSProperties } from 'react';
import { initials } from '@/domain/format';
import type { ID } from '@/domain/types';
import { SearchIcon } from '@/components/icons';
import { cx } from '@/components/ui/cx';
import { Input } from '@/components/ui/Input';
import { useStudentSummaries } from './useTeacher';

/**
 * Students tab: most overdue first, the 14-day rate and what's due this week. A list on phones, a
 * table on desktop.
 */
export function StudentsTab({
  classId,
  now,
  desktop,
}: {
  classId: ID;
  now: Date;
  desktop: boolean;
}) {
  const t = useTranslations('teacher.students');
  const all = useStudentSummaries(classId, now);
  const [searching, setSearching] = useState(false);
  const [q, setQ] = useState('');
  const query = q.trim().toLocaleLowerCase();
  const rows = query ? all.filter((s) => s.name.toLocaleLowerCase().includes(query)) : all;
  const meta = (s: (typeof all)[number]) =>
    s.completionRate14d === null
      ? t('metaNoRate', { due: s.dueNext7d })
      : t('meta', { rate: s.completionRate14d, due: s.dueNext7d });
  const badge = (count: number) =>
    count > 0 && (
      <span className="shrink-0 rounded-full bg-danger-soft px-2 text-small font-semibold text-danger">
        {t('overdue', { count })}
      </span>
    );

  return (
    <>
      <div className="mt-1 mb-1.5 flex min-h-11 items-center justify-between gap-3 px-0.5">
        <span className="text-small text-text-2">{t('sorted')}</span>
        <button
          type="button"
          onClick={() => setSearching((v) => !v)}
          aria-expanded={searching}
          aria-label={t('search')}
          className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-row border border-card-border bg-surface"
        >
          <SearchIcon size={16} />
        </button>
      </div>
      {searching && (
        <Input
          autoFocus
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t('searchPlaceholder')}
          aria-label={t('search')}
          className="mb-2"
        />
      )}
      {rows.length === 0 ? (
        <p className="mt-6 text-center text-body text-text-2">
          {all.length ? t('noMatch') : t('empty')}
        </p>
      ) : desktop ? (
        <table className="w-full overflow-hidden rounded-card bg-surface text-left shadow-card">
          <thead>
            <tr className="text-caption text-text-2">
              <th className="px-5 py-3 font-medium">{t('col.name')}</th>
              <th className="px-3 py-3 font-medium">{t('col.rate')}</th>
              <th className="px-3 py-3 font-medium">{t('col.overdue')}</th>
              <th className="px-5 py-3 text-right font-medium">{t('col.due')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((s, i) => (
              <tr
                key={s.userId}
                style={{ '--i': i } as CSSProperties}
                className="border-t border-line"
              >
                <td className="px-5 py-2.5">
                  <span className="flex items-center gap-3">
                    <Initials name={s.name} />
                    <span className="text-body font-medium">{s.name}</span>
                  </span>
                </td>
                <td className="px-3 py-2.5 text-body tabular-nums">
                  {s.completionRate14d === null ? '–' : t('rate', { rate: s.completionRate14d })}
                </td>
                <td className="px-3 py-2.5">
                  {badge(s.overdueCount) || <span className="text-text-2">–</span>}
                </td>
                <td className="px-5 py-2.5 text-right text-body tabular-nums">{s.dueNext7d}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <ul className="overflow-hidden rounded-card border border-card-border bg-surface shadow-card">
          {rows.map((s, i) => (
            <li
              key={s.userId}
              style={{ '--i': i } as CSSProperties}
              className="flex min-h-15 items-center gap-3 border-line px-3.5 py-2 not-first:border-t"
            >
              <Initials name={s.name} />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-body font-medium">{s.name}</span>
                {/* Wraps whole parts, the dot ending the line: cut, "9 due this week" read as
                    "9 d…". */}
                <span className="flex flex-wrap gap-x-1.5 text-small text-text-2">
                  {meta(s)
                    .split(' · ')
                    .map((part, i, parts) => (
                      <span key={i} className="flex gap-1.5">
                        {part}
                        {i < parts.length - 1 && <span aria-hidden>·</span>}
                      </span>
                    ))}
                </span>
              </span>
              {badge(s.overdueCount)}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function Initials({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cx(
        'flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-2 text-caption font-semibold text-text-2',
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}

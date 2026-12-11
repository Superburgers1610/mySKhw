'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import type { ID } from '@/domain/types';
import { ClassBadge } from '@/components/auth/Join';
import { PlusIcon } from '@/components/icons';
import { Button } from '@/components/ui/Button';
import { cx } from '@/components/ui/cx';
import { Sheet } from '@/components/ui/Sheet';
import { useAppStore } from '@/store';
import { roleInClass, selectIsStaff, selectMyClasses } from '@/store/selectors';
import { can } from '@/domain/permissions';

/**
 * "Your classes": switch the class in view; staff can create a new one.
 * `detail` adds a line per class ("6 due this week") and `badge` a tag ("3 behind", teachers only).
 */
export function ClassSwitcher({
  open,
  onClose,
  detail,
  badge,
}: {
  open: boolean;
  onClose: () => void;
  detail?: (classId: ID) => string | null;
  badge?: (classId: ID) => ReactNode;
}) {
  const t = useTranslations('classPage');
  const router = useRouter();
  const classes = useAppStore(useShallow(selectMyClasses));
  const activeId = useAppStore((s) => s.ui.activeClassId);
  const setActiveClass = useAppStore((s) => s.setActiveClass);
  const staff = useAppStore(selectIsStaff);
  const facts = useAppStore(
    useShallow((s) =>
      classes.map((c) => {
        const role = roleInClass(s, c.id);
        const students = Object.values(s.memberships).filter(
          (m) => m.classId === c.id && m.role !== 'TEACHER',
        ).length;
        return `${c.id}|${students}|${role === 'OWNER' ? 'owner' : can(role, 'overview.view') ? 'coTeacher' : role === 'STUDENT_MANAGER' ? 'manager' : 'student'}`;
      }),
    ),
  );
  const current = classes.find((c) => c.id === activeId)?.id ?? classes[0]?.id;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('yourClasses')}
      footer={
        <div className="flex flex-col gap-2">
          <Button
            size="lg"
            block
            onClick={() => router.push(staff ? '/onboarding?step=create' : '/onboarding')}
          >
            <PlusIcon size={18} strokeWidth={2} />
            {staff ? t('createNew') : t('joinAnother')}
          </Button>
          {staff && <p className="text-center text-caption text-text-2">{t('coTeachHint')}</p>}
        </div>
      }
    >
      <p className="-mt-1 mb-3 text-small text-text-2">
        {t('classCount', { count: classes.length })}
      </p>
      <ul role="radiogroup" aria-label={t('yourClasses')} className="flex flex-col gap-2">
        {classes.map((c, i) => {
          const [, students, role] = facts[i]!.split('|');
          const on = c.id === current;
          return (
            <li key={c.id}>
              <button
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => {
                  setActiveClass(c.id);
                  onClose();
                }}
                className={cx(
                  'flex w-full cursor-pointer items-center gap-3 rounded-card border bg-surface p-3.5 text-left',
                  on
                    ? 'border-neon/35 shadow-[var(--glow-focus),var(--shadow-card)]'
                    : 'border-card-border shadow-card',
                )}
              >
                <ClassBadge name={c.name} active={on} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-body font-semibold">{c.name}</span>
                  <span className="text-small text-text-2">
                    {[
                      t('students', { count: Number(students) }),
                      t(`roles.${role as 'owner' | 'coTeacher' | 'manager' | 'student'}`),
                      detail?.(c.id),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </span>
                {badge?.(c.id)}
                <span
                  aria-hidden
                  className={cx(
                    'flex size-6 shrink-0 items-center justify-center rounded-full border-2',
                    on ? 'border-accent' : 'border-control-border',
                  )}
                >
                  {on && <span className="size-3 rounded-full bg-accent" />}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}

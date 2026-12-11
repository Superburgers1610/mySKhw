'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { initials } from '@/domain/format';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Input';
import { Sheet } from '@/components/ui/Sheet';
import { APP_NAME, STAFF_EMAIL_DOMAIN } from '@/lib/brand';
import { USE_SUPABASE } from '@/services/supabase';
import { serverActions } from '@/store';
import { STAFF_DIRECTORY } from '@/store/demo';
import { useToasts } from '@/store/toasts';

/**
 * Add a co-teacher by school email. Only staff accounts can be added, never students. The mock looks
 * the address up in its staff list; the real backend has no list, so the server answers.
 */
export function AddCoTeacherSheet({ classId, onClose }: { classId: string; onClose: () => void }) {
  const t = useTranslations('classPage');
  const toast = useToasts((s) => s.push);
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const address = email.trim().toLowerCase();
  const found = STAFF_DIRECTORY.find((s) => s.email === address);
  const firstName = found?.name.split(' ').slice(0, 2).join(' ') ?? '';
  const typedFull = address.includes('@') && address.split('@')[1]!.includes('.');
  const canAdd = USE_SUPABASE ? typedFull : !!found;

  const add = async () => {
    const result = await serverActions.addCoTeacher(classId, address);
    if (result === 'added') {
      toast({ message: t('coTeacherAdded', { name: found?.name ?? address }) });
      onClose();
    } else
      setError(
        result === 'already'
          ? t('alreadyTeacher')
          : result === 'notSignedUp'
            ? t('notSignedUp', { appName: APP_NAME })
            : t('staffOnly'),
      );
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={t('addCoTeacherTitle')}
      footer={
        <Button size="lg" block disabled={!canAdd} onClick={add}>
          {found ? t('addAs', { name: firstName }) : t('addCoTeacher')}
        </Button>
      }
    >
      <p className="text-body text-text-2">{t('addCoTeacherBody')}</p>
      <TextField
        className="mt-4"
        label={t('schoolEmail')}
        type="email"
        autoComplete="off"
        inputMode="email"
        value={email}
        onChange={(e) => {
          setEmail(e.target.value);
          setError(null);
        }}
        placeholder={t('emailPlaceholder', { domain: STAFF_EMAIL_DOMAIN })}
        data-autofocus
        error={error ?? (typedFull && !canAdd ? t('notStaff') : undefined)}
      />
      {found && (
        <div className="mt-3 flex items-center gap-3 rounded-card border border-card-border bg-surface p-3.5 shadow-card">
          <span
            aria-hidden
            className="flex size-10 items-center justify-center rounded-full bg-surface-2 text-small font-semibold text-ink"
          >
            {initials(found.name)}
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-body font-semibold">{found.name}</span>
            <span className="truncate text-caption text-text-2">
              {t('staffAccount', { email: found.email })}
            </span>
          </span>
          <span className="text-small font-semibold text-success">{t('found')}</span>
        </div>
      )}
      <p className="mt-3 text-caption text-text-2">{t('staffOnly')}</p>
    </Sheet>
  );
}

'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState, type FormEvent } from 'react';
import { initials } from '@/domain/format';
import { ChevronIcon } from '@/components/icons';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Input';
import { Sheet } from '@/components/ui/Sheet';
import { APP_NAME } from '@/lib/brand';
import { auth, type GoogleProfile } from '@/services/auth';
import { USE_SUPABASE } from '@/services/supabase';
import { DEMO_ACCOUNTS } from '@/store/demo';
import { GoogleG, nextAfterGoogle } from './GoogleButton';

/**
 * Mock stand-in for Google's account chooser, so every account type can be tried. With the real
 * backend it leaves for Google instead; /auth/callback returns to /login, which continues to where
 * the user was.
 */
export function GooglePicker({
  open,
  onClose,
  onSignedIn,
}: {
  open: boolean;
  onClose: () => void;
  /** Called after the (mock) Google round trip with the chosen account. */
  onSignedIn: (profile: GoogleProfile) => void;
}) {
  const t = useTranslations('auth.picker');
  const [pending, setPending] = useState<string | null>(null);
  const [other, setOther] = useState('');

  useEffect(() => {
    if (USE_SUPABASE && open) void auth.signInWithGoogle(null, nextAfterGoogle());
  }, [open]);

  const pick = async (profile: GoogleProfile) => {
    setPending(profile.email);
    const signedIn = await auth.signInWithGoogle(profile, null);
    setPending(null);
    onSignedIn(signedIn);
  };
  const submitOther = (e: FormEvent) => {
    e.preventDefault();
    if (other.includes('@')) void pick({ email: other.trim(), name: '' });
  };

  if (USE_SUPABASE) return null;
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('title')}
      header={(titleId) => (
        <div className="flex flex-col items-center gap-1 px-4 pt-3 pb-4 text-center md:pt-5">
          <GoogleG size={28} />
          <h2 id={titleId} className="mt-1 text-h3 font-semibold">
            {t('title')}
          </h2>
          <p className="text-small text-text-2">{t('subtitle', { appName: APP_NAME })}</p>
        </div>
      )}
    >
      <ul
        aria-busy={pending !== null}
        className="overflow-hidden rounded-card border border-card-border bg-surface shadow-card"
      >
        {DEMO_ACCOUNTS.map((a) => (
          <li key={a.email} className="border-line not-first:border-t">
            <button
              type="button"
              disabled={pending !== null}
              onClick={() => void pick(a)}
              className="flex min-h-15 w-full cursor-pointer items-center gap-3 px-4 py-2 text-left active:bg-surface-2 disabled:cursor-wait"
            >
              <span
                aria-hidden
                className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-2 text-small font-semibold text-text-2"
              >
                {initials(a.name)}
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-body font-medium">{a.name}</span>
                <span className="truncate text-small text-text-2">{a.email}</span>
              </span>
              {pending === a.email ? (
                <span className="text-small text-text-2">{t('signingIn')}</span>
              ) : (
                <ChevronIcon size={18} className="text-text-2" />
              )}
            </button>
          </li>
        ))}
      </ul>
      <form onSubmit={submitOther} className="mt-4 flex flex-col gap-2">
        <TextField
          label={t('other')}
          type="email"
          autoComplete="email"
          value={other}
          onChange={(e) => setOther(e.target.value)}
          placeholder={t('otherPlaceholder')}
        />
        <Button
          type="submit"
          variant="secondary"
          disabled={pending !== null || !other.includes('@')}
        >
          {t('continue')}
        </Button>
      </form>
      <p className="mt-4 text-caption text-text-2">{t('mockNote')}</p>
    </Sheet>
  );
}

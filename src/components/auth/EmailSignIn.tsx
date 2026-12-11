'use client';

import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { validateCredentials, type CredentialError } from '@/domain/auth';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Input';
import type { GoogleProfile } from '@/services/auth';

/**
 * Email and password sign-in. Off behind EMAIL_SIGN_IN until the school is confirmed Google-only;
 * kept so turning it on is a flag, not a rebuild.
 * The mock accepts any valid pair; the real one checks the password server-side.
 */
export function EmailSignIn({ onSignedIn }: { onSignedIn: (p: GoogleProfile) => void }) {
  const t = useTranslations('auth.email');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<CredentialError[]>([]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const found = validateCredentials({ email, password });
    setErrors(found);
    if (found.length === 0) onSignedIn({ email, name: '' });
  };
  return (
    <form onSubmit={submit} noValidate className="mt-6 flex flex-col gap-3 text-ink">
      <TextField
        label={t('email')}
        type="email"
        autoComplete="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        error={errors.includes('email') ? t('emailError') : undefined}
      />
      <TextField
        label={t('password')}
        type="password"
        autoComplete="current-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        error={errors.includes('password') ? t('passwordError') : undefined}
      />
      <Button type="submit" size="lg">
        {t('submit')}
      </Button>
    </form>
  );
}

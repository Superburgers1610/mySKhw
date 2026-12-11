'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { ChevronIcon, ClassIcon, OverviewIcon, PersonIcon, PlusIcon } from '@/components/icons';
import { auth, type GoogleProfile } from '@/services/auth';
import { DEMO_ACCOUNTS } from '@/store/demo';

// One card per point of view, each a seeded demo account.
const ROLES = [
  ['student', 'peter.par@student.sk.ac.th', PersonIcon],
  ['teacher', 'jennifer.h@sk.ac.th', OverviewIcon],
  ['newStudent', 'harry.pot@student.sk.ac.th', PlusIcon],
  ['newStaff', 'eikichi.o@sk.ac.th', ClassIcon],
] as const;

/**
 * The public demo's sign-in: plain role cards in place of the mock Google chooser, which would
 * look like a fake Google page on a public site.
 */
export function DemoPicker({ onSignedIn }: { onSignedIn: (profile: GoogleProfile) => void }) {
  const t = useTranslations('auth.demo');
  const [pending, setPending] = useState<string | null>(null);

  const pick = async (profile: GoogleProfile) => {
    setPending(profile.email);
    const signedIn = await auth.signInWithGoogle(profile, null);
    setPending(null);
    onSignedIn(signedIn);
  };

  return (
    <ul
      aria-busy={pending !== null}
      className="mt-6 overflow-hidden rounded-card border border-card-border bg-surface shadow-card"
    >
      {ROLES.map(([role, email, Icon]) => {
        const account = DEMO_ACCOUNTS.find((a) => a.email === email)!;
        return (
          <li key={role} className="border-line not-first:border-t">
            <button
              type="button"
              disabled={pending !== null}
              onClick={() => void pick(account)}
              className="flex min-h-17 w-full cursor-pointer items-center gap-3.5 px-3.5 py-2 text-left transition-colors duration-150 hover:bg-surface-2 active:bg-surface-2 disabled:cursor-wait"
            >
              <span
                aria-hidden
                className="flex size-9 shrink-0 items-center justify-center rounded-chip bg-surface-2 text-text-2"
              >
                <Icon size={18} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-body font-semibold">{t(`roles.${role}`)}</span>
                <span className="text-small text-text-2">
                  {t(`roles.${role}Body`, { name: account.name })}
                </span>
              </span>
              {pending === email ? (
                <span className="text-small text-text-2">{t('signingIn')}</span>
              ) : (
                <ChevronIcon size={18} className="shrink-0 text-text-2" />
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

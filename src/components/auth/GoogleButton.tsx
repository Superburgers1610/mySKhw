'use client';

import { Roboto } from 'next/font/google';
import { useLocale } from 'next-intl';
import { useEffect, useRef, type ButtonHTMLAttributes } from 'react';
import { safeNext } from '@/domain/auth';
import { cx } from '@/components/ui/cx';
import { auth, GOOGLE_ID_BUTTON } from '@/services/auth';

// Google's sign-in branding: the official four-color "G", Roboto Medium, and the light theme
// (white fill, #747775 outline, #1F1F1F text). These are Google's colors, so they stay out of the
// design tokens.
const roboto = Roboto({ weight: '500', subsets: ['latin'], display: 'swap' });

/** The official "G" mark, unchanged. */
export function GoogleG({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden focusable="false">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

/** "Continue with Google" in Google's light style; `pending` keeps its size while signing in. */
export function GoogleButton({
  pending,
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { pending?: boolean }) {
  return (
    <button
      type="button"
      aria-busy={pending || undefined}
      disabled={pending || rest.disabled}
      className={cx(
        roboto.className,
        'flex h-13 w-full cursor-pointer items-center justify-center gap-3 rounded-row border border-[#747775] bg-[#FFFFFF] px-4 text-body text-[#1F1F1F] transition-transform duration-100 active:scale-[.98] disabled:cursor-wait disabled:opacity-80',
        className,
      )}
      style={{ fontFamily: `${roboto.style.fontFamily}, var(--font-plex-thai), sans-serif` }}
      {...rest}
    >
      <GoogleG />
      {children}
    </button>
  );
}

/** Where sign-in continues to: the `next` /login arrived with, or the page it started on (join). */
export function nextAfterGoogle() {
  const { pathname, search } = window.location;
  return pathname === '/login'
    ? safeNext(new URLSearchParams(search).get('next'))
    : pathname + search;
}

/**
 * Continue with Google: Google's own button when the backend provides one (GOOGLE_ID_BUTTON), at
 * the same height while it loads; otherwise ours, opening the chooser (GooglePicker).
 */
export function ContinueWithGoogle({
  onClick,
  className,
  children,
}: {
  onClick: () => void;
  className?: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const locale = useLocale();
  useEffect(() => {
    if (GOOGLE_ID_BUTTON && ref.current)
      void auth.renderGoogleButton(ref.current, nextAfterGoogle(), locale);
  }, [locale]);
  if (!GOOGLE_ID_BUTTON)
    return (
      <GoogleButton onClick={onClick} className={className}>
        {children}
      </GoogleButton>
    );
  // Light like Google's frame: a dark page otherwise paints the frame an opaque white box.
  return (
    <div
      ref={ref}
      className={cx('flex h-13 items-center justify-center scheme-light', className)}
    />
  );
}

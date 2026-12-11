// Sign-in rules: school Google accounts only, staff from an allowlist, and
// `?next=` limited to paths inside the app.

const lower = (email: string) => email.trim().toLowerCase();

/** The part after "@", lowercased. */
export const emailDomain = (email: string): string => lower(email).split('@')[1] ?? '';

/** A school account: personal Gmail and other domains are turned away. */
export const isSchoolEmail = (email: string, schoolDomain: string): boolean =>
  emailDomain(email) === schoolDomain.toLowerCase();

/** Staff may create classes and co-teach. Only addresses on the allowlist count. */
export const isStaffEmail = (email: string, staff: readonly string[]): boolean =>
  staff.some((s) => lower(s) === lower(email));

const BASE = 'https://app.invalid';

/**
 * `?next=` only ever points inside the app: a path, never another origin (`//evil`, `https:`,
 * `/\evil`, or `/<tab>/evil`, which browsers read as `//evil`). Resolved the way the browser will.
 */
export function safeNext(next: string | null | undefined): string | null {
  if (!next?.startsWith('/')) return null;
  try {
    const url = new URL(next, BASE);
    return url.origin === BASE ? url.pathname + url.search + url.hash : null;
  } catch {
    return null;
  }
}

/** A readable name from an address the user typed ("nina.p@…" → "Nina P"), until they edit it. */
export const nameFromEmail = (email: string): string =>
  (lower(email).split('@')[0] ?? '')
    .split(/[._-]+/)
    .filter(Boolean)
    .map((w) => w[0]!.toUpperCase() + w.slice(1))
    .join(' ');

// ── Email and password (behind a disabled flag) ──

export type CredentialError = 'email' | 'password' | 'name';

/** A valid address, a password of 8+ characters, and (when given) a 2–40 character name. */
export function validateCredentials(input: {
  email: string;
  password: string;
  name?: string;
}): CredentialError[] {
  const errors: CredentialError[] = [];
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) errors.push('email');
  if (input.password.length < 8) errors.push('password');
  if (input.name !== undefined) {
    const n = input.name.trim().length;
    if (n < 2 || n > 40) errors.push('name');
  }
  return errors;
}

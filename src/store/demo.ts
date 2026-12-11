// Demo accounts, staff list and class codes: the few names the mock's screens use. Kept apart
// from seed.ts, which only the mock backend loads.
import { APP_NAME, SUPPORT_EMAIL } from '@/lib/brand';

export const MAIN_CLASS_ID = 'c-g10b';
export const DEMO_CODES = ['K7Q4MX', 'H3RT9B', 'B6ZW2P', 'A9GEBR'] as const;

/**
 * The school's staff, an allowlist for the prototype. Only these accounts can create classes or
 * co-teach; the Add co-teacher sheet looks people up here.
 */
export const STAFF_DIRECTORY: { email: string; name: string }[] = [
  { email: 'jennifer.h@sk.ac.th', name: 'Ms. Honey' },
  { email: 'tony.s@sk.ac.th', name: 'Mr. Stark' },
  { email: 'valerie.f@sk.ac.th', name: 'Ms. Frizzle' },
  { email: 'satoru.g@sk.ac.th', name: 'Mr. Gojo' },
  { email: 'eikichi.o@sk.ac.th', name: 'Mr. Onizuka' },
  { email: 'severus.s@sk.ac.th', name: 'Mr. Snape' },
];
export const STAFF_EMAILS = STAFF_DIRECTORY.map((s) => s.email);

/** School admins: the support account, which signs in with a Gmail address. */
export const ADMIN_EMAILS = [SUPPORT_EMAIL];

/**
 * The accounts the mock Google chooser offers: a student with classes, the owner teacher, a new
 * student, a new teacher with no class yet, the school admin, and a personal Gmail that is turned away.
 */
export const DEMO_ACCOUNTS: { email: string; name: string }[] = [
  { email: 'peter.par@student.sk.ac.th', name: 'Peter Parker' },
  { email: 'jennifer.h@sk.ac.th', name: 'Ms. Honey' },
  { email: 'harry.pot@student.sk.ac.th', name: 'Harry Potter' },
  { email: 'eikichi.o@sk.ac.th', name: 'Mr. Onizuka' },
  { email: SUPPORT_EMAIL, name: `${APP_NAME} Support` },
  { email: 'peterp.2009@gmail.com', name: 'Peter Parker' },
];

// The only place the brand name appears. Sentences use the `{appName}` message variable.

export const APP_NAME = 'mySKhw';
export const APP_SHORT_NAME = 'mySKhw';
export const APP_SLUG = 'myskhw';

/** From env; may be undefined locally. Use `appUrl()` to build absolute URLs. */
export const APP_URL = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, '');

/** Client-side absolute base URL. Server code must require NEXT_PUBLIC_APP_URL instead. */
export function appUrl(): string {
  if (APP_URL) return APP_URL;
  return typeof window === 'undefined' ? '' : window.location.origin;
}

/**
 * School colors: the one place they live. Swap a hex here, then run `npm run contrast:check`.
 * layout.tsx publishes them as `--school-*` CSS variables and globals.css maps them to the tokens:
 * - blue: accent text (--accent), the fill gradient of active controls and the neon glow color;
 * - pink: brand and "today" only, never data, errors or buttons.
 * These are placeholder values until the school sends its official hexes.
 */
export const SCHOOL_COLORS = {
  blue: { light: '#1F4FCC', dark: '#8AA8FF' },
  /** The accent fill gradient (160deg, from → to). White text on it in both themes. */
  fill: { from: '#2E62F0', to: '#1F4FCC' },
  /** Glow dots and the active-tab bar. */
  neon: { light: '#2F6BFF', dark: '#6E97FF' },
  pink: { light: '#BE2390', dark: '#FF8AD6', dot: '#FF4FC4', logo: '#FF6FCC' },
} as const;

/** PWA/browser theme color: the school blue. */
export const THEME_COLOR = SCHOOL_COLORS.blue.light;

/**
 * The icon set, rendered by `node scripts/icons.mts` from the logo sources (the Wordmark draws its
 * mark inline). Bump `v` when they change: the service worker keeps an icon until its URL changes.
 */
const v = '?v=2';
export const ICONS = {
  favicon: `/icons/favicon-32.png${v}`,
  png192: `/icons/icon-192.png${v}`,
  png512: `/icons/icon-512.png${v}`,
  maskable512: `/icons/maskable-512.png${v}`,
  apple: `/icons/apple-touch-icon.png${v}`,
} as const;

/**
 * Sign-in accepts only Google accounts on these school domains. NEXT_PUBLIC_SCHOOL_DOMAIN sets them
 * as a comma list, students' domain first. The database checks them again (app_config.allowed_domains).
 */
export const SCHOOL_EMAIL_DOMAINS = (
  process.env.NEXT_PUBLIC_SCHOOL_DOMAIN || 'student.sk.ac.th,sk.ac.th'
)
  .split(',')
  .map((d) => d.trim().replace(/^@/, ''))
  .filter(Boolean);
/** The last (staff) domain, for the Add co-teacher placeholder. */
export const STAFF_EMAIL_DOMAIN = SCHOOL_EMAIL_DOMAINS.at(-1) ?? 'sk.ac.th';

/** "@student.sk.ac.th and @sk.ac.th" (or "or") in the page's language, for `{domains}` messages. */
export const schoolDomains = (
  locale: string,
  type: 'conjunction' | 'disjunction' = 'conjunction',
) => new Intl.ListFormat(locale, { type }).format(SCHOOL_EMAIL_DOMAINS.map((d) => `@${d}`));

/** The app's support account, outside the school's domains. The first school admin. */
export const SUPPORT_EMAIL = 'support.myskhw@gmail.com';

/**
 * The school shown on the front page. Anything left null is hidden there, never shown as a
 * placeholder. Null until the school confirms its name, crest and numbers.
 */
export const SCHOOL: {
  name: { en: string; th: string } | null;
  /** A file under public/, e.g. '/school/crest.svg'. */
  crest: string | null;
  stats: { classes: number | null; students: number | null };
} = {
  name: null,
  crest: null,
  stats: { classes: null, students: null },
};

/**
 * The public demo (demo.myskhw.com, NEXT_PUBLIC_DEMO_SITE=true on a mock build): sign-in is a role
 * picker, Settings says it's a demo and can reset it, and no page is indexed.
 */
export const DEMO_SITE = process.env.NEXT_PUBLIC_DEMO_SITE === 'true';

/** Email and password sign-in: kept in code, switched off. */
export const EMAIL_SIGN_IN = false;

export const STORAGE_KEY = `${APP_SLUG}:v1`;
export const LOCALE_COOKIE = `${APP_SLUG}-locale`;
/** Dev Tool pseudo-locale: long, accented English to catch layout bugs. */
export const PSEUDO_COOKIE = `${APP_SLUG}-pseudo`;

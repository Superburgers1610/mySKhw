import type { Metadata, Viewport } from 'next';
import { IBM_Plex_Sans, IBM_Plex_Sans_Thai } from 'next/font/google';
import type { CSSProperties } from 'react';
import {
  APP_NAME,
  APP_SHORT_NAME,
  APP_URL,
  DEMO_SITE,
  ICONS,
  SCHOOL_COLORS,
  THEME_COLOR,
} from '@/lib/brand';
import { langBootstrapScript } from '@/lib/locale';
import { themeBootstrapScript } from '@/lib/theme';
import en from '../../messages/en.json';
import './globals.css';

const plex = IBM_Plex_Sans({
  weight: ['300', '400', '500', '600'],
  // Only Latin is preloaded (LCP); latin-ext loads on demand by unicode-range.
  subsets: ['latin'],
  variable: '--font-plex',
  display: 'swap',
});

const plexThai = IBM_Plex_Sans_Thai({
  weight: ['300', '400', '500', '600'],
  subsets: ['thai'],
  variable: '--font-plex-thai',
  display: 'swap',
  // Not preloaded: English pages never need it, and Thai text fetches it by unicode-range.
  preload: false,
});

// School colors from brand.ts, published once as CSS variables (globals.css maps them to tokens).
const SCHOOL_VARS = {
  '--school-blue-l': SCHOOL_COLORS.blue.light,
  '--school-blue-d': SCHOOL_COLORS.blue.dark,
  '--school-fill-from': SCHOOL_COLORS.fill.from,
  '--school-fill-to': SCHOOL_COLORS.fill.to,
  '--school-neon-l': SCHOOL_COLORS.neon.light,
  '--school-neon-d': SCHOOL_COLORS.neon.dark,
  '--school-pink-l': SCHOOL_COLORS.pink.light,
  '--school-pink-d': SCHOOL_COLORS.pink.dark,
  '--school-pink-dot': SCHOOL_COLORS.pink.dot,
  '--school-pink-logo': SCHOOL_COLORS.pink.logo,
} as CSSProperties;

// Static: reading the request (cookies, headers) here would make every page a server render per
// visit. The front page sets its own metadata, per language.
export const metadata: Metadata = {
  // Absolute URLs for Open Graph images; never a hard-coded domain.
  metadataBase: APP_URL ? new URL(APP_URL) : undefined,
  title: APP_NAME,
  applicationName: APP_NAME,
  description: en.meta.description,
  icons: { icon: [ICONS.favicon, ICONS.png192], apple: ICONS.apple },
  appleWebApp: { capable: true, title: APP_SHORT_NAME, statusBarStyle: 'black-translucent' },
  robots: DEMO_SITE ? { index: false, follow: false } : undefined,
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  // School blue in light; the dark page ground in dark.
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: THEME_COLOR },
    { media: '(prefers-color-scheme: dark)', color: '#121316' },
  ],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      // The real language is set before paint by langBootstrapScript (lib/locale.ts).
      lang="en"
      data-theme="light"
      data-palette="classic"
      style={SCHOOL_VARS}
      className={`${plex.variable} ${plexThai.variable}`}
      suppressHydrationWarning
    >
      <head>
        {/* Theme and language before first paint. js-motion lets the front page's hero play its
            CSS entrance. Kept here: a <script> inside a page component warns on client navigation. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `${themeBootstrapScript};${langBootstrapScript};document.documentElement.classList.add('js-motion')`,
          }}
        />
      </head>
      <body>
        {/* The app's providers live in (shell)/layout.tsx; the front page sends only the messages
            its client parts use. */}
        {children}
      </body>
    </html>
  );
}

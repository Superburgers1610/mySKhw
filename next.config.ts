import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin();

const dev = process.env.NODE_ENV !== 'production';
const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
const GSI = 'https://accounts.google.com/gsi/'; // Google Identity Services
// Where the page may load from and talk to. Inline scripts are allowed because Next and the theme
// bootstrap inline small scripts; everything else is this site, Supabase (API and realtime),
// Google's sign-in button and Google profile pictures. The site cannot be framed.
// One limit: 'unsafe-inline' scripts. Move to per-request nonces if an XSS vector appears.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' ${GSI}client${dev ? " 'unsafe-eval'" : ''}`,
  `style-src 'self' 'unsafe-inline' ${GSI}style`,
  `frame-src ${GSI}`,
  "img-src 'self' data: blob: https://*.googleusercontent.com",
  "font-src 'self' data:",
  `connect-src 'self' ${GSI} ${supabase} ${supabase.replace(/^http/, 'ws')}${dev ? ' ws: http://127.0.0.1:54321' : ''}`,
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "object-src 'none'",
  "form-action 'self'",
].join('; ');

const securityHeaders = [
  { key: 'Content-Security-Policy', value: csp },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
];

const nextConfig: NextConfig = {
  // Build id for /api/version: Vercel's commit; empty locally, where the check is off.
  env: { NEXT_PUBLIC_BUILD_ID: process.env.VERCEL_GIT_COMMIT_SHA ?? '' },
  // The dev badge floats over the bottom nav on phones; errors still show without it.
  devIndicators: false,
  // The e2e suite's own dev server builds apart, so it can run beside `npm run dev` (Next allows
  // one dev server per build folder).
  distDir: process.env.NEXT_DIST_DIR || '.next',
  // The front page's screenshots are text: 90 keeps it crisp (75, the default, smears small type).
  images: { qualities: [75, 90] },
  headers: async () => [{ source: '/:path*', headers: securityHeaders }],
  // No "X-Powered-By: Next.js": nothing tells a visitor which framework (and so which advisories) to try.
  poweredByHeader: false,
};

export default withNextIntl(nextConfig);

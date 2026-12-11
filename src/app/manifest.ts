import type { MetadataRoute } from 'next';
import { APP_NAME, APP_SHORT_NAME, ICONS, THEME_COLOR } from '@/lib/brand';

// PWA manifest. Everything comes from brand.ts; start_url is relative, so no domain is baked in.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: APP_NAME,
    short_name: APP_SHORT_NAME,
    start_url: '/dashboard',
    scope: '/',
    display: 'standalone',
    // Dark ground: Android's launch screen behind the icon, and the strip under the phone's system
    // navigation bar. A light ground would flash white and leave a light strip under the dark nav.
    background_color: '#121316',
    theme_color: THEME_COLOR,
    icons: [
      { src: ICONS.png192, sizes: '192x192', type: 'image/png' },
      { src: ICONS.png512, sizes: '512x512', type: 'image/png' },
      { src: ICONS.maskable512, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}

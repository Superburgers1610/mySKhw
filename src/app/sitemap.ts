import type { MetadataRoute } from 'next';
import { APP_URL } from '@/lib/brand';

// Public pages only; everything else needs a sign-in. Falls back to localhost until
// NEXT_PUBLIC_APP_URL is set.
export default function sitemap(): MetadataRoute.Sitemap {
  const base = APP_URL ?? 'http://localhost:3000';
  return [
    { url: `${base}/`, changeFrequency: 'monthly', priority: 1 },
    { url: `${base}/join`, changeFrequency: 'yearly', priority: 0.6 },
    { url: `${base}/login`, changeFrequency: 'yearly', priority: 0.5 },
    { url: `${base}/terms`, changeFrequency: 'yearly', priority: 0.2 },
    { url: `${base}/privacy`, changeFrequency: 'yearly', priority: 0.2 },
  ];
}

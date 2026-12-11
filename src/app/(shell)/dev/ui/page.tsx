import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { UiGallery } from '@/components/dev/UiGallery';

export const metadata: Metadata = { robots: { index: false } };

/** Dev-only gallery of the UI primitives. 404 unless the Dev Tool is enabled. */
export default function DevUiPage() {
  if (process.env.NEXT_PUBLIC_DEV_TOOLS !== 'true') notFound();
  return <UiGallery />;
}

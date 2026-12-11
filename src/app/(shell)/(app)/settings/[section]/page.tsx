import { Settings } from '@/components/settings/Settings';
import { SECTIONS, type Section } from '@/components/settings/sectionList';

// Every section is a static page; any other name is a 404.
export const dynamicParams = false;
export const generateStaticParams = () => SECTIONS.map((section) => ({ section }));

export default async function SettingsSectionPage({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  return <Settings section={section as Section} />;
}
